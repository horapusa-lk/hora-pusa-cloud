'use client';
import clsx from 'clsx';
import { Loader2, X } from 'lucide-react';
import { ReactNode, useEffect, useRef, useState } from 'react';

export const cx = clsx;

export function Card({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={clsx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><span className="h-4 w-1 rounded-full bg-gradient-to-b from-brand-500 to-fuchsia-500" />{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

const tones: Record<string, string> = {
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  blue: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  gray: 'bg-slate-100 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300',
};
export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
);

export const statusTone = (s?: string) => {
  const v = (s || '').toLowerCase();
  if (['running', 'online', 'ok', 'good', 'available', 'active', 'on', 'enabled', 'present', 'normal'].includes(v)) return 'green';
  if (['stopped', 'offline', 'off', 'failed', 'critical', 'error', 'disabled'].includes(v)) return v === 'stopped' || v === 'off' ? 'gray' : 'red';
  if (['paused', 'suspended', 'degraded', 'caution', 'warning', 'unknown'].includes(v)) return 'amber';
  return 'gray';
};
export const StatusBadge = ({ s }: { s?: string }) => <Badge tone={statusTone(s) as any}>{s || 'unknown'}</Badge>;

export function Progress({ value, tone }: { value: number; tone?: 'auto' | string }) {
  const v = Math.max(0, Math.min(100, value));
  const c = tone && tone !== 'auto' ? tone : v > 90 ? 'bg-red-500' : v > 75 ? 'bg-amber-500' : 'bg-brand-500';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
      <div className={clsx('h-full rounded-full transition-all', c)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Btn({ busy, children, variant, size, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: 'primary' | 'danger'; size?: 'sm' }) {
  return (
    <button {...p} disabled={p.disabled || busy} className={clsx('btn', variant === 'primary' && 'btn-primary', variant === 'danger' && 'btn-danger', size === 'sm' && 'btn-sm', p.className)}>
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div className={clsx('card max-h-[90vh] w-full overflow-auto rounded-b-none sm:rounded-b-xl', wide ? 'sm:max-w-4xl' : 'sm:max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{sub}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string }) {
  const ref = useRef<HTMLTableElement>(null);
  // on phones each row becomes a card; copy the column titles onto the cells so they can be shown as labels
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    const labels = Array.from(t.querySelectorAll('thead th')).map((h) => h.textContent || '');
    t.querySelectorAll('tbody tr').forEach((tr) => Array.from(tr.children).forEach((td, i) => { (td as HTMLElement).dataset.label = labels[i] || ''; }));
  });
  return (
    <div className="md:overflow-x-auto">
      <table ref={ref} className="rtable w-full md:min-w-max">
        <thead className="border-b border-slate-200 dark:border-slate-800">
          <tr>{head.map((h, i) => <th key={i} className="th">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{children}</tbody>
      </table>
      {empty && <p className="p-4 text-center text-sm text-slate-500">{empty}</p>}
    </div>
  );
}

export const Spinner = () => <div className="flex items-center justify-center p-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>;
export const ErrorBox = ({ error }: { error: unknown }) =>
  error ? <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">{error instanceof Error ? error.message : String(error)}</div> : null;

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-lg font-semibold">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(key); setError(null); setMsg(null);
    try { const r = await fn(); if (okMsg) setMsg(okMsg); return r; } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };
  return { busy, error, msg, run, setError, setMsg };
}

export const Notice = ({ error, msg }: { error?: string | null; msg?: string | null }) =>
  error ? <ErrorBox error={error} /> : msg ? <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300">{msg}</div> : null;

export function confirmAction(text: string) { return typeof window !== 'undefined' && window.confirm(text); }

const tiles: Record<string, string> = {
  indigo: 'from-indigo-500 to-violet-600', emerald: 'from-emerald-500 to-teal-600', amber: 'from-amber-500 to-orange-600', sky: 'from-sky-500 to-blue-600', pink: 'from-pink-500 to-rose-600', slate: 'from-slate-600 to-slate-800', red: 'from-red-500 to-rose-700',
};
/** Colourful gradient KPI tile. */
export function Tile({ tone = 'indigo', label, value, sub, icon, children }: { tone?: keyof typeof tiles; label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className={clsx('relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white shadow-lg', tiles[tone])}>
      <div className="absolute -right-4 -top-4 h-24 w-24 rounded-full bg-white/10" />
      <div className="relative">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-white/80"><span>{label}</span>{icon}</div>
        <div className="mt-1 text-2xl font-bold">{value}</div>
        {sub && <div className="text-xs text-white/80">{sub}</div>}
        {children && <div className="mt-2">{children}</div>}
      </div>
    </div>
  );
}
export const WhiteBar = ({ value }: { value: number }) => (
  <div className="h-2 w-full overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
);
