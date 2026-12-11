'use client';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { DownloadForm } from '@/components/Downloads';
import FastTemplates from '@/components/FastTemplates';
import { Badge, Btn, Card, confirmAction, ErrorBox, Notice, PageHeader, Progress, Spinner, Table, useAction } from '@/components/ui';
import { fmtBytes, pct, pve, useInfo, usePve } from '@/lib/client';

const CONTENT = ['iso', 'vztmpl', 'backup', 'images', 'rootdir', 'import', 'snippets'];

export default function Storage() {
  const { data: info } = useInfo();
  const node = info?.node;
  const { data: stores, error } = usePve<any[]>(node ? `/nodes/${node}/storage` : null, 10000);
  const [sel, setSel] = useState('');
  const [ctype, setCtype] = useState('iso');
  const active = sel || stores?.[0]?.storage;
  const s = stores?.find((x) => x.storage === active);
  const types = s ? CONTENT.filter((c) => (s.content || '').split(',').includes(c)) : [];
  const ct = types.includes(ctype) ? ctype : types[0];
  const { data: items, mutate } = usePve<any[]>(node && active && ct ? `/nodes/${node}/storage/${active}/content?content=${ct}` : null, 15000);
  const { run, error: aerr, msg } = useAction();
  return (
    <>
      <PageHeader title="Storage & ISO images" sub="Download installation media straight onto the host, browse and clean up storage content." />
      <ErrorBox error={error} />
      {!stores ? <Spinner /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stores.map((x) => (
            <button key={x.storage} onClick={() => setSel(x.storage)} className={`card p-4 text-left transition ${x.storage === active ? 'ring-2 ring-brand-500' : 'hover:border-brand-400'}`}>
              <div className="mb-2 flex items-center justify-between"><span className="font-semibold">{x.storage}</span><Badge>{x.type}</Badge></div>
              <Progress value={pct(x.used, x.total)} />
              <div className="mt-2 flex justify-between text-xs text-slate-500"><span>{fmtBytes(x.used, 0)} used</span><span>{fmtBytes(x.avail, 0)} free of {fmtBytes(x.total, 0)}</span></div>
              <div className="mt-2 flex flex-wrap gap-1">{(x.content || '').split(',').map((c: string) => <Badge key={c}>{c}</Badge>)}</div>
            </button>
          ))}
        </div>
      )}
      <div className="mt-4"><DownloadForm /></div>
      <FastTemplates />
      {s && (
        <Card className="mt-4" title={`Content of ${active}`} pad={false} actions={
          <div className="flex flex-wrap gap-1">{types.map((c) => <button key={c} onClick={() => setCtype(c)} className={`rounded-md px-2.5 py-1 text-xs font-medium ${ct === c ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{c}</button>)}</div>
        }>
          <div className="space-y-2 p-4 pb-0"><Notice error={aerr} msg={msg} /></div>
          {!items ? <Spinner /> : (
            <Table head={['Volume', 'Format', 'Size', 'VM', '']} empty={items.length ? undefined : 'Empty.'}>
              {items.map((i) => (
                <tr key={i.volid}>
                  <td className="td font-mono text-xs">{i.volid}</td><td className="td">{i.format}</td><td className="td">{fmtBytes(i.size)}</td><td className="td">{i.vmid || ''}</td>
                  <td className="td"><Btn size="sm" variant="danger" onClick={() => run('d' + i.volid, async () => { if (!confirmAction(`Delete ${i.volid}?`)) return; await pve('DELETE', `/nodes/${node}/storage/${active}/content/${encodeURIComponent(i.volid)}`); setTimeout(() => mutate(), 2000); }, 'Deleted')}><Trash2 className="h-3.5 w-3.5" /></Btn></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
