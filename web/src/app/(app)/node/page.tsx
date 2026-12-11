'use client';
import { Power, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Card, confirmAction, ErrorBox, Notice, PageHeader, Spinner, StatusBadge, Table, useAction } from '@/components/ui';
import { fmtBytes, pve, useInfo, usePve } from '@/lib/client';

const TABS = ['Summary', 'Disks', 'Services', 'Updates', 'Power'];

export default function NodePage() {
  const { data: info } = useInfo();
  const node = info?.node;
  const [tab, setTab] = useState('Summary');
  const { data: st, error } = usePve<any>(node ? `/nodes/${node}/status` : null, 10000);
  const { data: disks } = usePve<any[]>(node && tab === 'Disks' ? `/nodes/${node}/disks/list` : null);
  const { data: svcs, mutate: msv } = usePve<any[]>(node && tab === 'Services' ? `/nodes/${node}/services` : null, 8000);
  const { data: apt, mutate: mapt } = usePve<any[]>(node && tab === 'Updates' ? `/nodes/${node}/apt/update` : null);
  const { run, busy, error: aerr, msg } = useAction();
  return (
    <>
      <PageHeader title={`Host – ${node || ''}`} sub="Hardware, disks, services, updates and power." />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>{t}</button>)}
      </div>
      <div className="mb-3 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>
      {tab === 'Summary' && (!st ? <Spinner /> : (
        <Card>
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {[['CPU', `${st.cpuinfo.model}`], ['Sockets / cores / threads', `${st.cpuinfo.sockets} / ${st.cpuinfo.cores} / ${st.cpuinfo.cpus}`], ['Memory', `${fmtBytes(st.memory.total)} (free ${fmtBytes(st.memory.free)})`], ['Swap', `${fmtBytes(st.swap?.used)} / ${fmtBytes(st.swap?.total)}`], ['Root FS', `${fmtBytes(st.rootfs.used)} / ${fmtBytes(st.rootfs.total)}`], ['PVE version', st.pveversion], ['Kernel', st.kversion], ['Boot mode', st['boot-info']?.mode || '–'], ['Load average', st.loadavg?.join(' / ')], ['IO wait', `${(st.wait * 100).toFixed(1)}%`]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-1.5 dark:border-slate-800"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </Card>
      ))}
      {tab === 'Disks' && (
        <Card pad={false}>{!disks ? <Spinner /> : (
          <Table head={['Device', 'Model', 'Type', 'Size', 'Used by', 'Health', 'Wearout']}>
            {disks.map((d) => <tr key={d.devpath}><td className="td font-mono text-xs">{d.devpath}</td><td className="td">{d.model}<div className="text-xs text-slate-400">{d.serial}</div></td><td className="td">{d.type}</td><td className="td">{fmtBytes(d.size, 0)}</td><td className="td">{d.used}</td><td className="td"><StatusBadge s={d.health === 'PASSED' ? 'ok' : d.health === 'UNKNOWN' ? 'unknown' : 'failed'} /> <span className="text-xs text-slate-400">{d.health}</span></td><td className="td">{d.wearout === 'N/A' ? '–' : d.wearout}</td></tr>)}
          </Table>
        )}</Card>
      )}
      {tab === 'Services' && (
        <Card pad={false} actions={<Btn size="sm" onClick={() => msv()}><RefreshCw className="h-3.5 w-3.5" /></Btn>}>{!svcs ? <Spinner /> : (
          <Table head={['Service', 'Description', 'State', '']}>
            {svcs.map((s) => <tr key={s.service}><td className="td font-medium">{s.service}</td><td className="td text-slate-500">{s.desc}</td><td className="td"><StatusBadge s={s.state === 'running' ? 'running' : s.state} /></td>
              <td className="td"><Btn size="sm" busy={busy === s.service} onClick={() => run(s.service, async () => { if (!confirmAction(`Restart ${s.service}?`)) return; await pve('POST', `/nodes/${node}/services/${s.service}/restart`); setTimeout(() => msv(), 2500); }, `${s.service} restarting`)}>Restart</Btn></td></tr>)}
          </Table>
        )}</Card>
      )}
      {tab === 'Updates' && (
        <Card title="Available package updates" pad={false} actions={<Btn size="sm" busy={busy === 'apt'} onClick={() => run('apt', async () => { await pve('POST', `/nodes/${node}/apt/update`); setTimeout(() => mapt(), 8000); }, 'apt update started – list refreshes shortly')}>Check for updates</Btn>}>{!apt ? <Spinner /> : (
          <Table head={['Package', 'Installed', 'Available', 'Description']} empty={apt.length ? undefined : 'Up to date.'}>
            {apt.map((p) => <tr key={p.Package}><td className="td font-medium">{p.Package}</td><td className="td text-slate-500">{p.OldVersion}</td><td className="td">{p.Version}</td><td className="td text-slate-500">{p.Title}</td></tr>)}
          </Table>
        )}
        <p className="p-4 text-xs text-slate-500">Install updates from the Proxmox web UI or with <code>apt full-upgrade</code> over SSH – kept manual on purpose.</p></Card>
      )}
      {tab === 'Power' && (
        <Card title="Host power (OS level)">
          <p className="mb-3 text-sm text-slate-500">This reboots or shuts down the Proxmox OS itself – all guests stop. Use the iLO page to power the server on again.</p>
          <div className="flex gap-2">
            <Btn busy={busy === 'reboot'} onClick={() => run('reboot', async () => { if (!confirmAction('REBOOT the Proxmox host? All VMs will be shut down.')) return; await pve('POST', `/nodes/${node}/status`, { command: 'reboot' }); }, 'Reboot command sent')}><RefreshCw className="h-4 w-4" />Reboot host</Btn>
            <Btn variant="danger" busy={busy === 'shutdown'} onClick={() => run('shutdown', async () => { if (!confirmAction('SHUT DOWN the Proxmox host? You will need iLO to start it again.')) return; await pve('POST', `/nodes/${node}/status`, { command: 'shutdown' }); }, 'Shutdown command sent')}><Power className="h-4 w-4" />Shut down host</Btn>
          </div>
        </Card>
      )}
    </>
  );
}
