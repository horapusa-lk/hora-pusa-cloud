'use client';
import { Lock, Monitor, Play, Power, PowerOff, RefreshCw, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { mutate } from 'swr';
import { Badge, Btn, Card, ErrorBox, Notice, PageHeader, Spinner, StatusBadge, Table, useAction } from '@/components/ui';
import { api, consoleUrl, fmtBytes, fmtUptime, pct, pve, useApi, useInfo, usePve } from '@/lib/client';
import { confirmAction } from '@/components/ui';
import QuotaBar from '@/components/QuotaBar';

export default function Guests() {
  const { data: info } = useInfo();
  const { data: me } = useApi<any>('/api/me');
  const isSuper = me?.role === 'super';
  const { data: admins } = useApi<any[]>(isSuper ? '/api/admins' : null);
  const owners = [me?.username, ...(admins || []).map((a) => a.username)].filter(Boolean) as string[];
  const setOwner = (g: any, owner: string) => run(`${g.vmid}-owner`, async () => { await api('/api/owner', { method: 'POST', body: { type: g.type, vmid: g.vmid, owner } }); refresh(); }, `${g.name} now belongs to ${owner}`);
  const { data, error, mutate: refresh } = usePve<any[]>('/cluster/resources?type=vm', 5000);
  const { busy, error: aerr, msg, run } = useAction();
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const toggle1 = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [showTpl, setShowTpl] = useState(false);
  useEffect(() => { try { setShowTpl(localStorage.getItem('hpc-show-templates') === '1'); } catch {} }, []);
  const toggleTpl = (v: boolean) => { setShowTpl(v); try { localStorage.setItem('hpc-show-templates', v ? '1' : '0'); } catch {} };
  const { data: ips, mutate: mips } = useApi<any>('/api/ips', 30000);
  const [scan, setScan] = useState<number | 'all' | null>(null);
  const recheck = async (vmid?: number) => { setScan(vmid ?? 'all'); try { mips(await api('/api/ips', { method: 'POST', body: vmid ? { vmid } : {} }), false); } finally { setScan(null); } };

  const act = (g: any, a: string) =>
    run(`${g.vmid}-${a}`, async () => {
      if ((a === 'stop' || a === 'reset') && !confirmAction(`${a === 'stop' ? 'Force stop' : 'Hard reset'} ${g.name} (${g.vmid})? This is like pulling the power plug.`)) return;
      await pve('POST', `/nodes/${g.node}/${g.type}/${g.vmid}/status/${a}`);
      setTimeout(() => refresh(), 1500);
      setTimeout(() => mutate((k) => typeof k === 'string' && k.startsWith('pve:/cluster')), 4000);
    }, `${a} sent to ${g.name}`);

  const bulk = (a: 'start' | 'shutdown' | 'snapshot') => run('bulk-' + a, async () => {
    const chosen = (data || []).filter((g) => picked.has(g.vmid) && !g.locked && !g.template);
    const targets = chosen.filter((g) => (a === 'start' ? g.status !== 'running' : a === 'shutdown' ? g.status === 'running' : true));
    if (!targets.length) throw new Error(a === 'start' ? 'None of the selected guests is stopped' : a === 'shutdown' ? 'None of the selected guests is running' : 'Nothing selected');
    const verb = a === 'start' ? 'Start' : a === 'shutdown' ? 'Shut down (gracefully)' : 'Take a snapshot of';
    if (!confirmAction(`${verb} ${targets.length} guest(s)?\n\n${targets.map((g) => `${g.vmid} ${g.name}`).join('\n')}`)) return;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const results = await Promise.allSettled(targets.map((g) => a === 'snapshot'
      ? pve('POST', `/nodes/${g.node}/${g.type}/${g.vmid}/snapshot`, { snapname: `bulk-${stamp}`, description: 'Bulk snapshot' })
      : pve('POST', `/nodes/${g.node}/${g.type}/${g.vmid}/status/${a}`)));
    const failed = results.map((r, i) => (r.status === 'rejected' ? `${targets[i].name}: ${(r.reason as Error).message}` : '')).filter(Boolean);
    setTimeout(() => refresh(), 1500);
    if (failed.length) throw new Error(`${targets.length - failed.length} done, ${failed.length} failed – ${failed.join('; ')}`);
    setPicked(new Set());
  }, 'Sent to the selected guests');

  const list = (data || []).filter((g) => g.type === 'qemu' || g.type === 'lxc').filter((g) => showTpl || !g.template).filter((g) => !filter || `${g.name} ${g.vmid}`.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => a.vmid - b.vmid);
  return (
    <>
      <PageHeader title="Virtual machines & containers" sub="Start, stop and open consoles. Click a name for snapshots, backups and hardware." actions={<>
        <input className="input !w-44" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300"><input type="checkbox" checked={showTpl} onChange={(e) => toggleTpl(e.target.checked)} />Show templates</label>
        <Btn onClick={() => refresh()}><RefreshCw className="h-4 w-4" /></Btn>
        <Btn busy={scan === 'all'} onClick={() => recheck()} title="Re-detect the IP address of all running guests">Re-check IPs</Btn>
        <Link href="/create" className="btn btn-primary">+ Create VM</Link>
      </>} />
      <QuotaBar />
      <div className="mb-3 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      {picked.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-950/30">
          <b>{picked.size} selected</b>
          <Btn size="sm" busy={busy === 'bulk-start'} onClick={() => bulk('start')}>Start</Btn>
          <Btn size="sm" busy={busy === 'bulk-shutdown'} onClick={() => bulk('shutdown')}>Shut down</Btn>
          <Btn size="sm" busy={busy === 'bulk-snapshot'} onClick={() => bulk('snapshot')}>Snapshot</Btn>
          <Btn size="sm" onClick={() => setPicked(new Set())}>Clear</Btn>
        </div>
      )}
      <Card pad={false}>
        {!data ? <Spinner /> : (
          <Table head={[<input key="all" type="checkbox" aria-label="Select all" checked={list.length > 0 && list.filter((g) => !g.locked && !g.template).every((g) => picked.has(g.vmid))} onChange={(e) => setPicked(e.target.checked ? new Set(list.filter((g) => !g.locked && !g.template).map((g) => g.vmid)) : new Set())} />, 'ID', 'Name', ...(isSuper ? ['Owner'] : []), 'Type', 'Status', 'IP address', 'CPU', 'Memory', 'Disk', 'Uptime', 'Actions']} empty={list.length ? undefined : 'Nothing here yet.'}>
            {list.map((g) => {
              const on = g.status === 'running';
              return (
                <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="td">{!g.locked && !g.template && <input type="checkbox" aria-label={`Select ${g.name}`} checked={picked.has(g.vmid)} onChange={() => toggle1(g.vmid)} />}</td>
                  <td className="td text-slate-500">{g.vmid}</td>
                  <td className="td font-medium">{g.locked ? <span className="text-slate-500" title="Created by another admin – only they and the super admin can manage it"><Lock className="mr-1 inline h-3.5 w-3.5" />{g.name}</span> : <Link className="hover:text-brand-600" href={`/guests/${g.type}/${g.vmid}`}>{g.name}</Link>}{g.locked ? <Badge>other admin</Badge> : null}{g.template ? <Badge tone="blue">template</Badge> : null}</td>
                  {isSuper && <td className="td"><select className="input !w-32 !py-1 text-xs" disabled={busy === `${g.vmid}-owner`} value={((g.tags || '').match(/hpc-owner-([^;,]+)/) || [])[1] || me?.username?.toLowerCase()} onChange={(e) => setOwner(g, e.target.value)}>{owners.map((o) => <option key={o} value={o.toLowerCase()}>{o}</option>)}</select></td>}
                  <td className="td"><Badge>{g.type === 'qemu' ? 'VM' : 'LXC'}</Badge></td>
                  <td className="td"><StatusBadge s={g.status} /></td>
                  <td className="td">
                    {g.locked ? <span className="text-xs italic text-slate-400">hidden</span> : (() => { const r = ips?.ips?.[g.vmid]; return (
                      <span className="flex items-center gap-1.5">
                        {r?.ip ? <code className={`rounded px-1.5 py-0.5 text-xs ${on ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`} title={`via ${r.via}, checked ${new Date(r.checked).toLocaleString()}${r.previous ? `, was ${r.previous}` : ''}`}>{r.ip}</code> : <span className="text-slate-400">–</span>}
                        {on && <button className="text-xs text-brand-600 hover:underline" onClick={() => recheck(g.vmid)}>{scan === g.vmid ? '…' : 'check'}</button>}
                      </span>); })()}
                  </td>
                  <td className="td">{on ? `${Math.round(g.cpu * 100)}%` : '–'} <span className="text-xs text-slate-400">/ {g.maxcpu}c</span></td>
                  <td className="td">{on ? `${pct(g.mem, g.maxmem)}% ` : ''}<span className="text-xs text-slate-400">{fmtBytes(g.maxmem, 0)}</span></td>
                  <td className="td text-slate-500">{fmtBytes(g.maxdisk, 0)}</td>
                  <td className="td text-slate-500">{on ? fmtUptime(g.uptime) : '–'}</td>
                  <td className="td">
                    <div className="flex gap-1">
                      {g.locked ? <span className="text-xs text-slate-400">no access</span> : <>
                      {!on && !g.template && <Btn size="sm" variant="primary" busy={busy === `${g.vmid}-start`} onClick={() => act(g, 'start')}><Play className="h-3.5 w-3.5" />Start</Btn>}
                      {on && <Btn size="sm" busy={busy === `${g.vmid}-shutdown`} onClick={() => act(g, 'shutdown')} title="Graceful shutdown (ACPI)"><Power className="h-3.5 w-3.5" />Shutdown</Btn>}
                      {on && <Btn size="sm" busy={busy === `${g.vmid}-reboot`} onClick={() => act(g, 'reboot')} title="Reboot"><RotateCcw className="h-3.5 w-3.5" /></Btn>}
                      {on && <Btn size="sm" variant="danger" busy={busy === `${g.vmid}-stop`} onClick={() => act(g, 'stop')} title="Force stop"><PowerOff className="h-3.5 w-3.5" /></Btn>}
                      {on && info && <a className="btn btn-sm" href={consoleUrl(info.pveHost, g)} target="_blank" rel="noreferrer" title="Open noVNC console in Proxmox"><Monitor className="h-3.5 w-3.5" />Console</a>}
                      </>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Console opens Proxmox’s noVNC in a new tab (log in to Proxmox there once). Force stop / hard reset are like pulling the plug.</p>
    </>
  );
}
