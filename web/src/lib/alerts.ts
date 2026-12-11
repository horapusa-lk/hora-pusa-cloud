import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getGroup } from './ilocache';
import { getNode, pve } from './pve';
import { snapshotProblems } from './snapsched';
import { sshExec } from './ssh';

/**
 * In-app alerts. Every few minutes the server looks at things Proxmox and the iLO already report (backups, disks,
 * storage space, memory, hardware health) and keeps a list of what is wrong right now. Nothing leaves the server:
 * no e-mail, no third-party service. An alert disappears by itself once its cause is gone.
 */
const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'alerts.json');
const STALE_DAYS = Number(process.env.ALERT_STALE_BACKUP_DAYS || 7);
const DAY = 86400;

export type Level = 'critical' | 'warning' | 'info';
export type Alert = { key: string; level: Level; title: string; detail: string; first: number; last: number; dismissed?: number; resolved?: number };
type Finding = Omit<Alert, 'first' | 'last' | 'dismissed' | 'resolved'>;
type Store = { active: Record<string, Alert>; history: Alert[]; ecc?: { ce: number; ue: number; at: number; rose?: number } };

function load(): Store {
  try { return { active: {}, history: [], ...JSON.parse(readFileSync(FILE, 'utf8')) }; } catch { return { active: {}, history: [] }; }
}
function save(s: Store) {
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE + '.tmp', JSON.stringify(s, null, 1)); renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('could not save alerts', e); }
}

const gb = (n: number) => `${(n / 2 ** 30).toFixed(0)} GB`;
const ago = (t: number) => { const d = (Date.now() / 1000 - t) / DAY; return d < 1 ? 'today' : `${Math.floor(d)} days ago`; };

type Check = { name: string; prefix: string; run: (node: string) => Promise<Finding[]> };

