import { Client } from 'ssh2';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HttpError } from './authz';
import { getNode, pve } from './pve';
import { scanIps } from './ips';
import { sshExec } from './ssh';
import { loadState } from './store';

/**
 * Public access through the optional relay (see docs/RELAY.md).
 * Every VM gets a public port on the relay (random, 1024-32767) that is forwarded over a WireGuard tunnel to
 * its SSH (Linux) or RDP (Windows) port. Users can add more forwards for their own VMs.
 * The relay is driven declaratively: this module pushes the complete rule list, the relay validates and applies it.
 */

export type Forward = { id: string; vmid: number; type: 'qemu' | 'lxc'; proto: 'tcp' | 'udp'; pub: number; port: number; kind: 'ssh' | 'rdp' | 'user'; label?: string; owner: string; created: number };

export const PUB_MIN = 1024;
export const PUB_MAX = 32767;
export const MAX_USER_FORWARDS = 10;
export const SYSTEM_PORTS = [22, 3389];

const HOST = process.env.FWD_HOST || '';
const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'forwards.json');

const keyOf = () => {
  if (process.env.FWD_SSH_KEY_B64) return Buffer.from(process.env.FWD_SSH_KEY_B64, 'base64');
  if (process.env.FWD_SSH_KEY) { try { return readFileSync(process.env.FWD_SSH_KEY); } catch { /* not readable */ } }
  return null;
};
export const fwdEnabled = () => !!HOST && !!keyOf();
export const fwdHost = () => HOST;
/** The Proxmox host's Tailscale address: the same forwards are also reachable there (UDP-based, so it avoids slow TCP proxies on the user's network). */
const TS = process.env.FWD_TS_HOST || '';
export const fwdTsHost = () => TS;

type Shared = { lock: Promise<unknown>; timer?: NodeJS.Timeout; last: { ok: boolean; at: number; error?: string; hash?: string; keys: Set<string>; pushed: number }; host?: { hash?: string; pushed: number; error?: string } };
// globalThis: the web server and its background watcher may be bundled as separate module copies
const g: Shared = ((globalThis as any).__hpcFwd ??= { lock: Promise.resolve(), last: { ok: false, at: 0, keys: new Set(), pushed: 0 } });
const locked = <T>(fn: () => Promise<T>): Promise<T> => {
  const r = g.lock.then(fn, fn);
  g.lock = r.catch(() => {});
  return r;
};

function load(): Forward[] {
  try { return JSON.parse(readFileSync(FILE, 'utf8')).forwards ?? []; } catch { return []; }
}
function save(list: Forward[]) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE + '.tmp', JSON.stringify({ forwards: list }, null, 1));
  renameSync(FILE + '.tmp', FILE);
}
export const listForwards = () => load();

function relay(cmd: 'sync' | 'ports' | 'status', stdin?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const key = keyOf();
    if (!HOST || !key) return reject(new Error('Public access is not configured'));
    const conn = new Client();
    const timer = setTimeout(() => { conn.end(); reject(new Error('Relay timed out')); }, 25_000);
    conn
      .on('ready', () => {
        conn.exec(cmd, (err, stream) => {
          if (err) { clearTimeout(timer); conn.end(); return reject(err); }
          let out = '', errOut = '';
          stream.on('data', (d: Buffer) => (out += d.toString()));
          stream.stderr.on('data', (d: Buffer) => (errOut += d.toString()));
          stream.on('close', (code: number) => {
            clearTimeout(timer);
            conn.end();
            code ? reject(new Error(errOut.trim() || `relay exit ${code}`)) : resolve(out);
          });
          stream.end(stdin ?? '');
        });
      })
      .on('error', (e) => { clearTimeout(timer); reject(e); })
      .connect({ host: process.env.FWD_SSH_HOST || HOST, port: Number(process.env.FWD_SSH_PORT || 22), username: process.env.FWD_SSH_USER || 'hpcfwd', privateKey: key, readyTimeout: 10_000 });
  });
}

async function takenPorts(list: Forward[]): Promise<Set<number>> {
  const taken = new Set<number>(list.map((f) => f.pub));
  try { for (const l of (await relay('ports')).split('\n')) { const n = Number(l.split(' ')[1]); if (n) taken.add(n); } } catch { /* the relay re-checks on sync */ }
  if (TS) { try { for (const l of (await sshExec('ss -H -tuln', undefined, 15_000)).stdout.split('\n')) { const n = Number(l.trim().split(/\s+/)[4]?.match(/:(\d+)$/)?.[1]); if (n) taken.add(n); } } catch { /* host ports are also excluded by the fixed list below */ } for (const n of [8006, 3128, 5900, 5901, 111, 85]) taken.add(n); }
  return taken;
}
function pickPort(taken: Set<number>, wanted?: number): number {
  if (wanted !== undefined) {
    if (!Number.isInteger(wanted) || wanted < PUB_MIN || wanted > PUB_MAX) throw new HttpError(`Public port must be ${PUB_MIN}-${PUB_MAX}`, 400);
    if (taken.has(wanted)) throw new HttpError(`Public port ${wanted} is already in use`, 409);
    return wanted;
  }
  for (let i = 0; i < 1000; i++) { const p = randomInt(PUB_MIN, PUB_MAX + 1); if (!taken.has(p)) { taken.add(p); return p; } }
  throw new HttpError('No free public port is left', 503);
}

