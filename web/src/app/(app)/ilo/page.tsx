'use client';
import { ExternalLink, Fan, Lightbulb, Play, Power, PowerOff, RefreshCw, RotateCcw, Thermometer, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Btn, Card, confirmAction, ErrorBox, Field, Notice, PageHeader, Progress, Spinner, Stat, StatusBadge, Table, useAction } from '@/components/ui';
import { api, useApi, useInfo } from '@/lib/client';

const TABS = ['Overview', 'Power', 'Health', 'Event log', 'Remote console & media', 'Network & users'];
const arr = <T,>(x: T | T[] | undefined): T[] => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const num = (s: any) => parseFloat(String(s));
type R = { ok: boolean; errors: string[]; data: any; cachedAt?: number; stale?: boolean };

function useIlo(names: string, refresh = 0, enabled = true) {
  return useApi<Record<string, R>>(enabled ? `/api/ilo?q=${names}` : null, refresh, { keepPreviousData: true });
}

function Err({ r }: { r?: R }) {
  if (!r || r.ok) return null;
  return <ErrorBox error={r.errors.join(' · ')} />;
}

function Generic({ rows }: { rows: any[] }) {
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return <Table head={cols.map((c) => c.replace(/_/g, ' '))} empty={rows.length ? undefined : 'Nothing reported.'}>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className="td">{typeof r[c] === 'object' ? JSON.stringify(r[c]) : String(r[c] ?? '')}</td>)}</tr>)}</Table>;
}

