import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HttpError } from './authz';
import { pve } from './pve';
import type { Principal } from './users';

/**
 * Per-admin limits on what they may own: number of guests, CPU cores, memory and (boot) disk size.
 * No entry = no limit. The super admin is never limited. The limits are enforced by this app only (a person who
 * logs in to the Proxmox web page directly is not held back), so they protect against mistakes, not against abuse.
 */
const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'quotas.json');
const GIB = 2 ** 30;

export type Limits = { vms?: number; cores?: number; memGb?: number; diskGb?: number };
export type Amount = { vms: number; cores: number; memGb: number; diskGb: number };
const KEYS: (keyof Limits)[] = ['vms', 'cores', 'memGb', 'diskGb'];

const load = (): Record<string, Limits> => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return {}; } };
export const getLimits = (user: string): Limits => load()[user.toLowerCase()] || {};
export const allLimits = load;
export function setLimits(user: string, limits: Limits | null) {
  const all = load();
  const clean: Limits = {};
  for (const k of KEYS) { const v = Number(limits?.[k]); if (limits?.[k] !== undefined && limits?.[k] !== null && String(limits[k]) !== '') { if (!Number.isFinite(v) || v < 0) throw new Error(`${k} must be a number of 0 or more`); clean[k] = v; } }
  if (Object.keys(clean).length) all[user.toLowerCase()] = clean; else delete all[user.toLowerCase()];
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE + '.tmp', JSON.stringify(all, null, 1)); renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('could not save quotas', e); }
}

type G = { vmid: number; type: string; maxcpu?: number; maxmem?: number; maxdisk?: number; tags?: string; template?: number };
const ownerOf = (g: G) => (String(g.tags || '').split(/[;,\s]+/).find((x) => x.startsWith('hpc-owner-')) || '').slice('hpc-owner-'.length) || null;
const guests = async () => (await pve<G[]>('GET', '/cluster/resources?type=vm')).filter((g) => g.type === 'qemu' || g.type === 'lxc');
const amountOf = (g: G): Amount => ({ vms: 1, cores: g.maxcpu || 0, memGb: (g.maxmem || 0) / GIB, diskGb: (g.maxdisk || 0) / GIB });

const UNIT: Record<string, number> = { K: 1 / 1048576, M: 1 / 1024, G: 1, T: 1024 };
const sizeOfVolume = (v: unknown) => { const m = /size=(\d+(?:\.\d+)?)([KMGT])/.exec(String(v)); return m ? Number(m[1]) * UNIT[m[2]] : 0; };
const diskCache = new Map<string, { at: number; gb: number }>();
/** Total size of every data disk of a guest (the list from /cluster/resources only knows the first one). */
async function guestDiskGb(g: G & { node?: string }): Promise<number> {
  const key = `${g.type}/${g.vmid}`;
  const hit = diskCache.get(key);
  if (hit && Date.now() - hit.at < 20_000) return hit.gb;
  const cfg = await pve<Record<string, unknown>>('GET', `/nodes/${g.node}/${g.type}/${g.vmid}/config`);
  const gb = Object.entries(cfg).filter(([k, v]) => /^(scsi|sata|virtio|ide|rootfs|mp)\d*$/.test(k) && !/media=cdrom|cloudinit/.test(String(v))).reduce((a, [, v]) => a + sizeOfVolume(v), 0);
  diskCache.set(key, { at: Date.now(), gb });
  return gb;
}
const withDisks = async (list: G[], user: string): Promise<Amount> => {
  const use = sumUsage(list, user);
  const mine = list.filter((g) => ownerOf(g) === user.toLowerCase() && !g.template);
  use.diskGb = (await Promise.all(mine.map((g) => guestDiskGb(g).catch(() => (g.maxdisk || 0) / GIB)))).reduce((a, n) => a + n, 0);
  return use;
};

export function sumUsage(list: G[], user: string): Amount {
  const u = user.toLowerCase();
  return list.filter((g) => ownerOf(g) === u && !g.template).reduce((a, g) => { const x = amountOf(g); return { vms: a.vms + 1, cores: a.cores + x.cores, memGb: a.memGb + x.memGb, diskGb: a.diskGb + x.diskGb }; }, { vms: 0, cores: 0, memGb: 0, diskGb: 0 });
}
export async function usageOf(user: string): Promise<Amount> { return withDisks(await guests(), user); }

