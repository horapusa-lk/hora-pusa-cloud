'use client';
import useSWR from 'swr';
import { Badge, Card, ErrorBox, PageHeader, Spinner, Table } from '@/components/ui';
import { pve, useInfo, usePve } from '@/lib/client';

export default function NetworkPage() {
  const { data: info } = useInfo();
  const node = info?.node;
  const { data: nets, error } = usePve<any[]>(node ? `/nodes/${node}/network` : null, 15000);
  const { data: dns } = usePve<any>(node ? `/nodes/${node}/dns` : null);
  const { data: guests } = usePve<any[]>('/cluster/resources?type=vm');
  const { data: nics } = useSWR(node && guests ? ['nics', guests.map((g) => g.vmid).join()] : null, async () => {
    const out: any[] = [];
    for (const g of guests!.filter((x) => (x.type === 'qemu' || x.type === 'lxc') && !x.locked)) {
      const c = await pve<any>('GET', `/nodes/${node}/${g.type}/${g.vmid}/config`);
      for (const [k, v] of Object.entries(c)) if (/^net\d+$/.test(k)) out.push({ vmid: g.vmid, name: g.name, key: k, cfg: String(v), rate: String(v).match(/rate=([\d.]+)/)?.[1], bridge: String(v).match(/bridge=(\w+)/)?.[1] });
    }
    return out;
  });
  return (
    <>
      <PageHeader title="Network" sub="Host interfaces, bridges and per-VM NICs including speed limits. Edit a VM’s limit under VM → Hardware → Edit." />
      <ErrorBox error={error} />
      <Card title="Host interfaces" pad={false} className="mb-4">
        {!nets ? <Spinner /> : (
          <Table head={['Interface', 'Type', 'Address', 'Gateway', 'Bridge ports', 'Active', 'Autostart']}>
            {nets.map((n) => (
              <tr key={n.iface}>
                <td className="td font-medium">{n.iface}</td><td className="td"><Badge tone={n.type === 'bridge' ? 'blue' : 'gray'}>{n.type}</Badge></td>
                <td className="td">{n.cidr || n.address || '–'}</td><td className="td">{n.gateway || '–'}</td><td className="td">{n.bridge_ports || '–'}</td>
                <td className="td"><Badge tone={n.active ? 'green' : 'gray'}>{n.active ? 'up' : 'down'}</Badge></td><td className="td">{n.autostart ? 'yes' : 'no'}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card title="Guest network adapters" pad={false} className="mb-4">
        {!nics ? <Spinner /> : (
          <Table head={['Guest', 'NIC', 'Bridge', 'Speed limit', 'Config']} empty={nics.length ? undefined : 'No guests.'}>
            {nics.map((n) => (
              <tr key={n.vmid + n.key}><td className="td">{n.vmid} – {n.name}</td><td className="td">{n.key}</td><td className="td">{n.bridge}</td><td className="td">{n.rate ? `${Math.round(Number(n.rate) * 8)} Mbit/s` : 'unlimited'}</td><td className="td font-mono text-xs text-slate-500">{n.cfg}</td></tr>
            ))}
          </Table>
        )}
      </Card>
      {dns && <Card title="DNS"><div className="text-sm">Search domain: <b>{dns.search}</b> · Servers: <b>{[dns.dns1, dns.dns2, dns.dns3].filter(Boolean).join(', ')}</b></div></Card>}
    </>
  );
}
