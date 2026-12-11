'use client';
import { Archive, Lock, Pencil, Play, ShieldCheck, Trash2, Unlock } from 'lucide-react';
import { useState } from 'react';
import useSWR from 'swr';
import { Badge, Btn, Card, confirmAction, ErrorBox, Field, Modal, Notice, PageHeader, Spinner, Table, useAction } from '@/components/ui';
import { fmtBytes, fmtTime, pve, useInfo, usePve } from '@/lib/client';

export default function Backups() {
  const { data: info } = useInfo();
  const node = info?.node;
  const { data: stores } = usePve<any[]>(node ? `/nodes/${node}/storage?content=backup` : null);
  const { data: guests } = usePve<any[]>('/cluster/resources?type=vm');
  const { data: jobs, mutate: mj } = usePve<any[]>('/cluster/backup', 20000);
  const { data: list, mutate, error } = useSWR(node && stores ? ['bk', node, stores.map((s) => s.storage).join()] : null, async () => (await Promise.all(stores!.map((s) => pve<any[]>('GET', `/nodes/${node}/storage/${s.storage}/content?content=backup`)))).flat().sort((a, b) => b.ctime - a.ctime), { refreshInterval: 20000 });
  const { run, busy, error: aerr, msg } = useAction();
  const [vm, setVm] = useState('');
  const [st, setSt] = useState('');
  const [sched, setSched] = useState('sun 02:00');
  const gs = (guests || []).filter((g) => (g.type === 'qemu' || g.type === 'lxc') && !g.locked);
  const target = st || stores?.[0]?.storage || '';
  const chosen = vm || String(gs[0]?.vmid || '');
  const [edit, setEdit] = useState<any>(null);
  const keepOf = (j: any) => Object.fromEntries(String(j['prune-backups'] || '').split(',').filter(Boolean).map((x: string) => x.split('=')));
  const openEdit = (j: any) => { const k = keepOf(j); setEdit({ id: j.id, schedule: j.schedule || '', enabled: j.enabled !== 0, mode: j.mode || 'snapshot', last: k['keep-last'] || '', daily: k['keep-daily'] || '', weekly: k['keep-weekly'] || '', monthly: k['keep-monthly'] || '' }); };
  const saveEdit = () => run('edit', async () => {
    const keep = [['keep-last', edit.last], ['keep-daily', edit.daily], ['keep-weekly', edit.weekly], ['keep-monthly', edit.monthly]].filter(([, v]) => String(v).trim() !== '').map(([k, v]) => `${k}=${Number(v)}`);
    if (keep.some((x) => !/=\d+$/.test(x) || x.endsWith('=0'))) throw new Error('Keep counts must be whole numbers of 1 or more (leave empty to skip)');
    if (!edit.schedule.trim()) throw new Error('Enter a schedule, for example "daily" or "sun 02:00"');
    await pve('PUT', `/cluster/backup/${edit.id}`, { schedule: edit.schedule.trim(), enabled: edit.enabled ? 1 : 0, mode: edit.mode, 'prune-backups': keep.length ? keep.join(',') : 'keep-all=1' });
    setEdit(null); mj();
  }, 'Backup job saved');
  const runNow = (j: any) => run('now' + j.id, async () => {
    const what = j.vmid ? `guest(s) ${j.vmid}` : 'ALL guests';
    if (!confirmAction(`Run this backup job now for ${what}? It can take a while and uses disk space on ${j.storage}.`)) return;
    await pve('POST', `/nodes/${node}/vzdump`, { ...(j.vmid ? { vmid: j.vmid } : { all: 1 }), storage: j.storage, mode: j.mode || 'snapshot', compress: j.compress || 'zstd' });
  }, 'Backup started – follow it in Tasks & Logs');
  const setProtect = (b: any) => run('p' + b.volid, async () => { await pve('PUT', `/nodes/${node}/storage/${b.volid.split(':')[0]}/content/${encodeURIComponent(b.volid)}`, { protected: b.protected ? 0 : 1 }); mutate(); }, b.protected ? 'Backup unprotected' : 'Backup protected – it will not be pruned or deleted');
  // newest backup per guest, for the coverage table
  const newest = new Map<number, { t: number; n: number }>();
  for (const b of list || []) { const o = newest.get(b.vmid); newest.set(b.vmid, { t: Math.max(o?.t || 0, b.ctime || 0), n: (o?.n || 0) + 1 }); }
  const covered = (guests || []).filter((g) => (g.type === 'qemu' || g.type === 'lxc') && !g.template && !g.locked && !/(^|[;,])hpc-template([;,]|$)/.test(String(g.tags || ''))).sort((a, b) => a.vmid - b.vmid);
  const ageDays = (t?: number) => (t ? (Date.now() / 1000 - t) / 86400 : Infinity);

  return (
    <>
      <PageHeader title="Backups" sub="Back up guests with vzdump, restore them, and schedule recurring jobs." />
      <div className="mb-4 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      <Card title="Back up now" className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Guest" className="w-60"><select className="input" value={chosen} onChange={(e) => setVm(e.target.value)}>{gs.map((g) => <option key={g.vmid} value={g.vmid}>{g.vmid} – {g.name}</option>)}</select></Field>
          <Field label="Storage" className="w-48"><select className="input" value={target} onChange={(e) => setSt(e.target.value)}>{(stores || []).map((s) => <option key={s.storage}>{s.storage}</option>)}</select></Field>
          <Btn variant="primary" busy={busy === 'bk'} disabled={!chosen || !target} onClick={() => run('bk', async () => { await pve('POST', `/nodes/${node}/vzdump`, { vmid: chosen, storage: target, mode: 'snapshot', compress: 'zstd' }); }, 'Backup started – follow progress on the Tasks page')}><Archive className="h-4 w-4" />Start backup</Btn>
          <Field label="Schedule (systemd calendar)" className="w-44"><input className="input" value={sched} onChange={(e) => setSched(e.target.value)} /></Field>
          <Btn busy={busy === 'job'} disabled={!chosen || !target} onClick={() => run('job', async () => { await pve('POST', '/cluster/backup', { vmid: chosen, storage: target, schedule: sched, mode: 'snapshot', compress: 'zstd', enabled: 1, 'prune-backups': 'keep-last=3' }); mj(); }, 'Scheduled job created (keeps last 3)')}>Schedule job</Btn>
        </div>
      </Card>
      <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Backup coverage</span>} className="mb-4" pad={false}>
        <Table head={['Guest', 'Newest backup', 'Backups kept', 'Status']} empty={covered.length || !guests ? undefined : 'No guests.'}>
          {covered.map((g) => { const n = newest.get(g.vmid); const d = ageDays(n?.t); const off = /(^|[;,])nobackup([;,]|$)/.test(String(g.tags || ''));
            return (<tr key={g.vmid}><td className="td font-medium">{g.vmid} – {g.name}</td><td className="td text-slate-500">{n ? fmtTime(n.t) : 'never'}</td><td className="td">{n?.n || 0}</td>
              <td className="td">{off ? <Badge>excluded (nobackup tag)</Badge> : d === Infinity ? <Badge tone="red">never backed up</Badge> : d > 7 ? <Badge tone="amber">{Math.floor(d)} days old</Badge> : <Badge tone="green">{d < 1 ? 'today' : `${Math.floor(d)} d ago`}</Badge>}</td></tr>); })}
        </Table>
        {!list && <Spinner />}
      </Card>
      <Card title="Scheduled jobs" className="mb-4" pad={false}>
        <Table head={['Job', 'Guests', 'Storage', 'Schedule', 'Enabled', '']} empty={(jobs || []).length ? undefined : 'No scheduled backup jobs.'}>
          {(jobs || []).map((j) => (
            <tr key={j.id}><td className="td font-mono text-xs">{j.id}</td><td className="td">{j.vmid || (j.all ? 'all' : '')}</td><td className="td">{j.storage}</td><td className="td">{j.schedule}<div className="text-xs text-slate-500">keeps {String(j['prune-backups'] || 'everything').replace(/keep-/g, '').replace(/,/g, ', ')}</div></td><td className="td"><Badge tone={j.enabled === 0 ? 'gray' : 'green'}>{j.enabled === 0 ? 'off' : 'on'}</Badge></td>
              <td className="td"><div className="flex gap-1"><Btn size="sm" title="Run this job now" busy={busy === 'now' + j.id} onClick={() => runNow(j)}><Play className="h-3.5 w-3.5" /></Btn><Btn size="sm" title="Edit schedule and retention" onClick={() => openEdit(j)}><Pencil className="h-3.5 w-3.5" /></Btn><Btn size="sm" variant="danger" onClick={() => run('j' + j.id, async () => { if (!confirmAction('Delete this backup job?')) return; await pve('DELETE', `/cluster/backup/${j.id}`); mj(); })}><Trash2 className="h-3.5 w-3.5" /></Btn></div></td></tr>
          ))}
        </Table>
      </Card>
      <Card title="Backup archives" pad={false}>
        {!list ? <Spinner /> : (
          <Table head={['Archive', 'Guest', 'Created', 'Size', 'Actions']} empty={list.length ? undefined : 'No backups yet.'}>
            {list.map((b) => {
              const type = b.volid.includes('vzdump-lxc') ? 'lxc' : 'qemu';
              return (
                <tr key={b.volid}>
                  <td className="td font-mono text-xs">{b.volid}</td><td className="td">{b.vmid}</td><td className="td text-slate-500">{fmtTime(b.ctime)}</td><td className="td">{fmtBytes(b.size)}</td>
                  <td className="td"><div className="flex gap-1">
                    <Btn size="sm" title={b.protected ? 'Protected from pruning and deletion – click to unprotect' : 'Protect from pruning and deletion'} busy={busy === 'p' + b.volid} onClick={() => setProtect(b)}>{b.protected ? <Lock className="h-3.5 w-3.5 text-emerald-600" /> : <Unlock className="h-3.5 w-3.5" />}</Btn>
                    <Btn size="sm" onClick={() => run('r' + b.volid, async () => { const id = await pve('GET', '/cluster/nextid'); if (!confirmAction(`Restore as NEW ${type} with ID ${id}?`)) return; await pve('POST', `/nodes/${node}/${type}`, { vmid: id, archive: b.volid }); }, 'Restore started as a new guest – see Tasks')}>Restore as new</Btn>
                    <Btn size="sm" variant="danger" onClick={() => run('d' + b.volid, async () => { if (!confirmAction('Delete this backup file?')) return; await pve('DELETE', `/nodes/${node}/storage/${b.volid.split(':')[0]}/content/${encodeURIComponent(b.volid)}`); setTimeout(() => mutate(), 1500); })}><Trash2 className="h-3.5 w-3.5" /></Btn>
                  </div></td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Backup job ${edit?.id || ''}`}>
        {edit && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} />Job is switched on</label>
            <Field label="Schedule" hint='Examples: "daily", "sun 02:00", "mon..fri 23:30", "*-*-01 03:00" (monthly)'><input className="input" value={edit.schedule} onChange={(e) => setEdit({ ...edit, schedule: e.target.value })} /></Field>
            <Field label="Mode"><select className="input" value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value })}><option value="snapshot">snapshot (VM keeps running)</option><option value="suspend">suspend</option><option value="stop">stop (shuts the VM down during the backup)</option></select></Field>
            <div><div className="mb-1 text-sm font-medium">How many backups to keep per guest</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {([['last', 'Last'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] as const).map(([k, l]) => <Field key={k} label={l}><input className="input" type="number" min={1} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>)}
              </div>
              <p className="mt-1 text-xs text-slate-500">Older backups are deleted automatically after each run. Leave all empty to keep everything (the disk fills up). Protected backups are never deleted.</p>
            </div>
            <Notice error={aerr} msg={null} />
            <Btn variant="primary" busy={busy === 'edit'} onClick={saveEdit}>Save job</Btn>
          </div>
        )}
      </Modal>
    </>
  );
}
