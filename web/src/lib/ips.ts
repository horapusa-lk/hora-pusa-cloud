import { getNode, pve, PVE_HOST } from './pve';
import { sh, sshExec } from './ssh';
import { IpRecord, loadState, saveState } from './store';

let scanning: Promise<void> | null = null;

async function arpTable(macs: string[]): Promise<Record<string, string>> {
  if (!macs.length) return {};
  const script = `
net=$(ip -4 -o addr show vmbr0 | awk '{print $4}' | head -1 | cut -d/ -f1 | cut -d. -f1-3)
for i in $(seq 1 254); do ping -c1 -W1 $net.$i >/dev/null 2>&1 & done; wait
ip neigh show | awk '{print tolower($5), $1}'`;
  const r = await sshExec(script, undefined, 45_000);
  const out: Record<string, string> = {};
  for (const l of r.stdout.split('\n')) {
    const [mac, ip] = l.trim().split(' ');
    if (mac && ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip) && macs.includes(mac)) out[mac] = ip;
  }
  return out;
}

const macOf = (cfg: Record<string, string>) => {
  const net = Object.entries(cfg).find(([k]) => /^net\d+$/.test(k))?.[1] || '';
  return net.match(/([0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5})/)?.[1]?.toLowerCase();
};

/** Re-detects the IPv4 of guests (all running ones, or just `only`) and persists it. */
export async function scanIps(only?: number): Promise<void> {
  if (scanning) return scanning;
  scanning = (async () => {
    const node = await getNode();
    const state = loadState();
    const guests = (await pve<any[]>('GET', '/cluster/resources?type=vm')).filter((g) => g.type === 'qemu' || g.type === 'lxc');
    const pending: { g: any; mac?: string }[] = [];
    for (const g of guests) {
      if (only && g.vmid !== only) continue;
      const running = g.status === 'running';
      const prev = state.ips[g.vmid];
      const rec: IpRecord = { vmid: g.vmid, name: g.name, type: g.type, ip: prev?.ip ?? null, ips: prev?.ips ?? [], mac: prev?.mac, via: prev?.via ?? 'none', checked: prev?.checked ?? 0, running, changedAt: prev?.changedAt, previous: prev?.previous };
      state.ips[g.vmid] = rec;
      if (!running) continue;
      let cfg: Record<string, string> = {};
      try { cfg = await pve('GET', `/nodes/${node}/${g.type}/${g.vmid}/config`); } catch {}
      const newMac = macOf(cfg);
      if (prev && prev.name !== g.name || (prev?.mac && newMac && prev.mac !== newMac)) { rec.ip = null; rec.ips = []; rec.previous = undefined; rec.lastFound = undefined; rec.via = 'none'; } // a different VM re-used this id
      rec.mac = newMac || rec.mac;
      let found: string[] = [];
      let via = 'none';
      try {
        if (g.type === 'qemu') {
          const r = await pve<{ result: any[] }>('GET', `/nodes/${node}/qemu/${g.vmid}/agent/network-get-interfaces`);
          found = (r.result || []).flatMap((i) => (i['ip-addresses'] || []).filter((a: any) => a['ip-address-type'] === 'ipv4' && !a['ip-address'].startsWith('127.') && !a['ip-address'].startsWith('169.254.')).map((a: any) => a['ip-address']));
          via = 'guest-agent';
        } else {
          const r = await pve<any[]>('GET', `/nodes/${node}/lxc/${g.vmid}/interfaces`);
          found = r.filter((i) => i.name !== 'lo' && i.inet).map((i) => String(i.inet).split('/')[0]);
          via = 'lxc-api';
        }
      } catch {}
      if (found.length) apply(rec, found, via);
      else pending.push({ g, mac: rec.mac });
    }
    if (pending.length) {
      try {
        const t = await arpTable(pending.map((p) => p.mac!).filter(Boolean));
        for (const p of pending) {
          const rec = state.ips[p.g.vmid];
          if (p.mac && t[p.mac]) apply(rec, [t[p.mac]], 'arp-scan');
          else rec.checked = Date.now();
        }
      } catch {}
    }
    // Proxmox host address itself
    try {
      const nets = await pve<any[]>('GET', `/nodes/${node}/network`);
      const br = nets.find((n) => n.address && (n.iface === 'vmbr0' || n.type === 'bridge')) || nets.find((n) => n.address);
      const det = br?.address || null;
      const prev = state.host;
      state.host = { configured: PVE_HOST, detected: det, checked: Date.now(), changedAt: prev && prev.detected !== det ? Date.now() : prev?.changedAt, previous: prev && prev.detected !== det ? prev.detected : prev?.previous };
    } catch {}
    saveState(state);
  })().finally(() => (scanning = null));
  return scanning;
}

function apply(rec: IpRecord, ips: string[], via: string) {
  if (rec.ip && rec.ip !== ips[0]) { rec.previous = rec.ip; rec.changedAt = Date.now(); }
  rec.ip = ips[0]; rec.ips = ips; rec.via = via; rec.checked = Date.now(); rec.lastFound = Date.now();
}

export { sh };
