'use client';
import { HardDrive, Plus, Unlink } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, Field, Notice, Table, useAction } from '@/components/ui';
import { pve, usePve } from '@/lib/client';
import { freeDiskKey } from '@/lib/disks-client';

const UNIT: Record<string, number> = { K: 1 / 1048576, M: 1 / 1024, G: 1, T: 1024 };
const sizeGb = (v: string) => { const m = /size=(\d+(?:\.\d+)?)([KMGT])/.exec(v); return m ? Number(m[1]) * UNIT[m[2]] : 0; };
const gbText = (g: number) => (g >= 1024 ? `${+(g / 1024).toFixed(2)} TB` : g >= 1 ? `${+g.toFixed(2)} GB` : `${Math.round(g * 1024)} MB`);

/** Lists every disk of a VM / container, adds new empty disks, and detaches or deletes them. */
export default function DisksCard({ base, type, cfg, refresh, on }: { base: string; type: string; cfg: any; refresh: () => void; on: boolean }) {
  const qemu = type === 'qemu';
  const node = base.split('/')[2];
  const { data: stores } = usePve<any[]>(`/nodes/${node}/storage?content=${qemu ? 'images' : 'rootdir'}`);
  const { run, busy, error, msg } = useAction();
  const disks = Object.entries(cfg).filter(([k, v]) => (qemu ? /^(scsi|sata|virtio|ide)\d+$/.test(k) : /^(rootfs|mp\d+)$/.test(k)) && !/media=cdrom|cloudinit/.test(String(v))) as [string, string][];
  const unused = Object.entries(cfg).filter(([k]) => /^unused\d+$/.test(k)) as [string, string][];
  const bootKeys = String(cfg.boot || '');
  const firstBus = (disks[0]?.[0] || 'scsi0').replace(/\d+$/, '');
  const [f, setF] = useState<{ size: string; storage: string; bus: string; path: string }>({ size: '10', storage: '', bus: '', path: '' });
  const bus = f.bus || (qemu ? (['scsi', 'sata', 'virtio'].includes(firstBus) ? firstBus : 'scsi') : 'mp');
  const key = (() => { try { return freeDiskKey(cfg, bus); } catch { return ''; } })();
  const storage = f.storage || String(disks[0]?.[1] || '').split(':')[0] || stores?.[0]?.storage || '';
  const storeType = (stores || []).find((s) => s.storage === storage)?.type;
  const path = f.path || (key ? `/mnt/disk${key.replace(/\D/g, '')}` : '');

  const add = () => run('add', async () => {
    const gb = Number(f.size);
    if (!Number.isInteger(gb) || gb < 1 || gb > 65536) throw new Error('Size must be a whole number of GB (1–65536)');
    if (!storage) throw new Error('Choose a storage');
    if (!key) throw new Error('This guest already has the maximum number of disks');
    let value: string;
    if (qemu) value = `${storage}:${gb},discard=on${cfg.scsihw === 'virtio-scsi-single' && bus === 'scsi' || bus === 'virtio' ? ',iothread=1' : ''}${['dir', 'nfs', 'cifs', 'glusterfs'].includes(storeType) ? ',format=qcow2' : ''}`;
    else {
      if (!/^\/[A-Za-z0-9._/-]+$/.test(path) || path === '/') throw new Error('Mount path must look like /mnt/data');
      value = `${storage}:${gb},mp=${path},backup=1`;
    }
    await pve('PUT', `${base}/config`, { [key]: value });
    setF({ size: '10', storage: '', bus: '', path: '' }); refresh(); setTimeout(refresh, 2000);
  }, qemu && on ? 'Disk added. Inside the VM it appears as a new empty disk – initialise and format it (Windows: Disk Management; Linux: lsblk, mkfs).' : qemu ? 'Disk added' : on ? 'Mount point added. A running container needs a restart to see it.' : 'Mount point added');

  const detach = (k: string) => run('d' + k, async () => {
    if (!confirmAction(`Detach ${k}? The VM stops seeing it. The data is kept as an "unused" disk that you can delete afterwards.`)) return;
    await pve('PUT', `${base}/config`, { delete: k }); refresh(); setTimeout(refresh, 2000);
  }, `${k} detached – its data is kept as an unused disk`);
  const destroy = (k: string, v: string) => run('x' + k, async () => {
    if (!confirmAction(`DELETE ${v.split(',')[0]} permanently? All data on this disk is lost and cannot be recovered.`)) return;
    await pve('PUT', `${base}/config`, { delete: k }); refresh(); setTimeout(refresh, 2000);
  }, 'Disk deleted');

  const rows: [string, string, boolean][] = [...disks.map(([k, v]) => [k, v, false] as [string, string, boolean]), ...unused.map(([k, v]) => [k, v, true] as [string, string, boolean])];
  return (
    <Card title={<span className="flex items-center gap-2"><HardDrive className="h-4 w-4" />Disks</span>} pad={false}>
      <div className="space-y-3 p-4">
        <Notice error={error} msg={msg} />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="New disk size (GB)" className="w-36"><input className="input" type="number" min={1} value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} /></Field>
          <Field label="Storage" className="w-44"><select className="input" value={storage} onChange={(e) => setF({ ...f, storage: e.target.value })}>{(stores || []).map((s) => <option key={s.storage} value={s.storage}>{s.storage}</option>)}</select></Field>
          {qemu && <Field label="Type" className="w-44"><select className="input" value={bus} onChange={(e) => setF({ ...f, bus: e.target.value })}><option value="scsi">SCSI (VirtIO)</option><option value="virtio">VirtIO block</option><option value="sata">SATA (any OS)</option></select></Field>}
          {!qemu && <Field label="Mount path inside the container" className="w-56"><input className="input" value={path} onChange={(e) => setF({ ...f, path: e.target.value })} /></Field>}
          <Btn variant="primary" busy={busy === 'add'} disabled={!stores || !key} onClick={add}><Plus className="h-4 w-4" />Add disk {key && <span className="text-xs opacity-70">({key})</span>}</Btn>
        </div>
        <p className="text-xs text-slate-500">Adds a new empty disk{qemu ? ' to the VM, even while it is running. Windows needs the VirtIO drivers for SCSI / VirtIO disks – pick SATA if the new disk does not show up.' : ' mounted inside the container.'}</p>
      </div>
      <Table head={['Disk', 'Volume', 'Size', '']} empty={rows.length ? undefined : 'No disks.'}>
        {rows.map(([k, v, isUnused]) => {
          const boot = !isUnused && (k === 'rootfs' || new RegExp(`(^|[=;,])${k}($|[;,])`).test(bootKeys));
          return (
            <tr key={k}>
              <td className="td font-medium">{k} {boot && <Badge tone="blue">system</Badge>}{isUnused && <Badge tone="amber">unused</Badge>}</td>
              <td className="td font-mono text-xs text-slate-500">{v.split(',')[0]}</td>
              <td className="td">{sizeGb(v) ? gbText(sizeGb(v)) : '–'}</td>
              <td className="td">
                {isUnused ? <Btn size="sm" variant="danger" busy={busy === 'x' + k} onClick={() => destroy(k, v)}>Delete permanently</Btn>
                  : boot ? <span className="text-xs text-slate-400">system disk</span>
                  : <Btn size="sm" busy={busy === 'd' + k} onClick={() => detach(k)}><Unlink className="h-3.5 w-3.5" />Detach</Btn>}
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
