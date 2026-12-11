import { DIR_TYPES } from './vmcommon';
import { pve } from './pve';

export { freeDiskKey } from './disks-client';
import { freeDiskKey } from './disks-client';

/** Sizes accepted for an extra disk, in GB. */
export const validDiskGb = (n: unknown) => Number.isInteger(Number(n)) && Number(n) >= 1 && Number(n) <= 65536;

/** Adds empty disks to a guest that was just created (before it is started, so containers do not need a restart). */
export async function addExtraDisks(node: string, type: 'qemu' | 'lxc', vmid: number, storage: string, sizes: number[], log: (s: string) => void) {
  if (!sizes.length) return;
  const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(storage)}`);
  const fmt = type === 'qemu' && DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
  for (const gb of sizes) {
    const cfg = await pve<Record<string, unknown>>('GET', `/nodes/${node}/${type}/${vmid}/config`);
    const key = freeDiskKey(cfg, type === 'qemu' ? 'scsi' : 'mp');
    const value = type === 'qemu' ? `${storage}:${gb},discard=on,iothread=1${fmt}` : `${storage}:${gb},mp=/mnt/disk${key.slice(2)},backup=1`;
    log(`Adding a ${gb} GB disk (${key})…`);
    await pve('PUT', `/nodes/${node}/${type}/${vmid}/config`, { [key]: value });
  }
}
