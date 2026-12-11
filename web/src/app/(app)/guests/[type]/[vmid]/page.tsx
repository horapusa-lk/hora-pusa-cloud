'use client';
import { Camera, Copy, Pause, Download, Monitor, Network, Play, Power, PowerOff, RotateCcw, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import useSWR from 'swr';
import Chart from '@/components/Chart';
import NetworkCard from '@/components/NetworkCard';
import PublicAccess from '@/components/PublicAccess';
import DisksCard from '@/components/DisksCard';
import ResizeCard from '@/components/ResizeCard';
import { Badge, Btn, Card, confirmAction, ErrorBox, Field, Modal, Notice, PageHeader, Spinner, StatusBadge, Table, useAction } from '@/components/ui';
import { api, consoleUrl, fmtBytes, fmtTime, fmtUptime, pve, useApi, useInfo, usePve } from '@/lib/client';

const TABS = ['Summary', 'Hardware', 'Snapshots', 'Backups', 'Danger zone'];

export default function GuestDetail() {
  const { type, vmid } = useParams<{ type: string; vmid: string }>();
  const router = useRouter();
  const { data: info } = useInfo();
  const node = info?.node;
  const base = node ? `/nodes/${node}/${type}/${vmid}` : null;
  const { data: st, error: stErr, mutate: rst } = usePve<any>(base && `${base}/status/current`, 4000);
  const { data: cfg, mutate: rcfg } = usePve<any>(base && `${base}/config`, 15000);
  const [tab, setTab] = useState('Summary');
  const [tf, setTf] = useState('hour');
  const { data: rrd } = usePve<any[]>(base && `${base}/rrddata?timeframe=${tf}`, 30000);
  const { busy, error, msg, run } = useAction();
  const [ip, setIp] = useState<any>(null);

  if (stErr && /another admin|Forbidden|403/i.test(String((stErr as any).message || stErr))) return <Card><p className="p-2 text-sm">This VM belongs to another admin. Only its creator and the super admin can manage it.</p><Link href="/guests" className="text-sm text-brand-600 hover:underline">← all guests</Link></Card>;
  if (!st || !cfg || !info) return <Spinner />;
  const on = st.status === 'running';
  const paused = type === 'qemu' && st.qmpstatus === 'paused';
  const power = (a: string) => run(a, async () => {
    if ((a === 'stop' || a === 'reset') && !confirmAction(`${a} ${st.name}? Like pulling the power plug.`)) return;
    if (a === 'suspend' && !confirmAction(`Pause ${st.name}? It freezes in memory (network and users stop) until you press Resume. Nothing is lost.`)) return;
    await pve('POST', `${base}/status/${a}`); setTimeout(() => rst(), 1500);
  }, `${a} sent`);

  const data = (rrd || []).map((r) => ({ ...r, cpu: r.cpu != null ? r.cpu * 100 : null }));
  const net0 = cfg.net0 as string | undefined;
  const mac = net0?.match(/([0-9A-F]{2}(:[0-9A-F]{2}){5})/i)?.[1];

  const findIp = () => run('ip', async () => { setIp(await api(`/api/vm-ip?vmid=${vmid}`)); });
  const rdpFile = (host: string) => {
    const blob = new Blob([`full address:s:${host}\r\nusername:s:${localStorage.getItem('rdpuser') || 'rdpadmin'}\r\nprompt for credentials:i:1\r\n`], { type: 'application/x-rdp' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${st.name}.rdp`; a.click();
  };

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3">{st.name || cfg.hostname} <span className="text-base font-normal text-slate-400">#{vmid}</span> <StatusBadge s={paused ? 'paused' : st.status} /></span>}
        sub={<Link href="/guests" className="hover:underline">← all guests</Link>}
        actions={<>
          {!on && <Btn variant="primary" busy={busy === 'start'} onClick={() => power('start')}><Play className="h-4 w-4" />Start</Btn>}
          {on && <Btn busy={busy === 'shutdown'} onClick={() => power('shutdown')}><Power className="h-4 w-4" />Shutdown</Btn>}
          {on && <Btn busy={busy === 'reboot'} onClick={() => power('reboot')}><RotateCcw className="h-4 w-4" />Reboot</Btn>}
          {on && type === 'qemu' && !paused && <Btn busy={busy === 'suspend'} onClick={() => power('suspend')} title="Freeze the VM in memory; Resume continues exactly where it stopped"><Pause className="h-4 w-4" />Pause</Btn>}
          {paused && <Btn variant="primary" busy={busy === 'resume'} onClick={() => power('resume')}><Play className="h-4 w-4" />Resume</Btn>}
          {on && type === 'qemu' && <Btn busy={busy === 'reset'} onClick={() => power('reset')}>Reset</Btn>}
          {on && <Btn variant="danger" busy={busy === 'stop'} onClick={() => power('stop')}><PowerOff className="h-4 w-4" />Force stop</Btn>}
          {on && <a className="btn" target="_blank" rel="noreferrer" href={consoleUrl(info.pveHost, { type, vmid: Number(vmid), node: node!, name: st.name })}><Monitor className="h-4 w-4" />Console</a>}
        </>}
      />
      <div className="mb-4 space-y-2"><Notice error={error} msg={msg} /></div>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>{t}</button>)}
      </div>

      {tab === 'Summary' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Status">
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-slate-500">Uptime</dt><dd>{on ? fmtUptime(st.uptime) : '–'}</dd>
                <dt className="text-slate-500">CPU</dt><dd>{on ? `${Math.round(st.cpu * 100)}%` : '–'} of {st.cpus} cores</dd>
                <dt className="text-slate-500">Memory</dt><dd>{on ? fmtBytes(st.mem) : '–'} / {fmtBytes(st.maxmem)}</dd>
                <dt className="text-slate-500">Disk</dt><dd>{fmtBytes(st.maxdisk)}</dd>
                <dt className="text-slate-500">Net in/out</dt><dd>{fmtBytes(st.netin)} / {fmtBytes(st.netout)}</dd>
                <dt className="text-slate-500">OS type</dt><dd>{cfg.ostype}</dd>
                <dt className="text-slate-500">Start at boot</dt><dd>{cfg.onboot ? 'yes' : 'no'}</dd>
              </dl>
            </Card>
            <Card title="Network / remote access" className="lg:col-span-2">
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500">MAC</span><code>{mac || '–'}</code>
                  {type === 'qemu' && <Btn size="sm" busy={busy === 'ip'} onClick={findIp} disabled={!on}><Search className="h-3.5 w-3.5" />Find IP address</Btn>}
                </div>
                {ip && (ip.ip
                  ? <div className="flex flex-wrap items-center gap-2"><Badge tone="green">{ip.ip}</Badge><span className="text-xs text-slate-500">found via {ip.via}</span>
                      {cfg.ostype?.startsWith('win') && <Btn size="sm" onClick={() => rdpFile(ip.ip)}><Download className="h-3.5 w-3.5" />Download .rdp</Btn>}</div>
                  : <p className="text-amber-600">No IP found yet (VM may still be installing / booting).</p>)}
                {cfg.description && <pre className="whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-xs dark:bg-slate-800">{cfg.description}</pre>}
              </div>
            </Card>
          </div>
          <PublicAccess vmid={vmid} windows={!!cfg.ostype?.startsWith('win')} name={st.name || cfg.hostname} />
          <div className="flex justify-end">
            <div className="flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
              {['hour', 'day', 'week'].map((t) => <button key={t} onClick={() => setTf(t)} className={`rounded-md px-2.5 py-1 text-xs font-medium ${tf === t ? 'bg-brand-600 text-white' : 'text-slate-500'}`}>{t}</button>)}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="CPU"><Chart data={data} format={(v) => `${v.toFixed(0)}%`} domain={[0, 100]} series={[{ key: 'cpu', label: 'CPU', color: '#6366f1' }]} /></Card>
            <Card title="Memory"><Chart data={data} format={(v) => fmtBytes(v, 0)} series={[{ key: 'mem', label: 'Used', color: '#10b981' }]} /></Card>
            <Card title="Network"><Chart data={data} format={(v) => fmtBytes(v, 0) + '/s'} series={[{ key: 'netin', label: 'In', color: '#0ea5e9' }, { key: 'netout', label: 'Out', color: '#ec4899' }]} /></Card>
            <Card title="Disk I/O"><Chart data={data} format={(v) => fmtBytes(v, 0) + '/s'} series={[{ key: 'diskread', label: 'Read', color: '#f59e0b' }, { key: 'diskwrite', label: 'Write', color: '#ef4444' }]} /></Card>
          </div>
          <TagsNotes type={type} vmid={Number(vmid)} cfg={cfg} refresh={() => rcfg()} />
        </div>
      )}
      {tab === 'Hardware' && <div className="space-y-4"><ResizeCard base={base!} type={type} cfg={cfg} refresh={() => rcfg()} on={on} /><DisksCard base={base!} type={type} cfg={cfg} refresh={() => rcfg()} on={on} /><NetworkCard base={base!} type={type} cfg={cfg} refresh={() => rcfg()} on={on} /><Hardware base={base!} type={type} cfg={cfg} refresh={() => rcfg()} on={on} /></div>}
      {tab === 'Snapshots' && <><AutoSnapshots type={type} vmid={Number(vmid)} /><Snapshots base={base!} type={type} /></>}
      {tab === 'Backups' && <Backups node={node!} type={type} vmid={vmid} />}
      {tab === 'Danger zone' && (
        <Card title="Clone / delete">
          <div className="space-y-4">
            <Clone base={base!} type={type} name={st.name} />
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-2 text-sm text-slate-500">Permanently delete this {type === 'qemu' ? 'VM' : 'container'} and all its disks.{on && ' It must be stopped first.'}</p>
              <Btn variant="danger" disabled={on} busy={busy === 'del'} onClick={() => run('del', async () => {
                if (!confirmAction(`DELETE ${st.name} (${vmid}) and all its disks? This cannot be undone.`)) return;
                await pve('DELETE', `${base}?purge=1&destroy-unreferenced-disks=1`); router.push('/guests');
              })}><Trash2 className="h-4 w-4" />Delete {type === 'qemu' ? 'VM' : 'container'}</Btn>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

function Clone({ base, type, name }: { base: string; type: string; name: string }) {
  const { run, busy, error, msg } = useAction();
  const [n, setN] = useState(`${name}-clone`);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Clone name" className="w-64"><input className="input" value={n} onChange={(e) => setN(e.target.value)} /></Field>
        <Btn busy={busy === 'clone'} onClick={() => run('clone', async () => {
          const id = await pve('GET', '/cluster/nextid');
          await pve('POST', `${base}/clone`, { newid: id, [type === 'qemu' ? 'name' : 'hostname']: n, full: 1 });
        }, 'Clone task started – see Tasks.')}><Copy className="h-4 w-4" />Full clone</Btn>
      </div>
      <Notice error={error} msg={msg} />
    </div>
  );
}

function Hardware({ base, type, cfg, refresh, on }: { base: string; type: string; cfg: any; refresh: () => void; on: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<any>({});
  const { run, busy, error, msg } = useAction();
  const rows = Object.entries(cfg).filter(([k]) => k !== 'digest').sort(([a], [b]) => a.localeCompare(b));
  return (
    <Card title="Configuration" actions={<Btn size="sm" onClick={() => { setF({ onboot: !!cfg.onboot, name: cfg.name || cfg.hostname }); setOpen(true); }}>Edit</Btn>}>
      <Notice error={error} msg={msg} />
      <dl className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {rows.map(([k, v]) => <div key={k} className="grid grid-cols-3 gap-2 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="col-span-2 break-all font-mono text-xs">{String(v)}</dd></div>)}
      </dl>
      <Extras base={base} type={type} cfg={cfg} refresh={refresh} />
      <Modal open={open} onClose={() => setOpen(false)} title="Edit hardware">
        <div className="space-y-3">
          <Field label="Name"><input className="input" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.onboot} onChange={(e) => setF({ ...f, onboot: e.target.checked })} />Start at boot</label>
          <Btn variant="primary" busy={busy === 'save'} onClick={() => run('save', async () => {
            const body: any = { onboot: f.onboot ? 1 : 0, [type === 'qemu' ? 'name' : 'hostname']: f.name };
            await pve('PUT', `${base}/config`, body); setOpen(false); refresh();
          }, 'Saved')}>Save</Btn>
        </div>
      </Modal>
    </Card>
  );
}

function Snapshots({ base, type }: { base: string; type: string }) {
  const { data, mutate, error } = usePve<any[]>(`${base}/snapshot`, 10000);
  const { run, busy, error: aerr, msg } = useAction();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  return (
    <Card title="Snapshots" pad={false}>
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-4 dark:border-slate-800">
        <Field label="Name" className="w-44"><input className="input" placeholder="before-update" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description" className="min-w-48 flex-1"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Btn variant="primary" disabled={!/^[A-Za-z][\w-]{0,39}$/.test(name)} busy={busy === 'snap'} onClick={() => run('snap', async () => { await pve('POST', `${base}/snapshot`, { snapname: name, description: desc, ...(type === 'qemu' ? { vmstate: 0 } : {}) }); setName(''); setTimeout(() => mutate(), 2500); }, 'Snapshot task started')}><Camera className="h-4 w-4" />Take snapshot</Btn>
      </div>
      <div className="space-y-2 p-4 pb-0"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      {!data ? <Spinner /> : (
        <Table head={['Name', 'Description', 'Taken', 'Actions']}>
          {data.filter((s) => s.name !== 'current').map((s) => (
            <tr key={s.name}>
              <td className="td font-medium">{s.name}</td><td className="td text-slate-500">{s.description}</td><td className="td text-slate-500">{fmtTime(s.snaptime)}</td>
              <td className="td"><div className="flex gap-1">
                <Btn size="sm" onClick={() => run('rb' + s.name, async () => { if (!confirmAction(`Roll back to "${s.name}"? Current state will be lost.`)) return; await pve('POST', `${base}/snapshot/${s.name}/rollback`); }, 'Rollback started')}>Rollback</Btn>
                <Btn size="sm" variant="danger" onClick={() => run('del' + s.name, async () => { if (!confirmAction(`Delete snapshot "${s.name}"?`)) return; await pve('DELETE', `${base}/snapshot/${s.name}`); setTimeout(() => mutate(), 2500); }, 'Delete started')}><Trash2 className="h-3.5 w-3.5" /></Btn>
              </div></td>
            </tr>
          ))}
        </Table>
      )}
      {data && data.filter((s) => s.name !== 'current').length === 0 && <p className="p-4 text-center text-sm text-slate-500">No snapshots.</p>}
    </Card>
  );
}

function Backups({ node, type, vmid }: { node: string; type: string; vmid: string }) {
  const { data: stores } = usePve<any[]>(`/nodes/${node}/storage?content=backup`);
  const [storage, setStorage] = useState('');
  const sel = storage || stores?.[0]?.storage || '';
  const { data: list, mutate } = usePve<any[]>(sel ? `/nodes/${node}/storage/${sel}/content?content=backup&vmid=${vmid}` : null, 15000);
  const { run, busy, error, msg } = useAction();
  const [mode, setMode] = useState('snapshot');
  return (
    <Card title="Backups" pad={false}>
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-4 dark:border-slate-800">
        <Field label="Backup storage" className="w-48"><select className="input" value={sel} onChange={(e) => setStorage(e.target.value)}>{(stores || []).map((s) => <option key={s.storage}>{s.storage}</option>)}</select></Field>
        <Field label="Mode" className="w-40"><select className="input" value={mode} onChange={(e) => setMode(e.target.value)}><option value="snapshot">snapshot (live)</option><option value="suspend">suspend</option><option value="stop">stop</option></select></Field>
        <Btn variant="primary" busy={busy === 'bk'} disabled={!sel} onClick={() => run('bk', async () => { await pve('POST', `/nodes/${node}/vzdump`, { vmid, storage: sel, mode, compress: 'zstd' }); setTimeout(() => mutate(), 5000); }, 'Backup started – follow it on the Tasks page')}>Backup now</Btn>
      </div>
      <div className="space-y-2 p-4 pb-0"><Notice error={error} msg={msg} /></div>
      {!list ? <Spinner /> : (
        <Table head={['Backup', 'Created', 'Size', 'Actions']} empty={list.length ? undefined : 'No backups for this guest on this storage.'}>
          {list.map((b) => (
            <tr key={b.volid}>
              <td className="td font-mono text-xs">{b.volid}</td><td className="td text-slate-500">{fmtTime(b.ctime)}</td><td className="td">{fmtBytes(b.size)}</td>
              <td className="td"><div className="flex gap-1">
                <Btn size="sm" onClick={() => run('rs' + b.volid, async () => { if (!confirmAction(`Restore ${b.volid} over ${type} ${vmid}? Existing data will be overwritten (the guest must be stopped).`)) return; await pve('POST', `/nodes/${node}/${type}`, { vmid, archive: b.volid, force: 1 }); }, 'Restore started – see Tasks')}>Restore</Btn>
                <Btn size="sm" variant="danger" onClick={() => run('d' + b.volid, async () => { if (!confirmAction('Delete this backup file?')) return; await pve('DELETE', `/nodes/${node}/storage/${sel}/content/${encodeURIComponent(b.volid)}`); setTimeout(() => mutate(), 2000); })}><Trash2 className="h-3.5 w-3.5" /></Btn>
              </div></td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Extras({ base, type, cfg, refresh }: { base: string; type: string; cfg: any; refresh: () => void }) {
  const { run, busy, error, msg } = useAction();
  const cds = Object.entries(cfg).filter(([k, v]) => /^(ide|sata|scsi)\d+$/.test(k) && String(v).includes('media=cdrom')) as [string, string][];
  const [cd, setCd] = useState('');
  const [iso, setIso] = useState('');
  const node = base.split('/')[2];
  const { data: stores } = usePve<any[]>(`/nodes/${node}/storage?content=iso`);
  const { data: isos } = useSWR(stores ? ['isos2', stores.map((s) => s.storage).join()] : null, async () => (await Promise.all(stores!.map((s) => pve<any[]>('GET', `/nodes/${node}/storage/${s.storage}/content?content=iso`)))).flat());
  return (
    <div className="mt-5 grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-2 dark:border-slate-800">
      {type === 'qemu' && <div className="space-y-2"><h3 className="text-sm font-semibold">CD/DVD drive</h3>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Drive"><select className="input" value={cd || cds[0]?.[0] || ''} onChange={(e) => setCd(e.target.value)}>{cds.map(([k, v]) => <option key={k} value={k}>{k} – {v.split(',')[0]}</option>)}</select></Field>
          <Field label="ISO" className="min-w-48 flex-1"><select className="input" value={iso} onChange={(e) => setIso(e.target.value)}><option value="">– select –</option>{(isos || []).map((i) => <option key={i.volid}>{i.volid}</option>)}</select></Field>
          <Btn busy={busy === 'mount'} disabled={!iso || !cds.length} onClick={() => run('mount', async () => { await pve('PUT', `${base}/config`, { [cd || cds[0][0]]: `${iso},media=cdrom` }); refresh(); }, 'ISO mounted')}>Mount</Btn>
          <Btn busy={busy === 'eject'} disabled={!cds.length} onClick={() => run('eject', async () => { await pve('PUT', `${base}/config`, { [cd || cds[0][0]]: 'none,media=cdrom' }); refresh(); }, 'Ejected')}>Eject</Btn>
        </div></div>}
      <div className="md:col-span-2"><Notice error={error} msg={msg} /></div>
    </div>
  );
}

/** Tags (search/grouping labels) and free-text notes for a guest. */
function TagsNotes({ type, vmid, cfg, refresh }: { type: string; vmid: number; cfg: any; refresh: () => void }) {
  const mine = String(cfg.tags || '').split(/[;,\s]+/).filter((t) => t && !t.startsWith('hpc-'));
  const [tags, setTags] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const { run, busy, error, msg } = useAction();
  const tagText = tags ?? mine.join(', ');
  const noteText = notes ?? String(cfg.description || '');
  const dirty = tags !== null || notes !== null;
  return (
    <Card title="Tags & notes">
      <div className="space-y-3">
        <Field label="Tags" hint={<>Comma separated, e.g. <code>work, windows</code>. Add <code>nobackup</code> to leave this VM out of the “no recent backup” alert.</>}><input className="input" value={tagText} onChange={(e) => setTags(e.target.value)} placeholder="no tags" /></Field>
        <Field label="Notes"><textarea className="input min-h-24" value={noteText} onChange={(e) => setNotes(e.target.value)} placeholder="Who uses this VM, what it is for, passwords you must not forget…" /></Field>
        <Notice error={error} msg={msg} />
        <div className="flex gap-2">
          <Btn variant="primary" disabled={!dirty} busy={busy === 'meta'} onClick={() => run('meta', async () => {
            await api('/api/guest-meta', { method: 'POST', body: { type, vmid, tags: tagText.split(/[,;\s]+/).filter(Boolean), notes: noteText } });
            setTags(null); setNotes(null); refresh();
          }, 'Saved')}>Save</Btn>
          {dirty && <Btn onClick={() => { setTags(null); setNotes(null); }}>Reset</Btn>}
        </div>
      </div>
    </Card>
  );
}

const EVERY_LABEL: Record<string, string> = { hourly: 'every hour', '6h': 'every 6 hours', daily: 'every day', weekly: 'every week' };

/** Automatic snapshots: take one on a schedule and keep only the newest few. */
function AutoSnapshots({ type, vmid }: { type: string; vmid: number }) {
  const { data: rule, mutate } = useApi<any>(`/api/snapshot-schedule?vmid=${vmid}`, 30000);
  const { run, busy, error, msg } = useAction();
  const [f, setF] = useState<null | { enabled: boolean; every: string; keep: string }>(null);
  if (rule === undefined) return null;
  const form = f || { enabled: !!rule?.enabled, every: rule?.every || 'daily', keep: String(rule?.keep || 7) };
  return (
    <Card title="Automatic snapshots" className="mb-4">
      <div className="space-y-3">
        <p className="text-xs text-slate-500">The server takes a snapshot on a schedule and deletes the oldest automatic ones. Snapshots you take by hand are never touched. Snapshots use disk space as the VM changes, so keep only a few.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={form.enabled} onChange={(e) => setF({ ...form, enabled: e.target.checked })} />Switched on</label>
          <Field label="How often" className="w-44"><select className="input" value={form.every} onChange={(e) => setF({ ...form, every: e.target.value })}>{Object.entries(EVERY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Keep newest" className="w-28"><input className="input" type="number" min={1} max={30} value={form.keep} onChange={(e) => setF({ ...form, keep: e.target.value })} /></Field>
          <Btn variant="primary" disabled={!f} busy={busy === 'sched'} onClick={() => run('sched', async () => { await api('/api/snapshot-schedule', { method: 'PUT', body: { type, vmid, ...form, keep: Number(form.keep) } }); setF(null); mutate(); }, 'Saved')}>Save</Btn>
        </div>
        {rule?.enabled && <p className="text-xs text-slate-500">{rule.lastOk ? `Last automatic snapshot: ${new Date(rule.lastOk).toLocaleString()}.` : 'No automatic snapshot yet – the first one is taken within a minute.'}{rule.lastError && <span className="text-red-600"> Last attempt failed: {rule.lastError}</span>}</p>}
        <Notice error={error} msg={msg} />
      </div>
    </Card>
  );
}
