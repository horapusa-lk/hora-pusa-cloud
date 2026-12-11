'use client';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { Badge, Btn, Card, PageHeader, Table } from '@/components/ui';
import { api, useApi, useInfo } from '@/lib/client';
import { useState } from 'react';

export default function Connections() {
  const { data: info } = useInfo();
  const { data: st, mutate, isValidating } = useApi<any>('/api/status', 20000);
  const { data: ips, mutate: mips } = useApi<any>('/api/ips', 30000);
  const [busy, setBusy] = useState(false);
  const rows = Object.values(ips?.ips || {}) as any[];
  const ok = (v: boolean | undefined) => (v ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <XCircle className="h-5 w-5 text-red-500" />);
  return (
    <>
      <PageHeader title="Connections" sub="Reachability of everything this app talks to, plus the stored IP addresses." actions={<Btn onClick={() => mutate()} busy={isValidating}><RefreshCw className="h-4 w-4" />Check now</Btn>} />
      <div className="grid gap-4 md:grid-cols-3">
        {[['Proxmox API', info?.pveHost + ':8006', st?.pve], ...(info?.iloHost ? [['HP iLO 3', info.iloHost, st?.ilo?.ok]] : [])].map(([n, h, o]: any) => (
          <Card key={n}><div className="flex items-center gap-3">{st ? ok(o) : null}<div><div className="font-semibold">{n}</div><div className="text-sm text-slate-500">{h}</div></div></div>
            {n === 'HP iLO 3' && st && <p className="mt-2 text-xs text-slate-500">Host power: <b>{st.ilo?.power || 'unknown'}</b>{st.ilo?.error ? ` · ${st.ilo.error}` : ''}</p>}</Card>
        ))}
        <Card><div className="font-semibold">Proxmox server IP</div><div className="mt-1 text-lg">{ips?.host?.detected || '–'}</div><p className="text-xs text-slate-500">configured {ips?.host?.configured}{ips?.host?.previous ? ` · previously ${ips.host.previous}` : ''}</p></Card>
      </div>
      <Card title="Stored guest IP addresses" className="mt-4" pad={false} actions={<Btn size="sm" busy={busy} onClick={async () => { setBusy(true); try { mips(await api('/api/ips', { method: 'POST', body: {} }), false); } finally { setBusy(false); } }}>Re-check all</Btn>}>
        <Table head={['ID', 'Name', 'IP', 'Source', 'Last checked', 'Previous IP']} empty={rows.length ? undefined : 'Nothing stored yet – IPs are detected automatically every 5 minutes.'}>
          {rows.map((r) => <tr key={r.vmid}><td className="td">{r.vmid}</td><td className="td font-medium">{r.name}</td><td className="td">{r.hidden ? <span className="text-xs italic text-slate-400">hidden</span> : <code>{r.ip || '–'}</code>} {!r.running && <Badge>stopped</Badge>}</td><td className="td">{r.via}</td><td className="td text-slate-500">{r.checked ? new Date(r.checked).toLocaleString() : '–'}</td><td className="td text-slate-500">{r.previous || ''}</td></tr>)}
        </Table>
      </Card>
    </>
  );
}