const LABEL: Record<keyof Limits, string> = { vms: 'VMs/containers', cores: 'CPU cores', memGb: 'GB of memory', diskGb: 'GB of disk' };
/** Throws if the user's usage plus `add` would go over one of their limits (a negative number in `add` frees room). */
export async function assertQuota(p: Principal, add: Partial<Amount>, current?: Amount) {
  if (p.role === 'super') return;
  const lim = getLimits(p.username);
  if (!Object.keys(lim).length) return;
  const use = current || (await usageOf(p.username));
  for (const k of KEYS) {
    const max = lim[k];
    const more = add[k] || 0;
    if (max === undefined || more <= 0) continue;
    if (use[k] + more > max + 1e-6) throw new HttpError(`Quota reached: you may use up to ${max} ${LABEL[k]}; you use ${+use[k].toFixed(1)} and this needs ${+more.toFixed(1)} more. Ask the super admin to raise your limit or remove something.`, 403);
  }
}

/** Parses a Proxmox size ("60G", "+10G", "512M") into GiB. */
export function sizeToGb(s: unknown): { gb: number; relative: boolean } {
  const m = /^(\+?)(\d+(?:\.\d+)?)([KMGT]?)$/i.exec(String(s || '').trim());
  if (!m) return { gb: 0, relative: false };
  const f = { K: 1 / 1024 / 1024, M: 1 / 1024, G: 1, T: 1024, '': 1 }[m[3].toUpperCase() as 'K' | 'M' | 'G' | 'T' | ''];
  return { gb: Number(m[2]) * f, relative: m[1] === '+' };
}

/** Quota check for a raw Proxmox API call made by a non-super admin (clone, create/restore, CPU/memory change, disk grow). */
export async function guardQuota(p: Principal, method: string, apiPath: string, params: Record<string, unknown>) {
  if (p.role === 'super' || !Object.keys(getLimits(p.username)).length) return;
  let r: RegExpMatchArray | null;
  const list = await guests();
  const use = await withDisks(list, p.username);
  const find = (id: number) => list.find((g) => g.vmid === id);
  if (method === 'POST' && (r = apiPath.match(/^\/nodes\/[^/]+\/(?:qemu|lxc)\/(\d+)\/clone$/))) {
    const src = find(Number(r[1]));
    if (src) await assertQuota(p, amountOf(src), use);
  } else if (method === 'POST' && /^\/nodes\/[^/]+\/(?:qemu|lxc)$/.test(apiPath)) {
    await assertQuota(p, { vms: 1, cores: Number(params.cores || 1) * Number(params.sockets || 1), memGb: Number(params.memory || 0) / 1024 }, use);
  } else if (method === 'PUT' && (r = apiPath.match(/^\/nodes\/[^/]+\/(?:qemu|lxc)\/(\d+)\/config$/))) {
    const g = find(Number(r[1]));
    // a new disk is written as "storage:SIZE_GB,…" – count it against the disk limit
    const newDisk = Object.entries(params).reduce((a, [k, v]) => a + (/^(?:scsi|sata|virtio|ide|mp)\d+$/.test(k) ? Number(/^[^:,]+:(\d+(?:\.\d+)?)(?:,|$)/.exec(String(v))?.[1] || 0) : 0), 0);
    if (g && newDisk) await assertQuota(p, { diskGb: newDisk }, use);
    if (!g || (params.cores === undefined && params.sockets === undefined && params.memory === undefined)) return;
    const cfg = await pve<any>('GET', `/nodes/${(g as any).node}/${g.type}/${g.vmid}/config`);
    const cores = Number(params.cores ?? cfg.cores ?? 1) * Number(params.sockets ?? cfg.sockets ?? 1);
    const mem = Number(params.memory ?? cfg.memory ?? 0) / 1024;
    await assertQuota(p, { cores: cores - (g.maxcpu || 0), memGb: mem - (g.maxmem || 0) / GIB }, use);
  } else if (method === 'PUT' && (r = apiPath.match(/^\/nodes\/[^/]+\/(?:qemu|lxc)\/(\d+)\/resize$/))) {
    const g = find(Number(r[1]));
    const s = sizeToGb(params.size);
    if (g && s.gb) {
      const cfg = await pve<Record<string, unknown>>('GET', `/nodes/${(g as any).node}/${g.type}/${g.vmid}/config`);
      const cur = sizeOfVolume(cfg[String(params.disk)]) || (g.maxdisk || 0) / GIB;
      await assertQuota(p, { diskGb: s.relative ? s.gb : s.gb - cur }, use);
    }
  }
}