const checks: Check[] = [
  {
    name: 'storage space', prefix: 'storage:',
    run: async (node) => (await pve<any[]>('GET', `/nodes/${node}/storage`)).filter((s) => s.active && s.total > 0 && s.used / s.total >= 0.9).map((s) => ({
      key: `storage:${s.storage}`, level: s.used / s.total >= 0.95 ? 'critical' : 'warning',
      title: `Storage "${s.storage}" is ${Math.round((s.used / s.total) * 100)}% full`, detail: `${gb(s.used)} used of ${gb(s.total)}. Delete old backups, ISOs or snapshots, or a full disk will stop VMs from running.`,
    } as Finding)),
  },
  {
    name: 'disk health', prefix: 'disk:',
    run: async (node) => (await pve<any[]>('GET', `/nodes/${node}/disks/list`)).flatMap((d): Finding[] => {
      const out: Finding[] = [];
      if (d.health && /fail/i.test(String(d.health))) out.push({ key: `disk:${d.devpath}`, level: 'critical', title: `Disk ${d.devpath} reports SMART health: ${d.health}`, detail: `${d.model || ''} ${d.serial || ''} – back up the VMs on it and replace it soon.`.trim() });
      else if (typeof d.wearout === 'number' && d.wearout <= 10) out.push({ key: `disk:${d.devpath}`, level: 'warning', title: `SSD ${d.devpath} has only ${d.wearout}% life left`, detail: `${d.model || ''} – plan a replacement.`.trim() });
      return out;
    }),
  },
  {
    name: 'backups', prefix: 'backup:',
    run: async (node) => {
      const tasks = (await pve<any[]>('GET', `/nodes/${node}/tasks`, { typefilter: 'vzdump', limit: 200 })).filter((t) => t.endtime && /^\d+$/.test(String(t.id || '')));
      const latest = new Map<string, any>();
      for (const t of tasks.sort((a, b) => b.starttime - a.starttime)) if (!latest.has(String(t.id))) latest.set(String(t.id), t);
      return [...latest.values()].filter((t) => t.status !== 'OK' && !/WARNINGS/.test(String(t.status)) && Date.now() / 1000 - t.endtime < 14 * DAY).map((t) => ({
        key: `backup:${t.id}`, level: 'critical' as Level, title: `The last backup of VM ${t.id} failed`, detail: `${new Date(t.endtime * 1000).toLocaleString()}: ${String(t.status).slice(0, 200)}. This clears by itself after the next successful backup.`,
      }));
    },
  },
  {
    name: 'old backups', prefix: 'stale-backups',
    run: async (node) => {
      const [guests, stores] = await Promise.all([pve<any[]>('GET', '/cluster/resources?type=vm'), pve<any[]>('GET', `/nodes/${node}/storage`, { content: 'backup' })]);
      const newest = new Map<number, number>();
      for (const s of stores.filter((x) => x.active)) {
        for (const b of await pve<any[]>('GET', `/nodes/${node}/storage/${s.storage}/content`, { content: 'backup' }).catch(() => [])) newest.set(b.vmid, Math.max(newest.get(b.vmid) || 0, b.ctime || 0));
      }
      const now = Date.now() / 1000;
      const old = guests.filter((g) => (g.type === 'qemu' || g.type === 'lxc') && !g.template && !/(^|[;,])(nobackup|hpc-template)([;,]|$)/.test(String(g.tags || '')) && now - (newest.get(g.vmid) || 0) > STALE_DAYS * DAY);
      if (!old.length) return [];
      const list = old.sort((a, b) => a.vmid - b.vmid).map((g) => `${g.name} (${newest.get(g.vmid) ? ago(newest.get(g.vmid)!) : 'never'})`).join(', ');
      return [{ key: 'stale-backups', level: 'warning', title: `${old.length} VM${old.length > 1 ? 's have' : ' has'} no backup newer than ${STALE_DAYS} days`, detail: `${list}. Add the tag "nobackup" to a VM to leave it out of this check.` }];
    },
  },
  {
    name: 'host memory', prefix: 'host:memory',
    run: async (node) => {
      const s = await pve<any>('GET', `/nodes/${node}/status`);
      const used = s.memory?.used / s.memory?.total;
      return used >= 0.93 ? [{ key: 'host:memory', level: 'warning', title: `The server's memory is ${Math.round(used * 100)}% used`, detail: `${gb(s.memory.used)} of ${gb(s.memory.total)}. If the VMs together ask for more than the server has, Linux kills a VM or the whole host crashes. Shut down a VM you do not need.` }] : [];
    },
  },
  {
    name: 'hardware memory errors', prefix: 'ecc:',
    run: async () => {
      const r = await sshExec('for m in /sys/devices/system/edac/mc/mc*; do echo "$(basename $m) $(cat $m/ce_count) $(cat $m/ue_count)"; done', undefined, 15_000);
      const rows = r.stdout.trim().split('\n').map((l) => l.split(' ')).filter((x) => x.length === 3).map(([mc, ce, ue]) => ({ cpu: Number(mc.replace('mc', '')) + 1, ce: Number(ce), ue: Number(ue) }));
      if (!rows.length) return [];
      const ce = rows.reduce((a, x) => a + x.ce, 0), ue = rows.reduce((a, x) => a + x.ue, 0);
      const st = load();
      const prev = st.ecc;
      let rose = prev?.rose;
      if (prev && ce > prev.ce + 100) rose = Date.now();
      st.ecc = { ce, ue, at: Date.now(), rose };
      save(st);
      const out: Finding[] = [];
      if (ue > 0) out.push({ key: 'ecc:ue', level: 'critical', title: 'The server has had uncorrectable memory errors', detail: `${rows.filter((x) => x.ue).map((x) => `CPU ${x.cpu}: ${x.ue}`).join(', ')} since the last boot. A bad memory module can crash the host – check the amber LEDs on the front panel and the iLO.` });
      if (rose && Date.now() - rose < 3600_000) out.push({ key: 'ecc:ce', level: 'warning', title: 'Memory errors are being corrected right now', detail: `${rows.filter((x) => x.ce).map((x) => `CPU ${x.cpu}: ${x.ce}`).join(', ')} corrected errors since the last boot. A module or slot is probably failing.` });
      return out;
    },
  },
  {
    name: 'iLO hardware health', prefix: 'ilo:',
    run: async () => {
      if (!process.env.ILO_HOST) return [];
      const e = await getGroup('health', { timeout: 40_000, prio: 1 });
      const glance = e.value.data?.GET_EMBEDDED_HEALTH_DATA?.HEALTH_AT_A_GLANCE;
      if (!e.value.ok || !glance) return [];
      const bad = /degrad|fail|critical|caution|warn|lost|absent|non-?redundant|not redundant/i;
      const out: Finding[] = [];
      for (const [name, v] of Object.entries<any>(glance)) {
        for (const item of Array.isArray(v) ? v : [v]) {
          for (const field of ['STATUS', 'REDUNDANCY']) {
            const val = String(item?.[field] ?? '');
            if (val && bad.test(val)) out.push({ key: `ilo:${name}:${field}`, level: /fail|critical/i.test(val) ? 'critical' : 'warning', title: `iLO reports ${name.replace(/_/g, ' ').toLowerCase()} ${field === 'STATUS' ? 'status' : 'redundancy'}: ${val}`, detail: 'Open the iLO page for the failing part.' });
          }
        }
      }
      return out;
    },
  },
  {
    name: 'automatic snapshots', prefix: 'snap:',
    run: async () => snapshotProblems().map((p) => ({ key: `snap:${p.vmid}`, level: 'warning' as Level, title: `Automatic snapshot of VM ${p.vmid} failed`, detail: `${p.error}. It tries again at the next interval.` })),
  },
];

