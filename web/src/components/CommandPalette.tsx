'use client';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_PERMS } from '@/lib/perms';
import { useApi, usePve } from '@/lib/client';

const PAGES = [
  ['/', 'Dashboard'], ['/guests', 'VMs & Containers'], ['/create', 'Create VM'], ['/storage', 'Storage & ISOs'], ['/backups', 'Backups'], ['/network', 'Network'],
  ['/node', 'Host / Node'], ['/tasks', 'Tasks & Logs'], ['/access', 'Users & Permissions'], ['/settings', 'Connections'], ['/ilo', 'iLO 3 (hardware)'],
];

/** Ctrl+K (or ⌘K): jump to any page or VM by typing a few letters. */
export default function CommandPalette({ me }: { me?: { role: string; perms: string[] } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const { data: guests } = usePve<any[]>(open ? '/cluster/resources?type=vm' : null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); setQ(''); setSel(0); }
      if (e.key === 'Escape') setOpen(false);
    };
    const ev = () => { setOpen(true); setQ(''); setSel(0); };
    window.addEventListener('keydown', key);
    window.addEventListener('hpc-search', ev);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('hpc-search', ev); };
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 30); }, [open]);
  const items = useMemo(() => {
    const allowed = (h: string) => !me || me.role === 'super' || (PAGE_PERMS[h] || []).some((p) => me.perms.includes(p));
    const pages = PAGES.filter(([h]) => allowed(h)).map(([h, l]) => ({ href: h, label: l, hint: 'page' }));
    const vms = (guests || []).filter((g) => (g.type === 'qemu' || g.type === 'lxc') && !g.locked).map((g) => ({ href: `/guests/${g.type}/${g.vmid}`, label: `${g.name}`, hint: `${g.type === 'qemu' ? 'VM' : 'CT'} ${g.vmid} · ${g.status}` }));
    const t = q.trim().toLowerCase();
    return [...vms, ...pages].filter((x) => !t || `${x.label} ${x.hint}`.toLowerCase().includes(t)).slice(0, 12);
  }, [q, guests, me]);
  if (!open) return null;
  const go = (href: string) => { setOpen(false); router.push(href); };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 dark:border-slate-800"><Search className="h-4 w-4 text-slate-400" />
          <input ref={input} className="w-full bg-transparent py-3 text-sm outline-none" placeholder="Search VMs and pages…" value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === 'Enter' && items[sel]) go(items[sel].href);
            }} />
        </div>
        <ul className="max-h-80 overflow-y-auto p-1">
          {items.length === 0 && <li className="px-3 py-4 text-sm text-slate-500">No match.</li>}
          {items.map((x, i) => (
            <li key={x.href}><button className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${i === sel ? 'bg-brand-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`} onMouseEnter={() => setSel(i)} onClick={() => go(x.href)}>
              <span className="font-medium">{x.label}</span><span className={`text-xs ${i === sel ? 'text-white/80' : 'text-slate-400'}`}>{x.hint}</span></button></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
