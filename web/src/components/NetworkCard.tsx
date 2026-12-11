'use client';
import { Network, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, Field, Modal, Notice, Table, useAction } from '@/components/ui';
import { pve, usePve } from '@/lib/client';

type Kv = [string, string][];
const parse = (s: string): Kv => s.split(',').filter(Boolean).map((p) => { const i = p.indexOf('='); return (i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)]) as [string, string]; });
const get = (kv: Kv, k: string) => kv.find(([x]) => x === k)?.[1];
const put = (kv: Kv, k: string, v: string | null) => {
  const i = kv.findIndex(([x]) => x === k);
  if (v === null || v === '') { if (i >= 0) kv.splice(i, 1); } else if (i >= 0) kv[i][1] = v; else kv.push([k, v]);
};
const join = (kv: Kv) => kv.map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(',');
const MODELS = ['virtio', 'e1000', 'e1000e', 'rtl8139', 'vmxnet3'];
const mbit = (rate?: string) => (rate ? Math.round(Number(rate) * 8) : 0);

type Nic = { key: string; idx: number; kv: Kv; model?: string; mac?: string; bridge: string; tag?: string; rate: number; down: boolean; ip?: string; name?: string };

function nicsOf(cfg: any, type: string): Nic[] {
  return Object.keys(cfg).filter((k) => /^net\d+$/.test(k)).map((key) => {
    const kv = parse(String(cfg[key]));
    const idx = Number(key.slice(3));
    const model = type === 'qemu' ? kv.find(([k]) => MODELS.includes(k))?.[0] : undefined;
    return {
      key, idx, kv, model,
      mac: type === 'qemu' ? (model ? get(kv, model) : undefined) : get(kv, 'hwaddr'),
      bridge: get(kv, 'bridge') || '–', tag: get(kv, 'tag'), rate: mbit(get(kv, 'rate')),
      down: get(kv, 'link_down') === '1',
      ip: type === 'lxc' ? get(kv, 'ip') : String(cfg[`ipconfig${idx}`] || '').replace(/^ip=/, '') || undefined,
      name: get(kv, 'name'),
    };
  }).sort((a, b) => a.idx - b.idx);
}

