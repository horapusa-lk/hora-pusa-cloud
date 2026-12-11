'use client';
import clsx from 'clsx';
import { Activity, Archive, Cpu, Database, HardDrive, LayoutDashboard, LogOut, Menu, Moon, Network, PlusCircle, Server, Settings2, Sun, Thermometer, Users, X, Plug, ShieldCheck, KeyRound, Fingerprint, Trash2, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { api, useApi, useInfo } from '@/lib/client';
import { PAGE_PERMS } from '@/lib/perms';
import { Btn, Field, Modal, Notice, useAction } from './ui';
import StatusBanner from './StatusBanner';
import InstallButton from './InstallButton';
import AlertsBell from './AlertsBell';
import CommandPalette from './CommandPalette';

const NAV = [
  { href: '/', color: 'text-indigo-500', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/guests', color: 'text-sky-500', label: 'VMs & Containers', icon: Server },
  { href: '/create', color: 'text-fuchsia-500', label: 'Create VM', icon: PlusCircle },
  { href: '/storage', color: 'text-amber-500', label: 'Storage & ISOs', icon: Database },
  { href: '/backups', color: 'text-emerald-500', label: 'Backups', icon: Archive },
  { href: '/network', color: 'text-cyan-500', label: 'Network', icon: Network },
  { href: '/node', color: 'text-violet-500', label: 'Host / Node', icon: Cpu },
  { href: '/tasks', color: 'text-pink-500', label: 'Tasks & Logs', icon: Activity },
  { href: '/access', color: 'text-teal-500', label: 'Users & Permissions', icon: Users },
  { href: '/settings', color: 'text-lime-500', label: 'Connections', icon: Plug },
  { href: '/admins', color: 'text-red-500', label: 'Admins & access', icon: ShieldCheck },
  { href: '/ilo', color: 'text-orange-500', label: 'iLO 3 (hardware)', icon: Thermometer },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const { data: info } = useInfo();
  const { data: me } = useApi<{ username: string; role: 'super' | 'admin'; perms: string[] }>('/api/me');
  const [pw, setPw] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const act = useAction();
  const { data: keys, mutate: mkeys } = useApi<{ id: string; name: string; createdAt: number; lastUsed?: number }[]>(pw ? '/api/passkey' : null);
  const [kname, setKname] = useState('');
  const addKey = () => act.run('key', async () => {
    const optionsJSON = await api('/api/passkey/register/options', { method: 'POST' });
    const response = await startRegistration({ optionsJSON });
    await api('/api/passkey/register/verify', { method: 'POST', body: { response, name: kname || 'This device' } });
    setKname(''); mkeys();
  }, 'Passkey saved – you can now sign in with it');
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  useEffect(() => setOpen(false), [path]);
  const toggle = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    try { localStorage.setItem('theme', d ? 'dark' : 'light'); } catch {}
  };
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = '/login'; };
  const active = (h: string) => (h === '/' ? path === '/' : path.startsWith(h));

  const nav = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
      {NAV.filter((n) => n.href !== '/ilo' || !info || !!info.iloHost).filter((n) => !me || me.role === 'super' || n.href === '/admins' ? n.href !== '/admins' || me?.role === 'super' : (PAGE_PERMS[n.href] || []).some((p) => me.perms.includes(p))).map((n) => (
        <Link key={n.href} href={n.href} className={clsx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition', active(n.href) ? 'bg-gradient-to-r from-brand-600 to-fuchsia-500 text-white shadow' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
          <n.icon className={clsx('h-4 w-4 shrink-0', !active(n.href) && (n as any).color)} />{n.label}
        </Link>
      ))}
    </nav>
  );
  const brand = (
    <div className="flex items-center gap-2 px-4 py-4">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white"><HardDrive className="h-4 w-4" /></div>
      <div className="leading-tight"><div className="text-sm font-semibold">Hora Pusa Cloud</div><div className="text-xs text-slate-500">{info ? info.node : '…'}</div></div>
    </div>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-0 lg:flex lg:h-screen">{brand}{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-white dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>{brand}{nav}</aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <StatusBanner />
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
          <button className="btn lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}</button>
          <div className="hidden text-sm text-slate-500 lg:block">{info && <>Proxmox <b className="font-medium text-slate-700 dark:text-slate-200">{info.pveHost}</b></>}</div>
          <div className="flex items-center gap-2">
            <button className="hidden items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 sm:flex dark:hover:bg-slate-800" onClick={() => setPw(true)} title="My account"><KeyRound className="h-3.5 w-3.5" />{me?.username || info?.user}{me?.role === 'super' && <span className="rounded bg-red-100 px-1.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">SUPER</span>}</button>
            <button className="btn" onClick={() => window.dispatchEvent(new Event('hpc-search'))} aria-label="Search" title="Search VMs and pages (Ctrl+K)"><Search className="h-4 w-4" /></button>
            <AlertsBell />
            <InstallButton />
            <button className="btn" onClick={toggle} aria-label="Toggle theme" title="Toggle dark / light">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
            <button className="btn" onClick={logout} title="Sign out"><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></button>
          </div>
        </header>
        <CommandPalette me={me} />
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
        <Modal open={pw} onClose={() => setPw(false)} title="My account">
          <div className="space-y-3">
            <Field label="Current password"><input type="password" className="input" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
            <Field label="New password (min 10 characters)"><input type="password" className="input" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
            <Notice error={act.error} msg={act.msg} />
            <Btn variant="primary" busy={act.busy === 'pw'} onClick={() => act.run('pw', () => api('/api/me', { method: 'POST', body: f }), 'Password changed')}>Change password</Btn>
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Fingerprint className="h-4 w-4" />Passkeys</h4>
              <p className="mb-2 text-xs text-slate-500">Sign in with your fingerprint, face or device PIN – no password needed. Add one per device.</p>
              <div className="space-y-1.5">
                {(keys || []).map((k) => (
                  <div key={k.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800">
                    <div><div className="font-medium">{k.name}</div><div className="text-xs text-slate-500">added {new Date(k.createdAt).toLocaleDateString()}{k.lastUsed ? ` · used ${new Date(k.lastUsed).toLocaleDateString()}` : ''}</div></div>
                    <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-500 dark:hover:bg-slate-800" onClick={async () => { if (confirm(`Remove passkey "${k.name}"?`)) { await api(`/api/passkey?id=${encodeURIComponent(k.id)}`, { method: 'DELETE' }); mkeys(); } }}><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2"><input className="input" placeholder="Name, e.g. iPhone or Laptop" value={kname} onChange={(e) => setKname(e.target.value)} /><Btn busy={act.busy === 'key'} onClick={addKey}>Add passkey</Btn></div>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
}
