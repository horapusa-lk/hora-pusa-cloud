import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getNode, pve, waitTask } from './pve';

/**
 * Automatic snapshots. A rule says "snapshot VM 105 every day and keep the newest 7". The server takes the snapshot and
 * deletes older ones, but ONLY snapshots it made itself (names starting with "auto-"), never the ones you made by hand.
 * Rules are stored in the data folder, so they survive restarts. Nothing runs unless a rule is switched on.
 */
const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'snapsched.json');

export const EVERY = { hourly: 3600, '6h': 6 * 3600, daily: 86400, weekly: 7 * 86400 } as const;
export type Every = keyof typeof EVERY;
export type Rule = { vmid: number; type: 'qemu' | 'lxc'; every: Every; keep: number; enabled: boolean; owner: string; lastRun?: number; lastOk?: number; lastError?: string };

function load(): Record<string, Rule> {
  try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function save(r: Record<string, Rule>) {
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE + '.tmp', JSON.stringify(r, null, 1)); renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('could not save snapshot rules', e); }
}

export const getRules = () => Object.values(load());
export const getRule = (vmid: number) => load()[String(vmid)] || null;
export function setRule(r: Rule) {
  if (!Number.isInteger(r.vmid) || r.vmid < 100) throw new Error('Bad VM id');
  if (!(r.every in EVERY)) throw new Error('Bad interval');
  if (!Number.isInteger(r.keep) || r.keep < 1 || r.keep > 30) throw new Error('Keep between 1 and 30 snapshots');
  const all = load();
  const old = all[String(r.vmid)];
  all[String(r.vmid)] = { ...r, lastRun: old?.lastRun, lastOk: old?.lastOk, lastError: r.enabled ? old?.lastError : undefined };
  save(all);
}
export function deleteRule(vmid: number) { const all = load(); delete all[String(vmid)]; save(all); }
export const snapshotProblems = () => getRules().filter((r) => r.enabled && r.lastError).map((r) => ({ vmid: r.vmid, error: r.lastError! }));

const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `auto-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

async function runRule(node: string, r: Rule) {
  const base = `/nodes/${node}/${r.type}/${r.vmid}`;
  const cfg = await pve<any>('GET', `${base}/config`);
  if (cfg.template) return;
  if (cfg.lock) return; // a backup, snapshot or migration is running: try again at the next tick
  const all = load();
  all[String(r.vmid)] = { ...all[String(r.vmid)], lastRun: Date.now() };
  save(all);
  try {
    await waitTask(node, await pve<string>('POST', `${base}/snapshot`, { snapname: stamp(), description: 'Automatic snapshot (Hora Pusa Cloud)' }), 10 * 60_000);
    const snaps = (await pve<any[]>('GET', `${base}/snapshot`)).filter((s) => /^auto-\d{8}-\d{4}$/.test(s.name)).sort((a, b) => b.snaptime - a.snaptime);
    for (const old of snaps.slice(r.keep)) await waitTask(node, await pve<string>('DELETE', `${base}/snapshot/${old.name}`), 10 * 60_000);
    const done = load();
    if (done[String(r.vmid)]) { done[String(r.vmid)].lastOk = Date.now(); done[String(r.vmid)].lastError = undefined; save(done); }
  } catch (e) {
    const done = load();
    if (done[String(r.vmid)]) { done[String(r.vmid)].lastError = (e instanceof Error ? e.message : String(e)).slice(0, 200); save(done); }
  }
}

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const node = await getNode();
    for (const r of getRules()) {
      if (!r.enabled) continue;
      if (r.lastRun && Date.now() - r.lastRun < EVERY[r.every] * 1000) continue;
      try { await runRule(node, r); } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/does not exist|not exist|404|no such/i.test(msg)) { deleteRule(r.vmid); continue; } // the VM was deleted
        const all = load();
        if (all[String(r.vmid)]) { all[String(r.vmid)].lastError = msg.slice(0, 200); all[String(r.vmid)].lastRun = Date.now(); save(all); }
      }
    }
  } catch { /* Proxmox unreachable: try again next minute */ } finally { busy = false; }
}

export function startSnapshotScheduler() {
  setTimeout(tick, 60_000);
  setInterval(tick, 60_000);
}