const mk = (o: Omit<Forward, 'id' | 'created'>): Forward => ({ ...o, id: randomUUID().slice(0, 8), created: Date.now() });

/** The SSH / RDP forward of a new VM (RDP also forwards UDP on the same public port). Replaces anything left behind by an older VM with the same id. */
export function addSystemForward(type: 'qemu' | 'lxc', vmid: number, kind: 'ssh' | 'rdp', owner: string): Promise<Forward[]> {
  return locked(async () => {
    const list = load().filter((f) => f.vmid !== vmid);
    const pub = pickPort(await takenPorts(list));
    const port = kind === 'rdp' ? 3389 : 22;
    const made = [mk({ vmid, type, proto: 'tcp', pub, port, kind, owner })];
    if (kind === 'rdp') made.push(mk({ vmid, type, proto: 'udp', pub, port, kind, owner }));
    save([...list, ...made]);
    requestSync();
    return made;
  });
}

export function addUserForward(type: 'qemu' | 'lxc', vmid: number, owner: string, o: { proto: string; port: number; label?: string }): Promise<Forward> {
  return locked(async () => {
    const proto = o.proto === 'udp' ? 'udp' : o.proto === 'tcp' ? 'tcp' : null;
    if (!proto) throw new HttpError('Protocol must be tcp or udp', 400);
    if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) throw new HttpError('Target port must be 1-65535', 400);
    if (SYSTEM_PORTS.includes(o.port)) throw new HttpError('SSH (22) and RDP (3389) are forwarded automatically and cannot be managed here', 400);
    const list = load();
    const mineHere = list.filter((f) => f.vmid === vmid);
    if (!mineHere.some((f) => f.kind !== 'user')) throw new HttpError('This VM has no public access yet', 400);
    if (mineHere.filter((f) => f.kind === 'user').length >= MAX_USER_FORWARDS) throw new HttpError(`At most ${MAX_USER_FORWARDS} port forwards per VM`, 400);
    if (mineHere.some((f) => f.kind === 'user' && f.proto === proto && f.port === o.port)) throw new HttpError(`${proto.toUpperCase()} port ${o.port} is already forwarded`, 409);
    const pub = pickPort(await takenPorts(list)); // the public port is always chosen by the system
    const f = mk({ vmid, type, proto, pub, port: o.port, kind: 'user', label: o.label ? String(o.label).slice(0, 40) : undefined, owner });
    save([...list, f]);
    requestSync();
    return f;
  });
}

export function removeForward(id: string): Promise<Forward | null> {
  return locked(async () => {
    const list = load();
    const f = list.find((x) => x.id === id) || null;
    if (!f) return null;
    // the UDP twin of an RDP forward goes with it
    save(list.filter((x) => x.id !== id && !(f.kind === 'rdp' && x.kind === 'rdp' && x.vmid === f.vmid && x.pub === f.pub)));
    requestSync();
    return f;
  });
}

/** Called when a VM is deleted (and by the cleanup below). */
export function dropVm(vmid: number): Promise<void> {
  return locked(async () => {
    const list = load();
    if (list.some((f) => f.vmid === vmid)) { save(list.filter((f) => f.vmid !== vmid)); requestSync(); }
  });
}

type Resolved = { f: Forward; ip: string | null; running: boolean };
function resolve(list: Forward[]): Resolved[] {
  const ips = loadState().ips;
  // Only an address that was detected recently, and after the forward was created, is trusted: a record left behind by an older VM with the same id must never receive traffic.
  const first = new Map<number, number>(); // when the VM got its first forward = when it was set up for public access
  for (const f of list) first.set(f.vmid, Math.min(first.get(f.vmid) ?? Infinity, f.created));
  return list.map((f) => {
    const r = ips[f.vmid];
    const fresh = !!r?.running && !!r.ip && !!r.lastFound && Date.now() - r.lastFound < 15 * 60_000 && r.lastFound >= first.get(f.vmid)! - 30_000;
    return { f, ip: fresh ? r!.ip : null, running: !!r?.running };
  });
}

export type View = { id: string; vmid: number; proto: string; pub: number; port: number; kind: string; label?: string; status: 'active' | 'pending' | 'stopped' };
/** What the UI may see: never the VM's address. */
export function viewsFor(vmids?: Set<number>): View[] {
  return resolve(load()).filter((r) => !vmids || vmids.has(r.f.vmid)).map(({ f, ip, running }) => ({
    id: f.id, vmid: f.vmid, proto: f.proto, pub: f.pub, port: f.port, kind: f.kind, label: f.label,
    status: !running ? 'stopped' : ip && g.last.ok && g.last.keys.has(`${f.proto}/${f.pub}`) ? 'active' : 'pending',
  }));
}
export const relayState = () => ({ ok: g.last.ok, at: g.last.at, error: g.last.error });