export default function Ilo() {
  const { data: info } = useInfo();
  const [tab, setTab] = useState('Overview');
  const { data: ov, error, mutate: mov } = useIlo('power,product,fw,uid,powerReadings', 15000, tab === 'Overview' || tab === 'Power');
  const { data: hd } = useIlo('hostdata', 0, tab === 'Overview');
  const { data: hl, mutate: mhl, isValidating: hv } = useIlo('health', 20000, tab === 'Health');
  const { data: ev, mutate: mev } = useIlo('events', 0, tab === 'Event log');
  const { data: net } = useIlo('network,users,licenses', 0, tab === 'Network & users');
  const { data: vm } = useIlo('vm,oneTimeBoot', 0, tab === 'Remote console & media');
  // warm the slow queries (health 7s, event log 16s) in the background so the tabs open instantly
  useEffect(() => { api('/api/ilo?q=hostdata,health,events,network,licenses,users&prefetch=1').catch(() => {}); }, []);
  const { run, busy, error: aerr, msg } = useAction();
  const power = ov?.power?.data?.GET_HOST_POWER?.HOST_POWER;
  const act = (action: string, label: string, params?: any, confirmText?: string) =>
    run(action, async () => {
      if (confirmText && !confirmAction(confirmText)) return;
      const r = await api('/api/ilo', { method: 'POST', body: { action, params } });
      if (!r.ok) throw new Error(r.errors.join(' · '));
      setTimeout(() => mov(), 3000);
    }, `${label} – command accepted by iLO`);
  const [vmUrl, setVmUrl] = useState('');
  const [boot, setBoot] = useState('CDROM');

  const prod = ov?.product?.data?.GET_PRODUCT_NAME?.PRODUCT_NAME;
  const fw = ov?.fw?.data?.GET_FW_VERSION;
  const smbios = arr<any>(hd?.hostdata?.data?.GET_HOST_DATA?.SMBIOS_RECORD).find((r) => r.TYPE === '1');
  const serial = arr<any>(smbios?.FIELD).find((f) => f.NAME === 'Serial Number')?.VALUE;
  const h = hl?.health?.data?.GET_EMBEDDED_HEALTH_DATA;

  return (
    <>
      <PageHeader title="HP iLO 3 – server hardware" sub={`${prod || 'ProLiant'} · iLO at ${info?.iloHost || ''} · firmware ${fw?.FIRMWARE_VERSION || '…'} · uses the legacy RIBCL XML interface (iLO 3 has no Redfish)`} actions={info?.iloHost ? <a className="btn" href={`https://${info.iloHost}`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />iLO web UI</a> : null} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'}`}>{t}</button>)}
      </div>
      <div className="mb-3 space-y-2"><ErrorBox error={error} /><Notice error={aerr} msg={msg} /></div>

      {(tab === 'Overview' || tab === 'Power') && !ov && <Spinner />}
      {tab === 'Overview' && ov && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card><Stat label="Server power" value={<span className={power === 'ON' ? 'text-emerald-500' : 'text-slate-400'}>{power || '…'}</span>} /></Card>
            <Card><Stat label="Present power draw" value={ov.powerReadings?.data?.GET_POWER_READINGS?.PRESENT_POWER_READING || '–'} /></Card>
            <Card><Stat label="UID light" value={ov.uid?.data?.GET_UID_STATUS?.UID || '–'} /></Card>
            <Card><Stat label="iLO" value={fw?.MANAGEMENT_PROCESSOR || '–'} sub={fw?.LICENSE_TYPE} /></Card>
          </div>
          <Card title="Server & iLO">
            <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              {[['Product', prod], ['Serial number', serial], ['iLO firmware', fw ? `${fw.MANAGEMENT_PROCESSOR} ${fw.FIRMWARE_VERSION} (${fw.FIRMWARE_DATE})` : ''], ['iLO license', fw?.LICENSE_TYPE]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between gap-4 border-b border-slate-100 py-1.5 dark:border-slate-800"><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v || '–'}</dd></div>
              ))}
            </dl>
          </Card>
        </div>
      )}

      {tab === 'Power' && ov && (
        <div className="space-y-4">
          <Card title="Server power control" actions={<Badge tone={power === 'ON' ? 'green' : 'gray'}>power {power}</Badge>}>
            <div className="flex flex-wrap gap-2">
              <Btn variant="primary" disabled={power === 'ON'} busy={busy === 'powerOn'} onClick={() => act('powerOn', 'Power on')}><Play className="h-4 w-4" />Power on</Btn>
              <Btn busy={busy === 'press'} onClick={() => act('press', 'Momentary press (graceful shutdown if OS listens)', undefined, 'Press the power button? An OS with ACPI will shut down gracefully (Proxmox will stop all VMs).')}><Power className="h-4 w-4" />Graceful off (button press)</Btn>
              <Btn variant="danger" busy={busy === 'powerOff'} onClick={() => act('powerOff', 'Hard power off', undefined, 'HARD power off the server (hold power button)? Running VMs are cut off like a power failure.')}><PowerOff className="h-4 w-4" />Force off (hold button)</Btn>
              <Btn variant="danger" busy={busy === 'reset'} onClick={() => act('reset', 'Reset', undefined, 'HARD reset the server now? Running VMs are cut off.')}><RotateCcw className="h-4 w-4" />Reset</Btn>
              <Btn busy={busy === 'coldBoot'} onClick={() => act('coldBoot', 'Cold boot', undefined, 'Cold boot (power cycle) the server? Running VMs are cut off.')}>Cold boot</Btn>
            </div>
            <p className="mt-3 text-xs text-slate-500">These talk to the iLO directly – they work even when Proxmox is down. Use Host → Power for a clean OS shutdown or reboot.</p>
          </Card>
          <Card title="UID (locator) light">
            <div className="flex gap-2"><Btn busy={busy === 'uidOn'} onClick={() => act('uidOn', 'UID on')}><Lightbulb className="h-4 w-4" />Turn on</Btn><Btn busy={busy === 'uidOff'} onClick={() => act('uidOff', 'UID off')}>Turn off</Btn></div>
          </Card>
        </div>
      )}

      {tab === 'Health' && (
        <div className="space-y-4">
          <div className="flex justify-end"><Btn onClick={() => mhl()} busy={hv}><RefreshCw className="h-4 w-4" />Refresh</Btn></div>
          {!hl ? <Spinner /> : !h ? <Err r={hl.health} /> : (
            <>
              <Card title="Health at a glance">
                <div className="flex flex-wrap gap-2">{arr<any>(h.HEALTH_AT_A_GLANCE && Object.entries(h.HEALTH_AT_A_GLANCE).flatMap(([k, v]) => arr<any>(v).map((x) => [k, x]))).map(([k, v]: any, i) => {
                  const [kk, vv] = Object.entries(v)[0] as [string, string];
                  return <span key={i} className="flex items-center gap-1.5 text-sm"><span className="text-slate-500">{k.replace(/_/g, ' ')} {kk !== 'STATUS' ? kk.toLowerCase() : ''}</span><StatusBadge s={vv} /></span>;
                })}</div>
              </Card>
              <Card title={<span className="flex items-center gap-2"><Thermometer className="h-4 w-4" />Temperatures</span>} pad={false}>
                <Table head={['Sensor', 'Location', 'Status', 'Reading', '']}>
                  {arr<any>(h.TEMPERATURE?.TEMP).filter((t) => t.CURRENTREADING !== 'N/A').map((t) => {
                    const cur = num(t.CURRENTREADING), crit = num(t.CRITICAL);
                    return <tr key={t.LABEL}><td className="td font-medium">{t.LABEL}</td><td className="td">{t.LOCATION}</td><td className="td"><StatusBadge s={t.STATUS} /></td><td className="td w-28">{t.CURRENTREADING} <span className="text-xs text-slate-400">/ {t.CAUTION}</span></td><td className="td w-40"><Progress value={(cur / crit) * 100} /></td></tr>;
                  })}
                </Table>
              </Card>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title={<span className="flex items-center gap-2"><Fan className="h-4 w-4" />Fans</span>} pad={false}>
                  <Table head={['Fan', 'Zone', 'Status', 'Speed']}>{arr<any>(h.FANS?.FAN).map((f) => <tr key={f.LABEL}><td className="td font-medium">{f.LABEL}</td><td className="td">{f.ZONE}</td><td className="td"><StatusBadge s={f.STATUS} /></td><td className="td w-40"><div className="flex items-center gap-2"><Progress value={num(f.SPEED)} tone="bg-sky-500" /><span className="text-xs">{f.SPEED}</span></div></td></tr>)}</Table>
                </Card>
                <Card title={<span className="flex items-center gap-2"><Zap className="h-4 w-4" />Power supplies</span>} pad={false}>
                  <Table head={['Supply', 'Status']}>{arr<any>(h.POWER_SUPPLIES?.SUPPLY).map((s) => <tr key={s.LABEL}><td className="td font-medium">{s.LABEL}</td><td className="td"><StatusBadge s={s.STATUS === 'Not Installed' ? 'unknown' : s.STATUS} /> <span className="text-xs text-slate-400">{s.STATUS}</span></td></tr>)}</Table>
                  <p className="px-4 pb-3 text-sm text-slate-500">Present power: <b>{h.POWER_SUPPLIES?.POWER_SUPPLY_SUMMARY?.PRESENT_POWER_READING}</b></p>
                </Card>
              </div>
              <Card title="Processors" pad={false}><Generic rows={arr<any>(h.PROCESSORS?.PROCESSOR)} /></Card>
              <Card title="Memory (installed DIMMs)" pad={false}><Generic rows={arr<any>(h.MEMORY?.MEMORY_COMPONENTS?.MEMORY_COMPONENT).filter((m) => m.MEMORY_SIZE !== 'Not Installed')} /></Card>
              <Card title="Drives (backplane)" pad={false}>
                <Generic rows={arr<any>(h.DRIVES?.BACKPLANE).flatMap((b) => arr<any>(b.DRIVE_BAY).map((bay: string, i: number) => ({ bay, product: arr<string>(b.PRODUCT_ID)[i], status: arr<string>(b.STATUS)[i] })))} />
              </Card>
              <Card title="Network adapters" pad={false}><Generic rows={arr<any>(h.NIC_INFOMATION?.NIC)} /></Card>
              <Card title="Firmware versions" pad={false}><Generic rows={Object.values(h.FIRMWARE_INFORMATION || {}) as any[]} /></Card>
            </>
          )}
        </div>
      )}

      {tab === 'Event log' && (
        <Card title="iLO event log" pad={false} actions={<>
          <Btn size="sm" onClick={() => mev()}><RefreshCw className="h-3.5 w-3.5" /></Btn>
          <Btn size="sm" variant="danger" onClick={() => act('clearEvents', 'Event log cleared', undefined, 'Clear the iLO event log?').then(() => mev())}>Clear</Btn></>}>
          {!ev ? <Spinner /> : <><div className="p-4 pb-0"><Err r={ev.events} /></div>
            <Table head={['Severity', 'Last update', 'Class', 'Count', 'Description']}>
              {arr<any>(ev.events?.data?.EVENT_LOG?.EVENT).slice().reverse().map((e, i) => <tr key={i}><td className="td"><StatusBadge s={e.SEVERITY === 'Informational' ? 'ok' : e.SEVERITY} /></td><td className="td whitespace-nowrap">{e.LAST_UPDATE}</td><td className="td">{e.CLASS}</td><td className="td">{e.COUNT}</td><td className="td">{e.DESCRIPTION}</td></tr>)}
            </Table></>}
        </Card>
      )}

      {tab === 'Remote console & media' && (
        <div className="space-y-4">
          <Card title="Remote console">
            <p className="mb-3 text-sm text-slate-500">The iLO 3 integrated remote console is a Java / .NET applet served by the iLO itself (requires the iLO Advanced license on this model). Open it from the iLO web UI; for VM consoles use the noVNC console on each VM page.</p>
            <div className="flex flex-wrap gap-2">
              {info?.iloHost && <a className="btn btn-primary" target="_blank" rel="noreferrer" href={`https://${info.iloHost}`}><ExternalLink className="h-4 w-4" />Open iLO web UI</a>}
              {info?.pveHost && <a className="btn" target="_blank" rel="noreferrer" href={`https://${info.pveHost}:8006`}><ExternalLink className="h-4 w-4" />Proxmox web UI</a>}
            </div>
          </Card>
          <Card title="Virtual media (CD/DVD from URL)">
            {vm?.vm && !vm.vm.ok ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">iLO says: {vm.vm.errors.join(' ')} — virtual media is only available with an iLO 3 Advanced licence; this iLO has “iLO 3 Standard”, so insert/eject below will be rejected by the firmware.</div> : vm?.vm ? <pre className="mb-3 overflow-auto rounded bg-slate-100 p-3 text-xs dark:bg-slate-800">{JSON.stringify(vm.vm.data, null, 2)}</pre> : <Spinner />}
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <Field label="Image URL (http://…/image.iso)" className="md:col-span-3"><input className="input" value={vmUrl} onChange={(e) => setVmUrl(e.target.value)} /></Field>
              <Field label="One-time boot"><select className="input" value={boot} onChange={(e) => setBoot(e.target.value)}><option value="CDROM">Boot from it once</option><option value="">Just insert</option></select></Field>
            </div>
            <div className="mt-3 flex gap-2"><Btn busy={busy === 'vmInsert'} disabled={!vmUrl} onClick={() => act('vmInsert', 'Image inserted', { url: vmUrl, boot: !!boot })}>Insert</Btn><Btn busy={busy === 'vmEject'} onClick={() => act('vmEject', 'Ejected')}>Eject</Btn></div>
          </Card>
        </div>
      )}

      {tab === 'Network & users' && (!net ? <Spinner /> : (
        <div className="space-y-4">
          <Card title="iLO network settings"><Err r={net.network} />
            <dl className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
              {Object.entries(net.network?.data?.GET_NETWORK_SETTINGS || {}).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-1 dark:border-slate-800"><dt className="text-slate-500">{k.replace(/_/g, ' ').toLowerCase()}</dt><dd className="font-mono text-xs">{v as string}</dd></div>)}
            </dl>
          </Card>
          <Card title="iLO users"><Err r={net.users} /><pre className="overflow-auto text-xs">{JSON.stringify(net.users?.data, null, 2)}</pre></Card>
          <Card title="Licence"><pre className="overflow-auto text-xs">{JSON.stringify(net.licenses?.data, null, 2)}</pre></Card>
        </div>
      ))}
    </>
  );
}
