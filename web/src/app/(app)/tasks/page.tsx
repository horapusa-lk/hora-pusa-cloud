'use client';
import { useState } from 'react';
import { Btn, Card, ErrorBox, Modal, PageHeader, Spinner, StatusBadge, Table } from '@/components/ui';
import { fmtTime, pve, useInfo, usePve } from '@/lib/client';

export default function Tasks() {
  const { data: info } = useInfo();
  const node = info?.node;
  const { data, error } = usePve<any[]>(node ? `/nodes/${node}/tasks?limit=100` : null, 4000);
  const [tab, setTab] = useState<'tasks' | 'syslog'>('tasks');
  const { data: sys } = usePve<any[]>(node && tab === 'syslog' ? `/nodes/${node}/syslog?limit=300` : null, 8000);
  const [open, setOpen] = useState<any>(null);
  const [log, setLog] = useState<string[] | null>(null);
  async function show(t: any) {
    setOpen(t); setLog(null);
    const l = await pve<{ t: string }[]>('GET', `/nodes/${node}/tasks/${encodeURIComponent(t.upid)}/log?limit=1000`);
    setLog(l.map((x) => x.t));
  }
  return (
    <>
      <PageHeader title="Tasks & logs" sub="Everything the server did recently. Click a task for its full log." actions={
        <div className="flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
          {(['tasks', 'syslog'] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-md px-3 py-1 text-xs font-medium ${tab === t ? 'bg-brand-600 text-white' : 'text-slate-500'}`}>{t === 'tasks' ? 'Tasks' : 'System log'}</button>)}
        </div>
      } />
      <ErrorBox error={error} />
      {tab === 'tasks' && (
        <Card pad={false}>
          {!data ? <Spinner /> : (
            <Table head={['Started', 'Ended', 'Type', 'ID', 'User', 'Status', '']}>
              {data.map((t) => (
                <tr key={t.upid} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40" onClick={() => show(t)}>
                  <td className="td text-slate-500">{fmtTime(t.starttime)}</td><td className="td text-slate-500">{t.endtime ? fmtTime(t.endtime) : '…'}</td>
                  <td className="td font-medium">{t.type}</td><td className="td">{t.id}</td><td className="td text-slate-500">{t.user}</td>
                  <td className="td"><StatusBadge s={t.status === undefined ? 'running' : t.status === 'OK' ? 'ok' : t.status.startsWith('WARN') ? 'warning' : 'failed'} /></td>
                  <td className="td">{t.status === undefined && <Btn size="sm" variant="danger" onClick={(e) => { e.stopPropagation(); pve('DELETE', `/nodes/${node}/tasks/${encodeURIComponent(t.upid)}`); }}>Stop</Btn>}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
      {tab === 'syslog' && (
        <Card pad={false}>{!sys ? <Spinner /> : <pre className="max-h-[70vh] overflow-auto p-4 font-mono text-xs leading-relaxed">{sys.map((l) => l.t).join('\n')}</pre>}</Card>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.type} ${open.id || ''}` : ''} wide>
        {!log ? <Spinner /> : <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200">{log.join('\n')}</pre>}
      </Modal>
    </>
  );
}
