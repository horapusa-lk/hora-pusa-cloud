'use client';
import Link from 'next/link';
import { useState } from 'react';
import Chart from '@/components/Chart';
import { Badge, Card, ErrorBox, PageHeader, Progress, Spinner, StatusBadge, Tile, WhiteBar } from '@/components/ui';
import { api, fmtBytes, fmtTime, fmtUptime, pct, useApi, useInfo, usePve } from '@/lib/client';

const TF = ['hour', 'day', 'week', 'month'];

export default function Dashboard() {
  const { data: info } = useInfo();
  const node = info?.node;
  const [tf, setTf] = useState('hour');
  const { data: st, error: e1 } = usePve<any>(node ? `/nodes/${node}/status` : null, 5000);
  const { data: rrd } = usePve<any[]>(node ? `/nodes/${node}/rrddata?timeframe=${tf}` : null, 30000);
  const { data: res } = usePve<any[]>('/cluster/resources', 8000);
  const { data: tasks } = usePve<any[]>('/cluster/tasks', 10000);
  const { data: ips, mutate: mips } = useApi<any>('/api/ips', 30000);
  const [checking, setChecking] = useState(false);
  const recheck = async () => { setChecking(true); try { mips(await api('/api/ips', { method: 'POST', body: {} }), false); } finally { setChecking(false); } };

  if (e1) return <ErrorBox error={e1} />;
  if (!st || !res) return <Spinner />;
  const guests = res.filter((r) => r.type === 'qemu' || r.type === 'lxc').sort((a, b) => a.vmid - b.vmid);
  const stores = res.filter((r) => r.type === 'storage');
  const running = guests.filter((g) => g.status === 'running').length;
  const cpuP = Math.round(st.cpu * 100);
  const memP = pct(st.memory.used, st.memory.total);
  const rootP = pct(st.rootfs.used, st.rootfs.total);
  const data = (rrd || []).map((r) => ({ ...r, cpu: r.cpu != null ? r.cpu * 100 : null, iowait: r.iowait != null ? r.iowait * 100 : null }));

  return (
    <>
      <PageHeader title="Dashboard" sub={`${st.cpuinfo.model} · ${st.cpuinfo.cpus} threads · Proxmox VE ${st.pveversion?.split('/')[1] || ''} · kernel ${st.kversion?.split(' ')[1] || ''}`} actions={
        <div className="flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
          {TF.map((t) => <button key={t} onClick={() => setTf(t)} className={`rounded-md px-2.5 py-1 text-xs font-medium ${tf === t ? 'bg-brand-600 text-white' : 'text-slate-500'}`}>{t}</button>)}
        </div>
      } />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Tile tone="indigo" label="CPU" value={`${cpuP}%`} sub={`Load ${st.loadavg?.slice(0, 3).join(' / ')}`}><WhiteBar value={cpuP} /></Tile>
        <Tile tone="emerald" label="Memory" value={`${memP}%`} sub={`${fmtBytes(st.memory.used)} / ${fmtBytes(st.memory.total)}`}><WhiteBar value={memP} /></Tile>
        <Tile tone="amber" label="Root disk" value={`${rootP}%`} sub={`${fmtBytes(st.rootfs.used)} / ${fmtBytes(st.rootfs.total)}`}><WhiteBar value={rootP} /></Tile>
        <Tile tone="sky" label="Uptime" value={fmtUptime(st.uptime)} sub={`${running}/${guests.length} guests running`} />
        <Tile tone="pink" label="Server IP" value={<span className="text-xl">{ips?.host?.detected || info?.pveHost || '…'}</span>} sub={ips?.host ? `checked ${new Date(ips.host.checked).toLocaleTimeString()}${ips.host.previous ? ` · was ${ips.host.previous}` : ''}` : 'not checked yet'}>
          <button className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-medium hover:bg-white/30" onClick={recheck}>{checking ? 'Checking…' : 'Re-check IP'}</button>
        </Tile>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="CPU usage"><Chart data={data} format={(v) => `${v.toFixed(0)}%`} domain={[0, 100]} series={[{ key: 'cpu', label: 'CPU', color: '#6366f1' }, { key: 'iowait', label: 'IO wait', color: '#f59e0b' }]} /></Card>
        <Card title="Memory"><Chart data={data} format={(v) => fmtBytes(v, 0)} series={[{ key: 'memused', label: 'Used', color: '#10b981' }, { key: 'memtotal', label: 'Total', color: '#64748b' }]} /></Card>
        <Card title="Network traffic (bytes/s)"><Chart data={data} format={(v) => fmtBytes(v, 0) + '/s'} series={[{ key: 'netin', label: 'In', color: '#0ea5e9' }, { key: 'netout', label: 'Out', color: '#ec4899' }]} /></Card>
        <Card title="Server load"><Chart data={data} format={(v) => v.toFixed(2)} series={[{ key: 'loadavg', label: 'Load avg', color: '#8b5cf6' }]} /></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Guests" className="lg:col-span-2" actions={<Link href="/guests" className="text-xs text-brand-600">All →</Link>} pad={false}>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {guests.length === 0 && <p className="p-4 text-sm text-slate-500">No VMs or containers yet.</p>}
            {guests.map((g) => (
              <Link key={g.id} href={g.locked ? '/guests' : `/guests/${g.type}/${g.vmid}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <span className="w-12 text-sm text-slate-500">{g.vmid}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
                <Badge tone={g.type === 'qemu' ? 'blue' : 'amber'}>{g.type === 'qemu' ? 'VM' : 'CT'}</Badge>{g.locked ? <Badge>other admin</Badge> : null}{ips?.ips?.[g.vmid]?.ip && <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">{ips.ips[g.vmid].ip}</code>}
                <StatusBadge s={g.status} />
                <span className="w-40 text-xs text-slate-500">{g.status === 'running' ? `CPU ${Math.round((g.cpu || 0) * 100)}% · RAM ${pct(g.mem, g.maxmem)}%` : `${g.maxcpu} cores · ${fmtBytes(g.maxmem, 0)}`}</span>
              </Link>
            ))}
          </div>
        </Card>
        <Card title="Storage" actions={<Link href="/storage" className="text-xs text-brand-600">Manage →</Link>}>
          <div className="space-y-4">
            {stores.map((s) => (
              <div key={s.id}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{s.storage}</span><span className="text-xs text-slate-500">{fmtBytes(s.disk, 0)} / {fmtBytes(s.maxdisk, 0)}</span></div>
                <Progress value={pct(s.disk, s.maxdisk)} />
                <div className="mt-1 text-xs text-slate-400">{s.plugintype} · {s.content}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Recent tasks" className="mt-4" actions={<Link href="/tasks" className="text-xs text-brand-600">All →</Link>} pad={false}>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {(tasks || []).slice(0, 6).map((t) => (
            <div key={t.upid} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span className="w-40 text-xs text-slate-500">{fmtTime(t.starttime)}</span>
              <span className="font-medium">{t.type}</span>
              <span className="text-slate-500">{t.id}</span>
              <span className="flex-1" />
              <StatusBadge s={t.status === undefined ? 'running' : t.status === 'OK' ? 'ok' : 'failed'} />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
