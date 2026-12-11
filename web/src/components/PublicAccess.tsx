'use client';
import { Copy, Download, Globe, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, Field, Notice, Table, useAction } from '@/components/ui';
import { api, useApi } from '@/lib/client';

type Fwd = { id: string; vmid: number; proto: string; pub: number; port: number; kind: 'ssh' | 'rdp' | 'user'; label?: string; status: 'active' | 'pending' | 'stopped' };
type Resp = { enabled: boolean; host: string; tsHost?: string; min: number; max: number; maxUser: number; forwards: Fwd[]; relay?: { ok: boolean; at: number; error?: string } };

const tone = (s: string) => (s === 'active' ? 'green' : s === 'pending' ? 'amber' : 'gray');
const copy = (t: string) => navigator.clipboard?.writeText(t);

/** Public SSH/RDP address of a VM (set up automatically) plus the extra port forwards its owner may manage. */
export default function PublicAccess({ vmid, windows, name }: { vmid: string; windows: boolean; name: string }) {
  const { data, mutate } = useApi<Resp>(`/api/forwards?vmid=${vmid}`, 8000);
  const { data: me } = useApi<any>('/api/me');
  const { run, busy, error, msg } = useAction();
  const [f, setF] = useState({ proto: 'tcp', port: '', label: '' });
  if (!data || !data.enabled) return null;

  const sys = data.forwards.filter((x) => x.kind !== 'user' && x.proto === 'tcp');
  const mine = data.forwards.filter((x) => x.kind === 'user');
  const isSuper = me?.role === 'super';
  const rdpFile = (port: number, host = data.host) => {
    const blob = new Blob([`full address:s:${host}:${port}\r\nusername:s:${localStorage.getItem('rdpuser') || 'rdpadmin'}\r\nprompt for credentials:i:1\r\n`], { type: 'application/x-rdp' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.rdp`; a.click();
  };

  return (
    <Card title={<span className="flex items-center gap-2"><Globe className="h-4 w-4" />Public access</span>} pad={false}>
      <div className="space-y-3 p-4 text-sm">
        <Notice error={error} msg={msg} />
        {sys.length === 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-500">This VM has no public {windows ? 'RDP' : 'SSH'} port yet.</span>
            {isSuper && <Btn size="sm" variant="primary" busy={busy === 'ensure'} onClick={() => run('ensure', async () => { await api('/api/forwards', { method: 'POST', body: { vmid: Number(vmid), ensure: true } }); await mutate(); }, 'Public access enabled')}>Enable public access</Btn>}
          </div>
        )}
        {sys.map((s) => {
          const addr = `${data.host}:${s.pub}`;
          return (
            <div key={s.id} className="flex flex-wrap items-center gap-2">
              <Badge tone={s.kind === 'rdp' ? 'blue' : 'green'}>{s.kind === 'rdp' ? 'RDP' : 'SSH'}</Badge>
              <code className="rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{addr}</code>
              <button className="btn btn-sm" title="Copy address" onClick={() => copy(addr)}><Copy className="h-3 w-3" /></button>
              {s.kind === 'ssh' && <><code className="text-xs text-slate-500">ssh -p {s.pub} &lt;user&gt;@{data.host}</code><button className="btn btn-sm" title="Copy command" onClick={() => copy(`ssh -p ${s.pub} <user>@${data.host}`)}><Copy className="h-3 w-3" /></button></>}
              {s.kind === 'rdp' && <Btn size="sm" onClick={() => rdpFile(s.pub)}><Download className="h-3.5 w-3.5" />Download .rdp</Btn>}
              {data.tsHost && <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">· via Tailscale <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{data.tsHost}:{s.pub}</code><button className="btn btn-sm" title="Copy Tailscale address" onClick={() => copy(`${data.tsHost}:${s.pub}`)}><Copy className="h-3 w-3" /></button>{s.kind === 'rdp' && <button className="btn btn-sm" onClick={() => rdpFile(s.pub, data.tsHost)}><Download className="h-3 w-3" />.rdp</button>}</span>}
              <Badge tone={tone(s.status) as any}>{s.status === 'active' ? 'reachable' : s.status === 'pending' ? 'waiting for the VM address…' : 'VM stopped'}</Badge>
              {isSuper && <Btn size="sm" variant="danger" title="Remove (super admin)" onClick={() => run('rm' + s.id, async () => { if (!confirmAction('Remove the public SSH/RDP port of this VM?')) return; await api(`/api/forwards?id=${s.id}`, { method: 'DELETE' }); await mutate(); })}><Trash2 className="h-3.5 w-3.5" /></Btn>}
            </div>
          );
        })}
        {sys.length > 0 && <p className="text-xs text-slate-500">The {windows ? 'RDP' : 'SSH'} port is assigned automatically and stays with this VM. It cannot be changed here.</p>}
      </div>
      {sys.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800">
            <Field label="Protocol" className="w-24"><select className="input" value={f.proto} onChange={(e) => setF({ ...f, proto: e.target.value })}><option value="tcp">TCP</option><option value="udp">UDP</option></select></Field>
            <Field label="Port inside the VM" className="w-36"><input className="input" inputMode="numeric" placeholder="e.g. 8080" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Label" className="min-w-36 flex-1"><input className="input" maxLength={40} placeholder="web server" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
            <Btn variant="primary" disabled={!f.port || mine.length >= data.maxUser} busy={busy === 'add'} onClick={() => run('add', async () => {
              await api('/api/forwards', { method: 'POST', body: { vmid: Number(vmid), proto: f.proto, port: Number(f.port), label: f.label } });
              setF({ proto: 'tcp', port: '', label: '' }); await mutate();
            }, 'Port forward added')}><Plus className="h-4 w-4" />Add forward</Btn>
          </div>
          {mine.length > 0 && (
            <Table head={['Public address', 'Goes to', 'Label', 'Status', '']}>
              {mine.map((x) => (
                <tr key={x.id}>
                  <td className="td"><code>{data.host}:{x.pub}</code> <button className="btn btn-sm ml-1" onClick={() => copy(`${data.host}:${x.pub}`)}><Copy className="h-3 w-3" /></button> <span className="text-xs text-slate-500">{x.proto.toUpperCase()}</span></td>
                  <td className="td">port {x.port} in the VM</td>
                  <td className="td text-slate-500">{x.label || '–'}</td>
                  <td className="td"><Badge tone={tone(x.status) as any}>{x.status === 'active' ? 'active' : x.status === 'pending' ? 'applying…' : 'VM stopped'}</Badge></td>
                  <td className="td"><Btn size="sm" variant="danger" onClick={() => run('rm' + x.id, async () => { if (!confirmAction(`Remove the forward ${data.host}:${x.pub}?`)) return; await api(`/api/forwards?id=${x.id}`, { method: 'DELETE' }); await mutate(); })}><Trash2 className="h-3.5 w-3.5" /></Btn></td>
                </tr>
              ))}
            </Table>
          )}
          {data.relay && !data.relay.ok && data.relay.error && <p className="border-t border-slate-200 p-4 text-xs text-red-600 dark:border-slate-800">Relay problem: {data.relay.error}</p>}
        </>
      )}
    </Card>
  );
}