export function requestSync(delay = 800) {
  if (!fwdEnabled()) return;
  clearTimeout(g.timer);
  g.timer = setTimeout(() => { syncNow().catch(() => {}); }, delay);
}

/** Pushes the full rule list to the relay (skips the call when nothing changed, except as a periodic refresh). */
export function syncNow(force = false): Promise<void> {
  return locked(async () => {
    if (!fwdEnabled()) return;
    const rows = resolve(load()).filter((r) => r.ip);
    const text = rows.map(({ f, ip }) => `${f.proto} ${f.pub} ${ip} ${f.port}`).sort().join('\n') + '\n';
    const hash = createHash('sha1').update(text).digest('hex');
    let failure: unknown = null;
    if (force || !g.last.ok || g.last.hash !== hash || Date.now() - g.last.pushed >= 5 * 60_000) {
      try {
        await relay('sync', text);
        g.last = { ...g.last, ok: true, at: Date.now(), hash, keys: new Set(rows.map((r) => `${r.f.proto}/${r.f.pub}`)), pushed: Date.now(), error: undefined };
      } catch (e) {
        g.last = { ...g.last, ok: false, at: Date.now(), error: e instanceof Error ? e.message : String(e), hash: undefined };
        failure = e;
      }
    }
    await syncHost(text, hash, force).catch(() => {}); // a tailnet problem must not hide the internet forwards
    if (failure) throw failure;
  });
}

/** Mirrors the forwards on the Proxmox host's Tailscale address (same port numbers). */
async function syncHost(text: string, hash: string, force: boolean) {
  if (!TS) return;
  if (!force && g.host?.hash === hash && Date.now() - g.host.pushed < 5 * 60_000) return;
  const rules = text.split('\n').filter(Boolean).map((l) => l.split(' ')).filter(([p, pub, ip, port]) => /^(tcp|udp)$/.test(p) && /^\d+$/.test(pub) && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && /^\d+$/.test(port));
  const conf = `table ip hpc_ts
delete table ip hpc_ts
table ip hpc_ts {
  chain hpc_ts_pre {
    type nat hook prerouting priority dstnat; policy accept;
${rules.map(([p, pub, ip, port]) => `    iifname "tailscale0" ${p} dport ${pub} dnat to ${ip}:${port}`).join('\n')}
  }
  chain hpc_ts_post {
    type nat hook postrouting priority srcnat; policy accept;
    iifname "tailscale0" oifname "vmbr0" masquerade
  }
}
`;
  try {
    const r = await sshExec('set -e; cat > /etc/hpc-ts.nft.new; nft -c -f /etc/hpc-ts.nft.new; mv /etc/hpc-ts.nft.new /etc/hpc-ts.nft; sysctl -qw net.ipv4.conf.tailscale0.forwarding=1; nft -f /etc/hpc-ts.nft', conf, 30_000);
    if (r.code) throw new Error(r.stderr.trim() || `host exit ${r.code}`);
    g.host = { hash, pushed: Date.now() };
  } catch (e) {
    g.host = { pushed: 0, error: e instanceof Error ? e.message : String(e) };
    throw e;
  }
}

/** Background loop: forgets forwards of deleted VMs, finds addresses of new VMs and keeps the relay in step. */
export async function reconcile() {
  if (!fwdEnabled()) return;
  try {
    const guests = (await pve<any[]>('GET', '/cluster/resources?type=vm')).filter((x) => x.type === 'qemu' || x.type === 'lxc');
    const ids = new Set(guests.map((x) => x.vmid));
    for (const vmid of new Set(load().map((f) => f.vmid))) if (!ids.has(vmid)) await dropVm(vmid);
    const missing = resolve(load()).filter((r) => !r.ip && guests.find((x) => x.vmid === r.f.vmid)?.status === 'running');
    for (const vmid of new Set(missing.map((r) => r.f.vmid))) await scanIps(vmid).catch(() => {});
  } catch { /* Proxmox unreachable: leave the rules as they are */ }
  await syncNow().catch(() => {});
}

export function startForwardWatcher() {
  if (!fwdEnabled()) return;
  setTimeout(() => { reconcile().catch(() => {}); }, 20_000);
  setInterval(() => { reconcile().catch(() => {}); }, 30_000);
}

/** SSH for Linux and containers, RDP for Windows. */
export async function guestKind(type: 'qemu' | 'lxc', vmid: number): Promise<'ssh' | 'rdp'> {
  if (type === 'lxc') return 'ssh';
  const node = await getNode();
  const cfg = await pve<{ ostype?: string }>('GET', `/nodes/${node}/qemu/${vmid}/config`);
  return /^w/.test(String(cfg.ostype || '')) ? 'rdp' : 'ssh';
}
