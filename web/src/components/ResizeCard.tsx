'use client';
import { Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, Field, Notice, Table, useAction } from '@/components/ui';
import { pve, usePve } from '@/lib/client';

const UNIT: Record<string, number> = { K: 1 / 1024 / 1024, M: 1 / 1024, G: 1, T: 1024 };
/** Size of a disk config string (`local-lvm:vm-100-disk-0,size=32G,...`) in GB. */
const sizeGb = (s: string) => { const m = /size=(\d+(?:\.\d+)?)([KMGT])/.exec(s); return m ? Number(m[1]) * UNIT[m[2]] : 0; };
const gbText = (g: number) => (g >= 1024 ? `${+(g / 1024).toFixed(2)} TB` : g >= 1 ? `${+g.toFixed(2)} GB` : `${Math.round(g * 1024)} MB`);
const PENDING_KEYS = ['cores', 'sockets', 'memory', 'balloon', 'swap', 'vcpus'];

/** Changes CPU cores, memory and disk size of a VM or container after it was created. */
export default function ResizeCard({ base, type, cfg, refresh, on }: { base: string; type: string; cfg: any; refresh: () => void; on: boolean }) {
  const qemu = type === 'qemu';
  const { data: pending, mutate: rpending } = usePve<any[]>(`${base}/pending`, 8000);
  const { run, busy, error, msg } = useAction();
  const [f, setF] = useState<null | { cores: string; sockets: string; memory: string; swap: string }>(null);
  const [sizes, setSizes] = useState<Record<string, string>>({});

  const cores = Number(cfg.cores || 1);
  const sockets = Number(cfg.sockets || 1);
  const memMb = Number(cfg.memory || 0);
  const swapMb = Number(cfg.swap ?? 0);
  const form = f || { cores: String(cores), sockets: String(sockets), memory: String(+(memMb / 1024).toFixed(2)), swap: String(swapMb) };
  const dirty = !!f && (Number(f.cores) !== cores || Number(f.sockets) !== sockets || Math.round(Number(f.memory) * 1024) !== memMb || (!qemu && Number(f.swap) !== swapMb));

  const disks = Object.entries(cfg).filter(([k, v]) => (qemu ? /^(scsi|sata|virtio|ide)\d+$/.test(k) && !String(v).includes('media=cdrom') : /^(rootfs|mp\d+)$/.test(k))) as [string, string][];
  const waiting = (pending || []).filter((p) => PENDING_KEYS.includes(p.key) && p.pending !== undefined).map((p) => p.key);

  const apply = () => run('apply', async () => {
    const c = Number(form.cores), s = Number(form.sockets), mem = Math.round(Number(form.memory) * 1024);
    if (!Number.isInteger(c) || c < 1 || c > 256) throw new Error('CPU cores must be a whole number from 1 to 256');
    if (qemu && (!Number.isInteger(s) || s < 1 || s > 4)) throw new Error('Sockets must be 1-4');
    if (!Number.isFinite(mem) || mem < 128) throw new Error('Memory must be at least 0.125 GB');
    const body: Record<string, unknown> = { cores: c, memory: mem };
    if (qemu) {
      body.sockets = s;
      if (Number(cfg.balloon) > mem) body.balloon = mem; // the balloon target can never exceed the memory
    } else body.swap = Number(form.swap) || 0;
    await pve('PUT', `${base}/config`, body);
    setF(null); refresh(); setTimeout(() => { refresh(); rpending(); }, 1500);
  }, qemu && on ? 'Saved. A running VM needs a reboot to use the new CPU / memory.' : 'Saved');

  const grow = (key: string, cur: number) => run('disk' + key, async () => {
    const to = Number(sizes[key]);
    if (!Number.isFinite(to) || to <= cur) throw new Error(`The new size must be larger than ${gbText(cur)}. Disks cannot be shrunk.`);
    if (!confirmAction(`Grow ${key} from ${gbText(cur)} to ${gbText(to)}? This cannot be undone.`)) return;
    await pve('PUT', `${base}/resize`, { disk: key, size: `${Math.ceil(to)}G` });
    setSizes((s) => { const n = { ...s }; delete n[key]; return n; });
    refresh(); setTimeout(refresh, 1500);
  }, 'Disk grown. Extend the partition / file system inside the guest to use the new space.');

  const reboot = () => run('reboot', async () => {
    if (!confirmAction('Reboot now to apply the pending CPU / memory change? The VM restarts.')) return;
    await pve('POST', `${base}/status/reboot`);
    setTimeout(() => { refresh(); rpending(); }, 4000);
  }, 'Reboot started');

  return (
    <Card title={<span className="flex items-center gap-2"><Maximize2 className="h-4 w-4" />Resize</span>} pad={false}>
      <div className="space-y-3 p-4">
        <Notice error={error} msg={msg} />
        {qemu && on && waiting.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <Badge tone="amber">pending</Badge>
            <span>Saved but not active yet ({waiting.join(', ')}). The running VM must reboot to use it.</span>
            <Btn size="sm" busy={busy === 'reboot'} onClick={reboot}>Reboot now</Btn>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="CPU cores" className="w-28"><input className="input" type="number" min={1} max={256} value={form.cores} onChange={(e) => setF({ ...form, cores: e.target.value })} /></Field>
          {qemu && <Field label="Sockets" className="w-24"><input className="input" type="number" min={1} max={4} value={form.sockets} onChange={(e) => setF({ ...form, sockets: e.target.value })} /></Field>}
          <Field label="Memory (GB)" className="w-32"><input className="input" type="number" min={0.125} step={0.5} value={form.memory} onChange={(e) => setF({ ...form, memory: e.target.value })} /></Field>
          {!qemu && <Field label="Swap (MB)" className="w-28"><input className="input" type="number" min={0} step={128} value={form.swap} onChange={(e) => setF({ ...form, swap: e.target.value })} /></Field>}
          <Btn variant="primary" disabled={!dirty} busy={busy === 'apply'} onClick={apply}>Apply</Btn>
          {dirty && <Btn onClick={() => setF(null)}>Reset</Btn>}
        </div>
        <p className="text-xs text-slate-500">
          Configured: {qemu ? `${cores * sockets} vCPU (${sockets} × ${cores})` : `${cores} cores`}, {gbText(memMb / 1024)} memory.{' '}
          {qemu ? (on ? 'The VM is running: CPU and memory changes apply after a reboot.' : 'The VM is stopped: changes apply on the next start.') : on ? 'The container is running: changes apply immediately.' : 'Changes apply on the next start.'}
        </p>
      </div>
      <Table head={['Disk', 'Current size', 'New size (GB)', '']} empty={disks.length ? undefined : 'No disks.'}>
        {disks.map(([k, v]) => {
          const cur = sizeGb(v);
          return (
            <tr key={k}>
              <td className="td font-medium">{k} <span className="text-xs text-slate-500">{v.split(',')[0]}</span></td>
              <td className="td">{cur ? gbText(cur) : '–'}</td>
              <td className="td"><input className="input w-28" type="number" min={Math.floor(cur) + 1} placeholder={String(Math.ceil(cur) + 10)} value={sizes[k] ?? ''} onChange={(e) => setSizes({ ...sizes, [k]: e.target.value })} /></td>
              <td className="td"><Btn size="sm" disabled={!sizes[k]} busy={busy === 'disk' + k} onClick={() => grow(k, cur)}>Resize</Btn></td>
            </tr>
          );
        })}
      </Table>
      <p className="p-4 text-xs text-slate-500">
        Disks can only be made bigger, never smaller. After growing a disk, extend the partition and file system inside the guest (Windows: Disk Management → Extend Volume; Linux: growpart + resize2fs / xfs_growfs).
      </p>
    </Card>
  );
}
