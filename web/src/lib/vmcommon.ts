import { randomInt } from 'node:crypto';
import { listDownloads, startDownload, fileExists, DlKind } from './hostfs';
import { getNode, pve } from './pve';
import type { Job } from './jobs';

export function genPassword(n = 16) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789'];
  const all = sets.join('');
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < n) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}
export const DIR_TYPES = ['dir', 'nfs', 'cifs', 'glusterfs', 'cephfs'];
/** Optional second network interface (b.nic2 + b.bridge2). Cloud-init guests get DHCP on it; containers get eth1. */
export const secondNic = (b: any, model: string, kind: 'vm' | 'cloud' | 'lxc' = 'vm'): Record<string, string> => {
  if (!b.nic2 || !b.bridge2) return {};
  if (!/^[\w.-]+$/.test(b.bridge2)) throw new Error('Invalid bridge for the second interface');
  const vlan = b.vlan2 ? `,tag=${Number(b.vlan2)}` : '';
  const rate = Number(b.rateMbit2) > 0 ? `,rate=${(Number(b.rateMbit2) / 8).toFixed(2)}` : '';
  if (kind === 'lxc') return { net1: `name=eth1,bridge=${b.bridge2},ip=dhcp${rate}${vlan}` };
  return { net1: `${model},bridge=${b.bridge2}${rate}${vlan}`, ...(kind === 'cloud' ? { ipconfig1: 'ip=dhcp' } : {}) };
};
export const netStr = (model: string, b: any) => `${model},bridge=${b.bridge || 'vmbr0'}${Number(b.rateMbit) > 0 ? `,rate=${(Number(b.rateMbit) / 8).toFixed(2)}` : ''}${b.vlan ? `,tag=${Number(b.vlan)}` : ''}`;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function ensureSnippets(storage: string) {
  const s = await pve<{ path?: string; content?: string }>('GET', `/storage/${encodeURIComponent(storage)}`);
  if (!s.path) throw new Error('snippets need a directory storage');
  const content = (s.content || '').split(',').filter(Boolean);
  if (!content.includes('snippets')) await pve('PUT', `/storage/${encodeURIComponent(storage)}`, { content: [...content, 'snippets'].join(',') });
  return `${s.path}/snippets`;
}

export type Ctx = { log: (s: string) => void; progress: (p: Job['progress']) => void };

/** Downloads on the Proxmox host (aria2c) unless the file is already there; reports progress to the job. */
export async function ensureFile(ctx: Ctx, kind: DlKind, storage: string, file: string, url: string) {
  if (await fileExists(storage, kind, file)) { ctx.log(`${file} is already on the host – skipping download`); return; }
  ctx.log(`Downloading ${file} on the Proxmox host (aria2c, 16 connections)…`);
  const id = await startDownload({ storage, kind, url, file });
  const t0 = Date.now();
  for (;;) {
    await sleep(2000);
    const j = (await listDownloads()).find((x) => x.id === id);
    if (!j) throw new Error('download job vanished');
    ctx.progress({ file, percent: j.percent || 0, done: j.done, total: j.total, speed: j.speed, eta: j.eta });
    if (j.state === 'done') { ctx.progress(undefined); ctx.log('Download finished'); return; }
    if (j.state === 'failed') throw new Error(`Download failed: ${j.tail}`);
    if (Date.now() - t0 > 45 * 60_000) throw new Error('Download timed out');
  }
}

/** Hands out VM/CT ids without collisions when several creations run at once (Proxmox's nextid returns the same id to all). */
const reservedVmids = new Set<number>();
export async function allocVmid(): Promise<number> {
  let id = Number(await pve('GET', '/cluster/nextid'));
  for (;;) {
    if (!reservedVmids.has(id)) {
      reservedVmids.add(id); // reserve FIRST (synchronously) so parallel creations can never pick the same id
      try { await pve('GET', '/cluster/nextid', { vmid: id }); return id; } catch { /* id is taken – stay reserved, try the next */ }
    }
    id++;
  }
}
export const releaseVmid = (id: number) => { setTimeout(() => reservedVmids.delete(id), 30_000); };

/** DNS servers for guests: the LAN gateway first (usually the router), then public resolvers; never the host's private/Tailscale one. */
export async function guestDns(bridge = 'vmbr0'): Promise<string> {
  try {
    const node = await getNode();
    const nets = await pve<any[]>('GET', `/nodes/${node}/network`);
    const gw = (nets.find((n) => n.iface === bridge) || nets.find((n) => n.gateway))?.gateway;
    return [gw, '1.1.1.1'].filter(Boolean).join(' ');
  } catch { return '1.1.1.1 8.8.8.8'; }
}

/** Taps a key a few times so the "Press any key to boot from CD" prompt of the Windows installer is accepted. */
export function kickBoot(node: string, vmid: number) {
  (async () => {
    await new Promise((r) => setTimeout(r, 4000));
    for (let i = 0; i < 25; i++) {
      try {
        await pve('PUT', `/nodes/${node}/qemu/${vmid}/sendkey`, { key: 'ret' });
      } catch {}
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
}

