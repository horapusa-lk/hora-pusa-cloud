import { HttpError } from './authz';
import { getNode, pve } from './pve';
import { guardQuota } from './quotas';
import type { Principal } from './users';

/** Who created a guest is stored as a Proxmox tag (hpc-owner-<username>), so it travels with the VM. Guests with no owner tag belong to the super admin. */
export const OWNER_PREFIX = 'hpc-owner-';
export const tagOf = (user: string) => OWNER_PREFIX + user.toLowerCase();
export const ownerFromTags = (tags?: string): string | null => {
  const t = String(tags || '').split(/[;,\s]+/).find((x) => x.startsWith(OWNER_PREFIX));
  return t ? t.slice(OWNER_PREFIX.length) : null;
};

type Guest = { vmid: number; type: string; tags?: string };
const guests = async () => (await pve<Guest[]>('GET', '/cluster/resources?type=vm')).filter((g) => g.type === 'qemu' || g.type === 'lxc');

/** vmid -> lower-case owner (null = no owner tag). */
export async function ownerMap(): Promise<Map<number, string | null>> {
  return new Map((await guests()).map((g) => [g.vmid, ownerFromTags(g.tags)]));
}
export const mine = (p: Principal, owner: string | null | undefined) => p.role === 'super' || (!!owner && owner === p.username.toLowerCase());

export async function assertOwner(p: Principal, vmid: number) {
  if (p.role === 'super') return;
  const m = await ownerMap();
  if (!m.has(vmid)) return; // not a guest (yet): Proxmox answers for itself
  if (!mine(p, m.get(vmid))) throw new HttpError('This VM belongs to another admin – only its creator and the super admin can manage it', 403);
}

/** Adds the owner tag to a guest (keeps its other tags). */
export async function tagGuest(type: 'qemu' | 'lxc', vmid: number, owner: string) {
  const node = await getNode();
  const cfg = await pve<{ tags?: string }>('GET', `/nodes/${node}/${type}/${vmid}/config`);
  const tags = String(cfg.tags || '').split(/[;,\s]+/).filter((t) => t && !t.startsWith(OWNER_PREFIX));
  await pve('PUT', `/nodes/${node}/${type}/${vmid}/config`, { tags: [...tags, tagOf(owner)].join(';') });
}

const vmidOfVolume = (s: string) => Number(s.match(/vzdump-(?:qemu|lxc)-(\d+)-/)?.[1] || s.match(/(?:^|[/:])vm-(\d+)-/)?.[1] || 0) || null;
const vmidOfUpid = (u: string) => { const id = u.split(':')[6]; return /^\d+$/.test(id || '') ? Number(id) : null; };

/** Rejects Proxmox API calls by a non-super admin that touch somebody else's guest. */
export async function guardPve(p: Principal, method: string, path: string, params: Record<string, unknown>) {
  if (p.role === 'super') return;
  await guardQuota(p, method, path, params);
  let r: RegExpMatchArray | null;
  if ((r = path.match(/^\/nodes\/[^/]+\/(?:qemu|lxc)\/(\d+)/))) await assertOwner(p, Number(r[1]));
  if (/^\/nodes\/[^/]+\/(?:qemu|lxc)\/\d+\/config$/.test(path) && method !== 'GET' && (params.tags !== undefined || /(^|,)tags(,|$)/.test(String(params.delete || ''))))
    throw new HttpError('Ownership tags are managed by the system', 403);
  if (/^\/nodes\/[^/]+\/(?:qemu|lxc)$/.test(path) && method === 'POST' && params.archive) { const v = vmidOfVolume(String(params.archive)); if (v) await assertOwner(p, v); }
  if (/^\/nodes\/[^/]+\/vzdump$/.test(path) && method === 'POST') {
    if (params.all) throw new HttpError('Back up your own VMs one by one – "all" is for the super admin', 403);
    const ids = String(params.vmid || '').split(',').map((x) => Number(x.trim())).filter(Boolean);
    if (!ids.length) throw new HttpError('Choose a VM to back up', 400);
    for (const id of ids) await assertOwner(p, id);
  }
  if ((r = path.match(/^\/nodes\/[^/]+\/tasks\/([^/]+)/))) { const v = vmidOfUpid(decodeURIComponent(r[1])); if (v) await assertOwner(p, v); }
  if ((r = path.match(/^\/nodes\/[^/]+\/storage\/[^/]+\/content\/(.+)$/))) { const v = vmidOfVolume(decodeURIComponent(r[1])); if (v) await assertOwner(p, v); }
}

const LOCKED_KEEP = ['id', 'type', 'node', 'vmid', 'name', 'status', 'template', 'cpu', 'maxcpu', 'mem', 'maxmem', 'maxdisk', 'uptime'];
export const lockedView = (g: any) => ({ ...Object.fromEntries(LOCKED_KEEP.filter((k) => k in g).map((k) => [k, g[k]])), locked: true });

/** Redacts / filters Proxmox list responses so other admins' guests show up as locked rows and nothing more. */
export async function filterPve(p: Principal, method: string, path: string, data: any): Promise<any> {
  if (p.role === 'super' || method !== 'GET' || !Array.isArray(data)) return data;
  if (/^\/cluster\/resources$/.test(path) || /^\/nodes\/[^/]+\/(?:qemu|lxc)$/.test(path)) {
    const m = await ownerMap();
    return data.map((g) => ((g.type === 'qemu' || g.type === 'lxc' || (g.vmid && !g.type)) && g.vmid && !mine(p, m.get(g.vmid)) ? lockedView(g) : (g.tags ? { ...g, tags: String(g.tags).split(/[;,]/).filter((t) => !t.startsWith(OWNER_PREFIX) || t === tagOf(p.username)).join(';') } : g)));
  }
  if (/^\/cluster\/tasks$/.test(path) || /^\/nodes\/[^/]+\/tasks$/.test(path)) {
    const m = await ownerMap();
    return data.filter((t) => { const v = /^\d+$/.test(String(t.id || '')) ? Number(t.id) : null; return !v || !m.has(v) || mine(p, m.get(v)); });
  }
  if (/^\/nodes\/[^/]+\/storage\/[^/]+\/content$/.test(path)) {
    const m = await ownerMap();
    return data.filter((c) => { const v = Number(c.vmid) || vmidOfVolume(String(c.volid || '')); return !v || !m.has(v) || mine(p, m.get(v)); });
  }
  return data;
}