let running = false;
/** Runs every check once and updates the stored list. A check that errors keeps its old alerts instead of wrongly clearing them. */
export async function runChecks(): Promise<void> {
  if (running) return;
  running = true;
  try {
    let node: string;
    const findings: Finding[] = [];
    const failed: string[] = [];
    try { node = await getNode(); await pve('GET', `/nodes/${node}/status`); } catch (e) {
      const st = load();
      const now = Date.now();
      const key = 'pve:down';
      st.active[key] = { ...(st.active[key] || { first: now, level: 'critical' as Level }), key, level: 'critical', title: 'The Proxmox API is not answering', detail: e instanceof Error ? e.message : String(e), last: now };
      save(st);
      return;
    }
    await Promise.all(checks.map(async (c) => { try { findings.push(...(await c.run(node))); } catch { failed.push(c.prefix); } }));
    const st = load();
    const now = Date.now();
    const seen = new Set<string>();
    for (const f of findings) {
      seen.add(f.key);
      const old = st.active[f.key];
      st.active[f.key] = { ...f, first: old?.first || now, last: now, dismissed: old && old.level === f.level ? old.dismissed : undefined };
    }
    for (const [k, a] of Object.entries(st.active)) {
      if (seen.has(k) || failed.some((p) => k.startsWith(p))) continue;
      delete st.active[k];
      st.history = [{ ...a, resolved: now }, ...st.history].slice(0, 50);
    }
    save(st);
  } finally { running = false; }
}

export const listAlerts = () => {
  const st = load();
  const order = { critical: 0, warning: 1, info: 2 };
  const all = Object.values(st.active).sort((a, b) => order[a.level] - order[b.level] || b.last - a.last);
  return { active: all.filter((a) => !a.dismissed), dismissed: all.filter((a) => a.dismissed).length, history: st.history.slice(0, 20) };
};
/** Hides an alert until it clears and comes back (key omitted = hide all current ones). */
export function dismissAlert(key?: string) {
  const st = load();
  for (const a of Object.values(st.active)) if (!key || a.key === key) a.dismissed = Date.now();
  save(st);
}

export function startAlertWatcher() {
  const tick = () => runChecks().catch(() => {});
  setTimeout(tick, 45_000);
  setInterval(tick, 3 * 60_000);
}
