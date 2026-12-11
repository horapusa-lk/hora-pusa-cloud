'use client';
import { AlertTriangle, Bell, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, useApi } from '@/lib/client';

type Alert = { key: string; level: 'critical' | 'warning' | 'info'; title: string; detail: string; first: number; last: number; resolved?: number };
type Data = { active: Alert[]; dismissed: number; history: Alert[] };
const dot = { critical: 'bg-red-500', warning: 'bg-amber-500', info: 'bg-sky-500' };

/** Bell in the top bar: what is wrong with the server right now (backups, disks, memory, space, hardware). */
export default function AlertsBell() {
  const { data, mutate } = useApi<Data>('/api/alerts', 60000);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  if (!data) return null;
  const n = data.active.length;
  const worst = data.active.some((a) => a.level === 'critical') ? 'bg-red-500' : 'bg-amber-500';
  const act = async (body: Record<string, unknown>) => { setBusy(true); try { mutate(await api<Data>('/api/alerts', { method: 'POST', body }), false); } finally { setBusy(false); } };
  return (
    <div className="relative" ref={box}>
      <button className="btn relative" onClick={() => setOpen(!open)} aria-label="Alerts" title={n ? `${n} alert${n > 1 ? 's' : ''}` : 'No alerts'}>
        <Bell className="h-4 w-4" />
        {n > 0 && <span className={`absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${worst}`}>{n}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[22rem] max-w-[92vw] rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between px-2 py-1.5">
            <div className="text-sm font-semibold">Alerts</div>
            <div className="flex gap-1">
              <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Check now" disabled={busy} onClick={() => act({ action: 'check' })}><RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /></button>
              {n > 0 && <button className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => act({ action: 'dismiss' })}>Hide all</button>}
            </div>
          </div>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {n === 0 && <div className="flex items-center gap-2 px-3 py-4 text-sm text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />Everything looks fine.</div>}
            {data.active.map((a) => (
              <div key={a.key} className="flex gap-2 rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot[a.level]}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{a.title}</div>
                  <div className="text-xs text-slate-500">{a.detail}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">since {new Date(a.first).toLocaleString()}</div>
                </div>
                <button className="h-6 shrink-0 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700" title="Hide until it clears and comes back" onClick={() => act({ action: 'dismiss', key: a.key })}><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          {data.dismissed > 0 && <div className="flex items-center gap-1.5 px-3 pt-2 text-xs text-slate-400"><AlertTriangle className="h-3 w-3" />{data.dismissed} hidden alert{data.dismissed > 1 ? 's' : ''} still active</div>}
          {data.history.length > 0 && (
            <details className="mt-2 border-t border-slate-200 px-3 pt-2 text-xs text-slate-500 dark:border-slate-800">
              <summary className="cursor-pointer">Recently cleared ({data.history.length})</summary>
              <ul className="mt-1 space-y-1">{data.history.slice(0, 8).map((a, i) => <li key={i}>{a.title} <span className="text-slate-400">– cleared {a.resolved ? new Date(a.resolved).toLocaleString() : ''}</span></li>)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