/** Lists, adds, edits and removes the network interfaces of a VM or container. */
export default function NetworkCard({ base, type, cfg, refresh, on }: { base: string; type: string; cfg: any; refresh: () => void; on: boolean }) {
  const node = base.split('/')[2];
  const { data: nets } = usePve<any[]>(`/nodes/${node}/network`);
  const bridges = (nets || []).filter((n) => n.type === 'bridge' || n.type === 'OVSBridge').map((n) => n.iface as string).sort();
  const nics = nicsOf(cfg, type);
  const cloudInit = type === 'qemu' && Object.values(cfg).some((v) => String(v).includes('cloudinit'));
  const { run, busy, error, msg } = useAction();
  const [m, setM] = useState<null | { key: string | null; bridge: string; tag: string; rate: string; model: string; down: boolean }>(null);

  const usedIdx = new Set(nics.map((n) => n.idx));
  const freeIdx = Array.from({ length: 32 }, (_, i) => i).find((i) => !usedIdx.has(i));
  const defaultModel = nics.find((n) => n.model)?.model || 'virtio';

  const openAdd = () => setM({ key: null, bridge: bridges.find((b) => !nics.some((n) => n.bridge === b)) || bridges[0] || 'vmbr0', tag: '', rate: '0', model: defaultModel, down: false });
  const openEdit = (n: Nic) => setM({ key: n.key, bridge: n.bridge === '–' ? bridges[0] || '' : n.bridge, tag: n.tag || '', rate: String(n.rate), model: n.model || 'virtio', down: n.down });

  const save = () => run('save', async () => {
    if (!m) return;
    if (!/^[\w.-]+$/.test(m.bridge)) throw new Error('Choose a bridge');
    const tag = m.tag.trim() ? Number(m.tag) : null;
    if (tag !== null && !(Number.isInteger(tag) && tag >= 1 && tag <= 4094)) throw new Error('VLAN must be 1-4094 (or empty)');
    const rate = Number(m.rate) > 0 ? (Number(m.rate) / 8).toFixed(2) : null;
    if (m.key) {
      const kv = parse(String(cfg[m.key]));
      put(kv, 'bridge', m.bridge); put(kv, 'tag', tag === null ? null : String(tag)); put(kv, 'rate', rate);
      if (type === 'qemu') put(kv, 'link_down', m.down ? '1' : null);
      await pve('PUT', `${base}/config`, { [m.key]: join(kv) });
    } else {
      if (freeIdx === undefined) throw new Error('No free interface slot');
      const key = `net${freeIdx}`;
      const kv: Kv = type === 'qemu' ? [[m.model, '']] : [['name', `eth${freeIdx}`]];
      put(kv, 'bridge', m.bridge);
      if (type === 'lxc') { put(kv, 'ip', 'dhcp'); put(kv, 'type', 'veth'); }
      put(kv, 'tag', tag === null ? null : String(tag)); put(kv, 'rate', rate);
      if (type === 'qemu' && m.down) put(kv, 'link_down', '1');
      await pve('PUT', `${base}/config`, { [key]: join(kv), ...(cloudInit ? { [`ipconfig${freeIdx}`]: 'ip=dhcp' } : {}) });
    }
    setM(null); refresh(); setTimeout(refresh, 2500);
  }, m?.key ? 'Interface updated' : 'Interface added');

  const remove = (n: Nic) => run('rm' + n.key, async () => {
    if (!confirmAction(`Remove ${n.key} (${n.mac || n.name || 'interface'}) from this ${type === 'qemu' ? 'VM' : 'container'}?${nics.length === 1 || n.idx === 0 ? ' This is the primary interface – the guest may lose its network connection.' : ''}`)) return;
    await pve('PUT', `${base}/config`, { delete: [n.key, ...(type === 'qemu' && cfg[`ipconfig${n.idx}`] ? [`ipconfig${n.idx}`] : [])].join(',') });
    refresh(); setTimeout(refresh, 2500);
  }, 'Interface removed');

  return (
    <Card title={<span className="flex items-center gap-2"><Network className="h-4 w-4" />Network interfaces</span>} pad={false}
      actions={<Btn size="sm" variant="primary" onClick={openAdd} disabled={freeIdx === undefined}><Plus className="h-3.5 w-3.5" />Add interface</Btn>}>
      <div className="space-y-2 px-4 pt-4"><Notice error={error} msg={msg} /></div>
      <Table head={['Interface', type === 'qemu' ? 'Model' : 'Name', 'MAC', 'Bridge', 'VLAN', 'Speed limit', 'Address', '']} empty={nics.length ? undefined : 'No network interfaces.'}>
        {nics.map((n) => (
          <tr key={n.key}>
            <td className="td font-medium">{n.key} {n.down && <Badge tone="amber">disconnected</Badge>}</td>
            <td className="td">{n.model || n.name || '–'}</td>
            <td className="td font-mono text-xs">{n.mac || '–'}</td>
            <td className="td">{n.bridge}</td>
            <td className="td">{n.tag || '–'}</td>
            <td className="td">{n.rate ? `${n.rate} Mbit/s` : 'unlimited'}</td>
            <td className="td text-slate-500">{n.ip || '–'}</td>
            <td className="td"><div className="flex gap-1">
              <Btn size="sm" onClick={() => openEdit(n)}><Pencil className="h-3.5 w-3.5" />Edit</Btn>
              <Btn size="sm" variant="danger" busy={busy === 'rm' + n.key} onClick={() => remove(n)}><Trash2 className="h-3.5 w-3.5" /></Btn>
            </div></td>
          </tr>
        ))}
      </Table>
      <p className="p-4 text-xs text-slate-500">
        {on ? 'The guest is running: adding, removing or moving an interface applies live (the guest may need a moment to pick it up). ' : ''}
        {type === 'qemu' && cloudInit ? 'New interfaces on cloud-init guests get DHCP configured; reboot the guest if it does not appear. ' : type === 'qemu' ? 'Linux guests may need the new interface configured inside the OS; Windows enables DHCP automatically. ' : 'New container interfaces use DHCP. '}
        The model of an existing interface cannot be changed (the guest would need other drivers).
      </p>
      <Modal open={!!m} onClose={() => setM(null)} title={m?.key ? `Edit ${m.key}` : 'Add network interface'}>
        {m && (
          <div className="space-y-3">
            <Field label="Bridge">
              {bridges.length
                ? <select className="input" value={m.bridge} onChange={(e) => setM({ ...m, bridge: e.target.value })}>{bridges.map((b) => <option key={b}>{b}</option>)}</select>
                : <input className="input" value={m.bridge} onChange={(e) => setM({ ...m, bridge: e.target.value })} />}
            </Field>
            {type === 'qemu' && !m.key && (
              <Field label="Model" hint="virtio is fastest; use e1000 for Windows without virtio drivers (defaults to the same as the first interface)">
                <select className="input" value={m.model} onChange={(e) => setM({ ...m, model: e.target.value })}>{MODELS.map((x) => <option key={x}>{x}</option>)}</select>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="VLAN tag (optional)"><input className="input" inputMode="numeric" value={m.tag} onChange={(e) => setM({ ...m, tag: e.target.value.replace(/\D/g, '') })} /></Field>
              <Field label="Speed limit (Mbit/s, 0 = unlimited)"><input className="input" inputMode="numeric" value={m.rate} onChange={(e) => setM({ ...m, rate: e.target.value.replace(/\D/g, '') })} /></Field>
            </div>
            {type === 'qemu' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={m.down} onChange={(e) => setM({ ...m, down: e.target.checked })} />Disconnected (cable unplugged)</label>}
            <Btn variant="primary" busy={busy === 'save'} onClick={save}>{m.key ? 'Save' : 'Add interface'}</Btn>
          </div>
        )}
      </Modal>
    </Card>
  );
}
