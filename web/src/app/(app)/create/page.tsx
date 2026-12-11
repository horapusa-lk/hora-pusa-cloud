'use client';
import QuotaBar from '@/components/QuotaBar';
import { Box, Check, Copy, Cpu, Disc3, HardDrive, Rocket, Server, Settings2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { Job, JobRow } from '@/components/Downloads';
import Logo from '@/components/Logo';
import { Btn, Card, ErrorBox, Field, PageHeader, Spinner } from '@/components/ui';
import { api, fmtBytes, pve, useApi, useInfo, usePve } from '@/lib/client';
import { CATALOG, DISTROS, Distro, OS, WIN_TIMEZONES, WinOS, winProblems } from '@/lib/catalog';

type Fam = 'windows' | 'linux' | 'lxc' | 'other';
const FAMS: { id: Fam; label: string; icon: string; color: string; sub: string }[] = [
  { id: 'windows', label: 'Windows', icon: 'windows', color: '#0078D4', sub: 'Unattended install + RDP' },
  { id: 'linux', label: 'Linux', icon: 'linux', color: '#F59E0B', sub: 'Cloud-init, ready in minutes' },
  { id: 'lxc', label: 'Containers', icon: 'docker', color: '#2496ED', sub: 'Lightweight LXC' },
  { id: 'other', label: 'Other / ISO', icon: 'arch', color: '#8B5CF6', sub: 'Manual install' },
];
const PRESETS = [
  { id: 'S', label: 'Small', cores: 1, memory: 1024, diskGb: 10 },
  { id: 'M', label: 'Medium', cores: 2, memory: 4096, diskGb: 30 },
  { id: 'L', label: 'Large', cores: 4, memory: 8192, diskGb: 80 },
  { id: 'XL', label: 'X-Large', cores: 8, memory: 16384, diskGb: 160 },
];

export default function Wizard() {
  const { data: info } = useInfo();
  const node = info?.node;
  const { data: stores } = usePve<any[]>(node ? `/nodes/${node}/storage` : null);
  const { data: nets } = usePve<any[]>(node ? `/nodes/${node}/network` : null);
  const { data: nextid } = usePve<number>('/cluster/nextid');
  const { data: tpls } = useApi<any[]>('/api/templates');

  const [fam, setFam] = useState<Fam>('linux');
  const [advanced, setAdvanced] = useState(false);
  const [distroId, setDistroId] = useState('ubuntu');
  const [osId, setOsId] = useState('ubuntu-2404');
  const [preset, setPreset] = useState('M');
  const [f, setF] = useState<any>({ name: '', cores: 2, memory: 4096, diskGb: 30, extraDisks: [] as number[], bridge: 'vmbr0', rateMbit: 0, vlan: '', nic2: false, bridge2: '', rateMbit2: 0, vlan2: '', onboot: true, start: true, ip: 'dhcp', gw: '', dns: '', sshKeys: '', ciUser: '', password: '', guestAgentSnippet: true, adminUser: 'rdpadmin', timezone: 'UTC', imageIndex: 1, productKey: '', isoVolid: '', isoSource: 'download', url: '', file: '', uefi: false, vmid: '', swap: 512, unprivileged: true });
  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));

  // distros per family (containers are discovered from pveam)
  const lxcDistros: Distro[] = useMemo(() => {
    const by: Record<string, any[]> = {};
    (tpls || []).filter((t) => t.section === 'system').forEach((t) => (by[t.os] ||= []).push(t));
    return Object.entries(by).map(([os, list]) => ({
      id: 'lxc-' + os, name: os[0].toUpperCase() + os.slice(1), family: 'other' as const, icon: ['ubuntu', 'debian', 'fedora', 'alpine', 'centos', 'arch'].includes(os) ? os : os === 'rockylinux' ? 'rocky' : os === 'almalinux' ? 'alma' : os === 'opensuse' ? 'suse' : 'linux', color: '#2496ED', blurb: `${list.length} template${list.length > 1 ? 's' : ''}`,
      versions: list.sort((a, b) => b.template.localeCompare(a.template)).map((t) => ({ id: 'tpl:' + t.template, label: t.package.replace(/-(default|standard)$/, ''), family: 'other' as const, mode: 'iso' as const, ostype: 'l26', minDisk: 4, url: t.location, file: t.template })),
    }));
  }, [tpls]);
  const distros: Distro[] = fam === 'lxc' ? lxcDistros : DISTROS.filter((d) => d.family === fam);
  const distro = distros.find((d) => d.id === distroId) || distros[0];
  const os: OS | undefined = distro?.versions.find((v) => v.id === osId) || distro?.versions[0];

  const diskStores = (stores || []).filter((s) => (s.content || '').split(',').includes(fam === 'lxc' ? 'rootdir' : 'images') && s.active);
  const isoStores = (stores || []).filter((s) => (s.content || '').split(',').includes('iso') && s.path);
  const bridges = (nets || []).filter((n) => n.type === 'bridge' || n.type === 'OVSBridge');
  const bestStore = [...diskStores].sort((a, b) => b.avail - a.avail)[0]?.storage;
  useEffect(() => { if (diskStores.length && !diskStores.some((s) => s.storage === f.storage)) set('storage', bestStore); }, [fam, stores]); // eslint-disable-line
  useEffect(() => { if (bridges.length && !bridges.some((b) => b.iface === f.bridge)) set('bridge', bridges[0].iface); }, [nets]); // eslint-disable-line
  useEffect(() => { if (f.nic2 && bridges.length && !bridges.some((b) => b.iface === f.bridge2)) set('bridge2', (bridges.find((b) => b.iface !== f.bridge) || bridges[0]).iface); }, [nets, f.nic2]); // eslint-disable-line

  const { data: isos } = useSWR(node && isoStores.length ? ['isos', node, isoStores.map((s) => s.storage).join()] : null, async () => (await Promise.all(isoStores.map((s) => pve<any[]>('GET', `/nodes/${node}/storage/${s.storage}/content?content=iso`)))).flat().filter((i) => !i.volid.includes('/unattend-')));

  // apply defaults whenever the chosen OS version changes
  useEffect(() => {
    if (!os) return;
    const p = PRESETS.find((x) => x.id === preset)!;
    const w = os.family === 'windows';
    setF((q: any) => ({
      ...q, name: q.nameTouched ? q.name : (distro?.id || 'vm').replace(/^lxc-/, '') + '-' + (os.label.match(/[\d.]+/)?.[0]?.replace(/\./g, '') || 'vm'),
      cores: w ? Math.max(p.cores, 2) : p.cores, memory: w ? Math.max(p.memory, (os as any).minRam || 4096) : p.memory, diskGb: Math.max(p.diskGb, os.minDisk),
      imageIndex: (os as any).imageIndex || 1, productKey: (os as any).key ?? '', url: (os as any).url || '', file: (os as any).file || '', ciUser: (os as any).user || '', isoSource: (os as any).url ? 'download' : 'existing', isoVolid: '',
    }));
  }, [osId, distroId, fam]); // eslint-disable-line
  function applyPreset(id: string) {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id)!;
    setF((q: any) => ({ ...q, cores: fam === 'windows' ? Math.max(p.cores, 2) : p.cores, memory: fam === 'windows' ? Math.max(p.memory, 4096) : p.memory, diskGb: Math.max(p.diskGb, os?.minDisk || 1) }));
  }
  function chooseFam(x: Fam) {
    setFam(x);
    const list = x === 'lxc' ? lxcDistros : DISTROS.filter((d) => d.family === x);
    setDistroId(list[0]?.id || ''); setOsId(list[0]?.versions[0]?.id || '');
  }
  useEffect(() => { if (fam === 'lxc' && lxcDistros.length && !lxcDistros.some((d) => d.id === distroId)) { setDistroId(lxcDistros[0].id); setOsId(lxcDistros[0].versions[0].id); } }, [lxcDistros]); // eslint-disable-line

  const [log, setLog] = useState<string[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const { data: fastTpls, mutate: mtpl } = useApi<{ osId: string; vmid: number }[]>('/api/fast-templates');
  const hasTpl = !!fastTpls?.some((t) => t.osId === os?.id);
  const isWinFast = os?.mode === 'windows' && !!(os as any).fast && f.isoSource === 'download' && f.file === (os as any).file && (f.productKey || '') === ((os as any).key ?? '') && Number(f.imageIndex) === (os as any).imageIndex;
  const fastCapable = (os?.mode === 'cloud' && !!(os as any).latest && os.id !== 'custom-cloud') || isWinFast;
  const winIssues = os?.mode === 'windows' ? winProblems(os as WinOS, f) : [];
  const valid = !!os && winIssues.length === 0 && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(f.name) && f.cores >= 1 && f.memory >= 128 && f.diskGb >= 1 && (f.extraDisks || []).every((n: number) => Number.isInteger(n) && n >= 1 && n <= 65536) && !!f.storage && !!f.bridge && (!f.nic2 || !!f.bridge2) && (os.mode === 'cloud' ? !!f.url : fam === 'lxc' ? true : f.isoSource === 'existing' ? !!f.isoVolid : !!f.url && !!f.file);

  /** Creation runs as a background job on the server (it can take minutes); we only poll it. */
  async function create() {
    if (!os) return;
    setBusy(true); setError(null); setResult(null); setLog([]); setJob(null);
    try {
      const body: any = { ...f, osId: os.id, vmid: f.vmid || undefined, fast: f.fast !== false, storageAuto: !advanced };
      if (fam === 'lxc') {
        const tplStore = (stores || []).find((s) => (s.content || '').split(',').includes('vztmpl') && s.path)?.storage;
        if (!tplStore) throw new Error('No storage allows container templates');
        Object.assign(body, { kind: 'lxc', tplStorage: tplStore, tplFile: (os as any).file, tplUrl: (os as any).url });
      } else if (os.mode === 'cloud') { body.imageFile = f.url === (os as any).url ? (os as any).file : f.url.split('/').pop()!.replace(/\.img$/, '.qcow2'); body.importStorage = 'local'; }
      const { jobId } = await api('/api/wizard', { method: 'POST', body });
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const j = await api<any>(`/api/wizard?job=${jobId}`);
        setLog(j.steps); setJob(j.progress ? { id: j.id, url: '', file: j.progress.file, storage: '', kind: '', state: 'running', percent: j.progress.percent, done: j.progress.done, total: j.progress.total, speed: j.progress.speed, eta: j.progress.eta } : null);
        if (j.status === 'error') throw new Error(j.error);
        if (j.status === 'done') { setResult({ ...j.result, lxc: fam === 'lxc' }); mtpl(); break; }
      }
    } catch (e: any) { setError(e.message); } finally { setBusy(false); setJob(null); }
  }

  if (!stores || !nets) return <Spinner />;
  const famMeta = FAMS.find((x) => x.id === fam)!;
  const gradient = `linear-gradient(135deg, ${distro?.color || famMeta.color}22, transparent 60%)`;

  return (
    <>
      <PageHeader title="Create a machine" sub="Choose an OS, pick a size, click create. Everything downloads straight onto the Proxmox host." actions={
        <div className="flex rounded-xl border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
          <button onClick={() => setAdvanced(false)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${!advanced ? 'bg-gradient-to-r from-brand-600 to-fuchsia-500 text-white shadow' : 'text-slate-500'}`}><Sparkles className="h-4 w-4" />Simple</button>
          <button onClick={() => setAdvanced(true)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${advanced ? 'bg-gradient-to-r from-brand-600 to-fuchsia-500 text-white shadow' : 'text-slate-500'}`}><Settings2 className="h-4 w-4" />Advanced</button>
        </div>
      } />
      <QuotaBar />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {FAMS.map((x) => (
          <button key={x.id} onClick={() => chooseFam(x.id)} className={`group relative overflow-hidden rounded-2xl border p-3 text-left transition sm:p-4 ${fam === x.id ? 'border-transparent text-white shadow-lg' : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900'}`} style={fam === x.id ? { background: `linear-gradient(135deg, ${x.color}, ${x.color}99)` } : undefined}>
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
              {fam === x.id ? <Logo name={x.icon} size={44} plain color="#fff" /> : <Logo name={x.icon} size={44} />}
              <div><div className="text-base font-semibold sm:text-lg">{x.label}</div><div className={`hidden text-xs sm:block ${fam === x.id ? 'text-white/80' : 'text-slate-500'}`}>{x.sub}</div></div>
              {fam === x.id && <Check className="absolute right-3 top-3 h-5 w-5 sm:static sm:ml-auto" />}
            </div>
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="1 · Operating system" className="overflow-hidden">
            <div className="-m-4 mb-0 p-4" style={{ background: gradient }}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {distros.map((d) => (
                  <button key={d.id} onClick={() => { setDistroId(d.id); setOsId(d.versions[0].id); }} className={`flex items-center gap-3 rounded-xl border bg-white p-3 text-left transition dark:bg-slate-900 ${distro?.id === d.id ? 'border-2 shadow-md' : 'border-slate-200 hover:-translate-y-0.5 hover:shadow dark:border-slate-800'}`} style={distro?.id === d.id ? { borderColor: d.color } : undefined}>
                    <Logo name={d.icon} color={d.color} size={44} />
                    <div className="min-w-0"><div className="truncate font-semibold">{d.name}</div><div className="truncate text-xs text-slate-500">{d.blurb}</div></div>
                  </button>
                ))}
                {fam === 'lxc' && !tpls && <Spinner />}
              </div>
            </div>
            {distro && (
              <div className="mt-6">
                <div className="label">Version</div>
                <div className="flex flex-wrap gap-2">
                  {distro.versions.map((v) => (
                    <button key={v.id} onClick={() => setOsId(v.id)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${os?.id === v.id ? 'text-white shadow' : 'border-slate-300 bg-white hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800'}`} style={os?.id === v.id ? { background: distro.color, borderColor: distro.color } : undefined}>{v.label}</button>
                  ))}
                </div>
                {(os as any)?.note && <p className="mt-2 text-xs text-slate-500">{(os as any).note}</p>}
              </div>
            )}
          </Card>

          <Card title={`2 · Size ${advanced ? '& hardware' : ''}`}>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PRESETS.map((p) => (
                <button key={p.id} onClick={() => applyPreset(p.id)} className={`rounded-xl border p-3 text-left transition ${preset === p.id ? 'border-brand-500 bg-brand-50 shadow dark:bg-brand-500/10' : 'border-slate-200 hover:border-brand-400 dark:border-slate-700'}`}>
                  <div className="font-semibold">{p.label}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500"><span className="flex items-center gap-1"><Cpu className="h-3 w-3" />{p.cores}</span><span>{p.memory / 1024} GB</span><span className="flex items-center gap-1"><HardDrive className="h-3 w-3" />{p.diskGb} GB</span></div>
                </button>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, nameTouched: true })} /></Field>
              {advanced && <>
                <Field label="ID" hint={`auto: ${nextid}`}><input className="input" type="number" placeholder={String(nextid)} value={f.vmid} onChange={(e) => set('vmid', e.target.value)} /></Field>
                <Field label="CPU cores"><input className="input" type="number" min={1} max={24} value={f.cores} onChange={(e) => set('cores', +e.target.value)} /></Field>
                <Field label="RAM (MB)" hint={`${(f.memory / 1024).toFixed(1)} GiB`}><input className="input" type="number" min={128} step={256} value={f.memory} onChange={(e) => set('memory', +e.target.value)} /></Field>
                <Field label="Disk (GB)" hint={`min ${os?.minDisk}`}><input className="input" type="number" min={os?.minDisk || 1} value={f.diskGb} onChange={(e) => set('diskGb', +e.target.value)} /></Field>
                <Field label="Disk storage"><select className="input" value={f.storage || ''} onChange={(e) => set('storage', e.target.value)}>{diskStores.map((s) => <option key={s.storage} value={s.storage}>{s.storage} ({s.type}, {fmtBytes(s.avail, 0)} free)</option>)}</select></Field>
                <Field label="Network bridge"><select className="input" value={f.bridge} onChange={(e) => set('bridge', e.target.value)}>{bridges.map((b) => <option key={b.iface} value={b.iface}>{b.iface}{b.cidr ? ` (${b.cidr})` : ''}</option>)}</select></Field>
                <Field label="Network speed limit (Mbit/s)" hint="0 = unlimited"><input className="input" type="number" min={0} value={f.rateMbit} onChange={(e) => set('rateMbit', +e.target.value)} /></Field>
                <Field label="VLAN tag"><input className="input" type="number" value={f.vlan} onChange={(e) => set('vlan', e.target.value)} /></Field>
                <label className="flex items-center gap-2 pt-6 text-sm md:col-span-3"><input type="checkbox" checked={f.nic2} onChange={(e) => set('nic2', e.target.checked)} />Add a second network interface</label>
                {f.nic2 && <>
                  <Field label="2nd interface bridge"><select className="input" value={f.bridge2 || ''} onChange={(e) => set('bridge2', e.target.value)}>{bridges.map((b) => <option key={b.iface} value={b.iface}>{b.iface}{b.cidr ? ` (${b.cidr})` : ''}</option>)}</select></Field>
                  <Field label="2nd speed limit (Mbit/s)" hint="0 = unlimited"><input className="input" type="number" min={0} value={f.rateMbit2} onChange={(e) => set('rateMbit2', +e.target.value)} /></Field>
                  <Field label="2nd VLAN tag"><input className="input" type="number" value={f.vlan2} onChange={(e) => set('vlan2', e.target.value)} /></Field>
                </>}
                {fam === 'lxc' && <Field label="Swap (MB)"><input className="input" type="number" value={f.swap} onChange={(e) => set('swap', +e.target.value)} /></Field>}
              </>}
            </div>
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">Extra disks <span className="font-normal text-slate-500">(optional – more empty disks besides the system disk)</span></span>
                <button type="button" className="btn btn-sm" disabled={(f.extraDisks || []).length >= 8} onClick={() => set('extraDisks', [...(f.extraDisks || []), 10])}>+ Add disk</button></div>
              {(f.extraDisks || []).map((n: number, i: number) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <span className="w-16 text-xs text-slate-500">Disk {i + 2}</span>
                  <input className="input !w-28" type="number" min={1} max={65536} value={n} onChange={(e) => set('extraDisks', (f.extraDisks as number[]).map((x, j) => (j === i ? +e.target.value : x)))} />
                  <span className="text-xs text-slate-500">GB{f.storage ? ` on ${f.storage}` : ''}</span>
                  <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => set('extraDisks', (f.extraDisks as number[]).filter((_, j) => j !== i))}>Remove</button>
                </div>
              ))}
              {(f.extraDisks || []).length > 0 && <p className="mt-2 text-xs text-slate-500">{fam === 'lxc' ? 'Each extra disk is mounted in the container at /mnt/disk0, /mnt/disk1, …' : 'The extra disks appear empty inside the machine – initialise and format them there (Windows: Disk Management).'}</p>}
            </div>
            {winIssues.length > 0 && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{os?.label.split(' (')[0]} needs {winIssues.join(', ')}. Windows will not run properly on a smaller machine.</p>}
            {!advanced && <p className="mt-3 flex flex-wrap items-center gap-x-4 text-xs text-slate-500"><span>{f.cores} cores · {(f.memory / 1024).toFixed(1)} GB RAM · {f.diskGb} GB disk</span><span>on <b>{f.storage}</b> / <b>{f.bridge}</b></span><span>DHCP · unlimited speed</span></p>}
          </Card>

          {advanced && os && (
            <Card title="3 · Install options">
              {fam === 'lxc' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Root password" hint="Empty = generated"><input className="input" value={f.password} onChange={(e) => set('password', e.target.value)} /></Field>
                  <Field label="IP address"><input className="input" placeholder="dhcp or 192.168.1.61/24" value={f.ip} onChange={(e) => set('ip', e.target.value)} /></Field>
                  <Field label="SSH public key(s)" className="md:col-span-2"><textarea className="input font-mono text-xs" rows={2} value={f.sshKeys} onChange={(e) => set('sshKeys', e.target.value)} /></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.unprivileged} onChange={(e) => set('unprivileged', e.target.checked)} />Unprivileged container (safer)</label>
                </div>
              ) : os.mode === 'cloud' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Cloud image URL (downloaded with aria2c on the host)" className="md:col-span-2"><input className="input" value={f.url} onChange={(e) => set('url', e.target.value)} /></Field>
                  <Field label="Login user"><input className="input" value={f.ciUser} onChange={(e) => set('ciUser', e.target.value)} /></Field>
                  <Field label="Password" hint="Empty = generated"><input className="input" value={f.password} onChange={(e) => set('password', e.target.value)} /></Field>
                  <Field label="SSH public key(s)" className="md:col-span-2"><textarea className="input font-mono text-xs" rows={3} placeholder="ssh-ed25519 AAAA… me@laptop" value={f.sshKeys} onChange={(e) => set('sshKeys', e.target.value)} /></Field>
                  <Field label="IP address"><input className="input" placeholder="dhcp or 192.168.1.60/24" value={f.ip} onChange={(e) => set('ip', e.target.value)} /></Field>
                  <Field label="Gateway (static only)"><input className="input" value={f.gw} onChange={(e) => set('gw', e.target.value)} /></Field>
                  <Field label="DNS server"><input className="input" value={f.dns} onChange={(e) => set('dns', e.target.value)} /></Field>
                  <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={f.guestAgentSnippet} onChange={(e) => set('guestAgentSnippet', e.target.checked)} />Install qemu-guest-agent &amp; allow SSH password login</label>
                  {fastCapable && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.fast !== false} onChange={(e) => set('fast', e.target.checked)} />⚡ Fast mode (clone a ready-made template)</label>}
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.upgrade} onChange={(e) => set('upgrade', e.target.checked)} />Update all packages on first boot (slower)</label>
                </div>
              ) : (
                <div className="space-y-4">
                  {os.mode === 'windows' && (
                    <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-3 dark:border-slate-800">
                      <Field label="Admin user (RDP)"><input className="input" value={f.adminUser} onChange={(e) => set('adminUser', e.target.value)} /></Field>
                      <Field label="Password" hint="Empty = strong generated"><input className="input" value={f.password} onChange={(e) => set('password', e.target.value)} /></Field>
                      <Field label="Time zone"><select className="input" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}>{WIN_TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select></Field>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-6 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
                <label className="flex items-center gap-2"><input type="checkbox" checked={f.onboot} onChange={(e) => set('onboot', e.target.checked)} />Start at host boot</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={f.start} onChange={(e) => set('start', e.target.checked)} />Start after creation</label>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Card title="Summary" className="overflow-hidden" pad={false}>
            <div className="p-4" style={{ background: gradient }}>
              <div className="flex items-center gap-3">
                {distro && <Logo name={distro.icon} color={distro.color} size={52} />}
                <div><div className="text-lg font-semibold">{distro?.name} {os?.label}</div><div className="text-xs text-slate-500">{fam === 'lxc' ? 'LXC container' : os?.mode === 'cloud' ? 'Cloud-init VM' : os?.mode === 'windows' ? 'Unattended Windows VM' : 'Manual install'} · {advanced ? 'advanced' : 'simple'} mode</div></div>
              </div>
            </div>
            <dl className="space-y-1.5 p-4 text-sm">
              {[['Name', f.name], ['CPU / RAM', `${f.cores} cores / ${(f.memory / 1024).toFixed(1)} GB`], ['Disk', `${[f.diskGb, ...(f.extraDisks || [])].join(' + ')} GB on ${f.storage}`], ['Network', `${f.bridge}${f.rateMbit ? `, ${f.rateMbit} Mbit/s limit` : ''}${f.nic2 && f.bridge2 ? ` + ${f.bridge2}` : ''}`]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="truncate font-medium">{v}</dd></div>)}
            </dl>
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              {fastCapable && !result && (
                <p className="mb-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                  {f.fast === false ? (os?.mode === 'windows' ? 'Standard mode: full unattended install (about 20 minutes).' : 'Standard mode: imports the image and boots it (about 2–3 minutes).') : os?.mode === 'windows' ? (hasTpl ? '⚡ Fast template ready – this VM is a clone of a sealed Windows image, ready for RDP in a few minutes.' : '⚡ First time for this Windows version: installs and seals a reusable template (about 20–25 minutes, ~15 GB). Every later VM is then ready in a few minutes.') : hasTpl ? '⚡ Fast template ready – this VM is a clone, usable in about 30 seconds.' : '⚡ First time for this OS: builds a reusable template (about 4 minutes, ~1–3 GB). Every later VM is then ready in about 30 seconds.'}
                </p>
              )}
              {!result && <Btn variant="primary" className="w-full !py-3 !text-base" disabled={!valid} busy={busy} onClick={create}><Rocket className="h-5 w-5" />Create &amp; install</Btn>}
              {!valid && !result && <p className="mt-2 text-xs text-amber-600">Complete the name{advanced ? ' / ISO / URL' : ''} to continue.</p>}
            </div>
          </Card>
          <ErrorBox error={error} />
          {(log.length > 0 || job) && (
            <Card title="Progress"><ul className="space-y-1 text-sm">{log.map((l, i) => <li key={i} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />{l}</li>)}</ul>{job && <JobRow j={job} />}</Card>
          )}
          {result && (
            <Card title={`${result.lxc ? 'Container' : 'VM'} ${result.vmid} created${result.started ? ' and started' : ''}`}>
              {result.credentials && (
                <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
                  <p className="mb-2 text-sm font-semibold">Save these credentials – the password is shown only now:</p>
                  <div className="space-y-1 font-mono text-sm"><div>User: <b>{result.credentials.user}</b></div>
                    <div className="flex items-center gap-2">Password: <b className="select-all">{result.credentials.password}</b><button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(result.credentials.password)}><Copy className="h-3 w-3" /></button></div></div>
                </div>
              )}
              {result.publicAccess && (
                <div className="mb-4 rounded-lg border border-sky-300 bg-sky-50 p-4 text-sm dark:border-sky-500/40 dark:bg-sky-500/10">
                  <p className="mb-1 font-semibold">Public {result.publicAccess.kind === 'rdp' ? 'RDP' : 'SSH'} address</p>
                  <div className="flex flex-wrap items-center gap-2"><code className="select-all font-mono">{result.publicAccess.host}:{result.publicAccess.port}</code>
                    <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(`${result.publicAccess.host}:${result.publicAccess.port}`)}><Copy className="h-3 w-3" /></button></div>
                  <p className="mt-1 text-xs text-slate-500">Reachable from the internet once the VM has booted and its address is detected (a minute or two).</p>
                </div>
              )}
              <p className="mb-3 text-sm text-slate-500">{os?.mode === 'windows' ? 'Windows installs unattended (10–20 min). Its IP appears on the VM page once it is up; then connect with RDP.' : fam === 'lxc' ? 'The container is ready – open its page to find the IP.' : os?.mode === 'cloud' ? 'First boot applies cloud-init (1–2 min). The IP is detected automatically.' : 'Open the console to run the installer.'}</p>
              <Link href={`/guests/${result.lxc ? 'lxc' : 'qemu'}/${result.vmid}`} className="btn btn-primary">Open {result.lxc ? 'container' : 'VM'}</Link>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
