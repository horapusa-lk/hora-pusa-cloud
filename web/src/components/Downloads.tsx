'use client';
import { Download, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { api, useApi, usePve } from '@/lib/client';
import { Badge, Btn, Card, Field, Notice, Progress, useAction } from './ui';

export type Job = { id: string; url: string; file: string; storage: string; kind: string; state: 'running' | 'done' | 'failed'; percent?: number; done?: string; total?: string; speed?: string; eta?: string; tail?: string };

export function JobRow({ j, onRemove }: { j: Job; onRemove?: () => void }) {
  return (
    <div className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{j.file}</span>
        <Badge tone={j.state === 'done' ? 'green' : j.state === 'failed' ? 'red' : 'blue'}>{j.state}</Badge>
        <span className="text-xs text-slate-500">→ {j.storage} ({j.kind})</span>
        <span className="flex-1" />
        {j.state === 'running' && j.speed && <span className="text-xs text-slate-500">{j.done} / {j.total} · {j.speed}/s · ETA {j.eta || '…'}</span>}
        {onRemove && <button onClick={onRemove} title={j.state === 'running' ? 'Cancel' : 'Remove from list'} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-500 dark:hover:bg-slate-800">{j.state === 'running' ? <X className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}</button>}
      </div>
      <Progress value={j.percent || 0} tone={j.state === 'failed' ? 'bg-red-500' : j.state === 'done' ? 'bg-emerald-500' : undefined} />
      {j.state === 'failed' && <p className="text-xs text-red-500">{j.tail}</p>}
    </div>
  );
}

export function DownloadForm({ defaultKind = 'iso' }: { defaultKind?: 'iso' | 'import' | 'vztmpl' }) {
  const { data: stores } = usePve<any[]>('/storage');
  const { data: jobs, mutate } = useApi<Job[]>('/api/downloads', 2000);
  const [url, setUrl] = useState('');
  const [file, setFile] = useState('');
  const [kind, setKind] = useState<string>(defaultKind);
  const [storage, setStorage] = useState('');
  const { run, busy, error, msg } = useAction();
  const cands = (stores || []).filter((s) => s.path && (s.content || '').split(',').includes(kind));
  const sel = storage && cands.some((s) => s.storage === storage) ? storage : cands[0]?.storage || '';
  const guessName = (u: string) => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop() || ''); } catch { return ''; } };
  return (
    <Card title="Download to the Proxmox host" actions={<span className="text-xs text-slate-500">aria2c · 16 connections · runs on the server, not through this browser</span>}>
      <div className="grid gap-3 md:grid-cols-6">
        <Field label="URL" className="md:col-span-6"><input className="input" placeholder="https://…/image.iso" value={url} onChange={(e) => { setUrl(e.target.value); if (!file) setFile(guessName(e.target.value)); }} /></Field>
        <Field label="File name" className="md:col-span-3"><input className="input" value={file} onChange={(e) => setFile(e.target.value)} placeholder="auto from URL" /></Field>
        <Field label="Type" className="md:col-span-1"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}><option value="iso">ISO</option><option value="import">Disk image (import)</option><option value="vztmpl">CT template</option></select></Field>
        <Field label="Storage" className="md:col-span-2"><select className="input" value={sel} onChange={(e) => setStorage(e.target.value)}>{cands.map((s) => <option key={s.storage}>{s.storage}</option>)}</select></Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Btn variant="primary" disabled={!url || !(file || guessName(url)) || !sel} busy={busy === 'dl'} onClick={() => run('dl', async () => { const r = await api('/api/downloads', { method: 'POST', body: { url, file: file || guessName(url), kind, storage: sel } }); if (r.exists) throw new Error('A file with that name already exists in that storage'); setUrl(''); setFile(''); mutate(); }, 'Download started on the host')}><Download className="h-4 w-4" />Start download</Btn>
        <Notice error={error} msg={msg} />
      </div>
      {jobs && jobs.length > 0 && (
        <div className="mt-4 divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {jobs.map((j) => <JobRow key={j.id} j={j} onRemove={async () => { await api(`/api/downloads?id=${j.id}`, { method: 'DELETE' }); mutate(); }} />)}
        </div>
      )}
    </Card>
  );
}
