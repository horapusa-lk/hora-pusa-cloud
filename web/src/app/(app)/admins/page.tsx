'use client';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, ErrorBox, Field, Modal, Notice, PageHeader, Spinner, Table, useAction } from '@/components/ui';
import { api, useApi } from '@/lib/client';
import { PERMS, PRESETS } from '@/lib/perms';

const groups = Array.from(new Set(PERMS.map((p) => p.group)));

function PermBoxes({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">Quick presets:</span>
        {Object.entries(PRESETS).map(([k, p]) => <Btn key={k} size="sm" onClick={() => onChange(p.perms)}>{p.label}</Btn>)}
        <Btn size="sm" onClick={() => onChange([])}>Clear</Btn>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</div>
            <div className="space-y-1.5">
              {PERMS.filter((p) => p.group === g).map((p) => (
                <label key={p.key} className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={value.includes(p.key)} onChange={() => toggle(p.key)} />{p.label}</label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Admins() {
  const { data: admins, mutate, error } = useApi<any[]>('/api/admins');
  const { data: audit, mutate: maudit } = useApi<any[]>('/api/audit', 20000);
  const [aq, setAq] = useState('');
  const shown = (audit || []).filter((l) => !aq || `${l.user} ${l.action} ${l.detail}`.toLowerCase().includes(aq.toLowerCase()));
  const exportCsv = async () => {
    const all: any[] = await api('/api/audit?limit=20000');
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = all.filter((l) => !aq || `${l.user} ${l.action} ${l.detail}`.toLowerCase().includes(aq.toLowerCase()));
    const blob = new Blob([['time,user,action,detail', ...rows.map((l) => [l.time, l.user, l.action, l.detail].map(q).join(','))].join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `activity-log-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  const { run, busy, error: aerr, msg } = useAction();
  const [creating, setCreating] = useState(false);
  const [nu, setNu] = useState({ username: '', password: '', perms: PRESETS.operator.perms });
  const [edit, setEdit] = useState<any>(null);
  const [reset, setReset] = useState<any>(null);
  const [newPw, setNewPw] = useState('');
  const gen = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; return Array.from(crypto.getRandomValues(new Uint32Array(16)), (n) => a[n % a.length]).join(''); };

  return (
    <>
      <PageHeader title="Admins & access" sub="You are the super admin. Create admins and tick exactly what each one may do." actions={<Btn variant="primary" onClick={() => { setNu({ username: '', password: gen(), perms: PRESETS.operator.perms }); setCreating(true); }}><UserPlus className="h-4 w-4" />New admin</Btn>} />
      <div className="mb-3 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      <Card title="Admins" pad={false}>
        {!admins ? <Spinner /> : (
          <Table head={['Admin', 'Status', 'Permissions', 'Last login', 'Created by', '']} empty={admins.length ? undefined : 'No admins yet – create one with the button above.'}>
            {admins.map((a) => (
              <tr key={a.username}>
                <td className="td font-medium">{a.username}</td>
                <td className="td"><Badge tone={a.disabled ? 'red' : 'green'}>{a.disabled ? 'disabled' : 'active'}</Badge></td>
                <td className="td"><button className="text-brand-600 hover:underline" onClick={() => setEdit({ ...a })}>{a.perms.length} of {PERMS.length} – edit</button></td>
                <td className="td text-slate-500">{a.lastLogin ? new Date(a.lastLogin).toLocaleString() : 'never'}</td>
                <td className="td text-slate-500">{a.createdBy}</td>
                <td className="td"><div className="flex gap-1">
                  <Btn size="sm" onClick={() => { setReset(a); setNewPw(gen()); }}><KeyRound className="h-3.5 w-3.5" />Reset password</Btn>
                  <Btn size="sm" onClick={() => run('t' + a.username, async () => { await api('/api/admins', { method: 'PATCH', body: { username: a.username, disabled: !a.disabled } }); mutate(); maudit(); })}>{a.disabled ? 'Enable' : 'Disable'}</Btn>
                  <Btn size="sm" variant="danger" onClick={() => run('d' + a.username, async () => { if (!confirmAction(`Delete admin ${a.username}?`)) return; await api(`/api/admins?username=${encodeURIComponent(a.username)}`, { method: 'DELETE' }); mutate(); maudit(); })}><Trash2 className="h-3.5 w-3.5" /></Btn>
                </div></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Card title="Activity log (who did what)" className="mt-4" pad={false} actions={<><input className="input !w-44" placeholder="Filter user, action…" value={aq} onChange={(e) => setAq(e.target.value)} /><Btn size="sm" onClick={exportCsv}>Export CSV</Btn></>}>
        <div className="max-h-96 overflow-auto">
          <Table head={['Time', 'User', 'Action', 'Detail']} empty={shown.length ? undefined : 'Nothing yet.'}>
            {shown.map((l, i) => <tr key={i}><td className="td whitespace-nowrap text-slate-500">{new Date(l.time).toLocaleString()}</td><td className="td font-medium">{l.user}</td><td className="td font-mono text-xs">{l.action}</td><td className="td text-xs text-slate-500">{l.detail}</td></tr>)}
          </Table>
        </div>
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title="Create admin" wide>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Username"><input className="input" value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value })} /></Field>
            <Field label="Password (min 10) – share it securely" hint={<button className="text-brand-600" onClick={() => setNu({ ...nu, password: gen() })}>generate another</button>}><input className="input font-mono" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></Field>
          </div>
          <PermBoxes value={nu.perms} onChange={(perms) => setNu({ ...nu, perms })} />
          <Btn variant="primary" busy={busy === 'create'} onClick={() => run('create', async () => { await api('/api/admins', { method: 'POST', body: nu }); setCreating(false); mutate(); maudit(); }, `Admin created. Username ${nu.username} – password ${nu.password}`)}>Create admin</Btn>
        </div>
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Permissions – ${edit?.username}`} wide>
        {edit && <div className="space-y-4"><PermBoxes value={edit.perms} onChange={(perms) => setEdit({ ...edit, perms })} /><LimitsBox username={edit.username} />
          <Btn variant="primary" busy={busy === 'save'} onClick={() => run('save', async () => { await api('/api/admins', { method: 'PATCH', body: { username: edit.username, perms: edit.perms } }); setEdit(null); mutate(); maudit(); }, 'Permissions saved (effective immediately)')}>Save permissions</Btn></div>}
      </Modal>
      <Modal open={!!reset} onClose={() => setReset(null)} title={`Reset password – ${reset?.username}`}>
        <div className="space-y-3"><Field label="New password (min 10)"><input className="input font-mono" value={newPw} onChange={(e) => setNewPw(e.target.value)} /></Field>
          <Btn variant="primary" busy={busy === 'reset'} onClick={() => run('reset', async () => { await api('/api/admins', { method: 'PATCH', body: { username: reset.username, password: newPw } }); setReset(null); maudit(); }, `Password for ${reset?.username} is now: ${newPw}`)}>Set password</Btn></div>
      </Modal>
    </>
  );
}

/** What this admin may own in total. Empty = no limit. Saved on its own button, separately from permissions. */
function LimitsBox({ username }: { username: string }) {
  const { data, mutate } = useApi<Record<string, { limits: Record<string, number>; usage: Record<string, number> }>>('/api/quotas?all=1');
  const { run, busy, error, msg } = useAction();
  const [f, setF] = useState<Record<string, string> | null>(null);
  const cur = data?.[username];
  if (!cur) return null;
  const form = f || Object.fromEntries(['vms', 'cores', 'memGb', 'diskGb'].map((k) => [k, cur.limits[k] === undefined ? '' : String(cur.limits[k])]));
  const FIELDS: [string, string][] = [['vms', 'VMs / containers'], ['cores', 'CPU cores'], ['memGb', 'Memory (GB)'], ['diskGb', 'Disk (GB)']];
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="mb-1 text-sm font-semibold">Limits for {username}</div>
      <p className="mb-2 text-xs text-slate-500">The most this admin may own in total (counted over all their VMs, running or not). Leave a box empty for no limit. Disk counts every disk of every VM. Enforced by this app only.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FIELDS.map(([k, l]) => <Field key={k} label={l} hint={`using ${+cur.usage[k].toFixed(1)}`}><input className="input" type="number" min={0} value={form[k]} onChange={(e) => setF({ ...form, [k]: e.target.value })} placeholder="no limit" /></Field>)}
      </div>
      <Notice error={error} msg={msg} />
      <div className="mt-2"><Btn busy={busy === 'lim'} disabled={!f} onClick={() => run('lim', async () => { await api('/api/quotas', { method: 'PUT', body: { username, limits: form } }); setF(null); mutate(); }, 'Limits saved')}>Save limits</Btn></div>
    </div>
  );
}
