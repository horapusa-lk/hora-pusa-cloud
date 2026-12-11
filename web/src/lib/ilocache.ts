import { iloQueries, ribcl, RibclResult } from './ilo';

/**
 * iLO 3 answers one request at a time and each takes 1.5–16 s, so: (1) serialise calls, (2) batch the cheap
 * queries of the overview into ONE request, (3) cache every result and serve it instantly (stale-while-
 * revalidate), (4) keep it warm from a background loop so pages open with data already there.
 */
const OVERVIEW = ['power', 'product', 'fw', 'uid', 'powerReadings'];
export const groupOf = (name: string) => (OVERVIEW.includes(name) ? 'overview' : name);
const TTL: Record<string, number> = { overview: 20_000, health: 45_000, events: 300_000, hostdata: 1_800_000, network: 600_000, licenses: 600_000, users: 600_000, vm: 30_000, oneTimeBoot: 30_000 };

type Entry = { at: number; value: RibclResult };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();
// one request at a time; user-facing / overview jobs (prio 0) jump ahead of background warming (prio 1)
type Job = { prio: number; run: () => Promise<unknown>; resolve: (v: any) => void; reject: (e: any) => void };
const queue: Job[] = [];
let busy = false;
const lastUsed = new Map<string, number>();
async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    queue.sort((x, y) => x.prio - y.prio);
    const j = queue.shift()!;
    try { j.resolve(await j.run()); } catch (e) { j.reject(e); }
  }
  busy = false;
}
const serial = <T>(fn: () => Promise<T>, prio = 0): Promise<T> => new Promise<T>((resolve, reject) => { queue.push({ prio, run: fn, resolve, reject }); pump(); });

function refresh(group: string, timeout = 40_000, prio = 0): Promise<Entry> {
  const running = inflight.get(group);
  if (running) return running;
  const inner = group === 'overview' ? OVERVIEW.map((n) => iloQueries[n]).join('') : iloQueries[group];
  const p = serial(() => ribcl(inner, timeout), prio).then((value) => {
    const e = { at: Date.now(), value };
    // keep the last good value when a refresh fails (iLO hiccup)
    if (value.ok || !cache.get(group)) cache.set(group, e);
    return e;
  }).finally(() => inflight.delete(group));
  inflight.set(group, p);
  return p;
}

/** Returns cached data immediately when present; refreshes in the background when older than its TTL. */
export async function getGroup(group: string, opts: { force?: boolean; timeout?: number; prio?: number } = {}): Promise<Entry & { stale: boolean }> {
  lastUsed.set(group, Date.now());
  const hit = cache.get(group);
  const age = hit ? Date.now() - hit.at : Infinity;
  const ttl = TTL[group] ?? 30_000;
  if (hit && !opts.force) {
    if (age > ttl) refresh(group, opts.timeout, opts.prio ?? 0).catch(() => {});
    return { ...hit, stale: age > ttl };
  }
  const e = await refresh(group, opts.timeout, opts.prio ?? 0);
  return { ...e, stale: false };
}

export const invalidate = () => { for (const [k, v] of cache) cache.set(k, { ...v, at: 0 }); };

/** Background warm-up: overview always (it drives the banner), heavy groups only while someone is looking at them. */
export function startIloWarmer() {
  if (!process.env.ILO_HOST) return; // iLO is optional (HP ProLiant servers only)
  const heavy = ['health', 'events', 'hostdata', 'network', 'licenses', 'users'];
  const tick = async () => {
    const o = cache.get('overview');
    if (!o || Date.now() - o.at > TTL.overview) await refresh('overview', 40_000, 1).catch(() => {});
    for (const g of heavy) {
      const hit = cache.get(g);
      const used = lastUsed.get(g) || 0;
      if ((!hit && Date.now() - used < 10 * 60_000) || (hit && Date.now() - used < 10 * 60_000 && Date.now() - hit.at > TTL[g])) await refresh(g, 40_000, 1).catch(() => {});
    }
  };
  setTimeout(tick, 2_000);
  setInterval(tick, 15_000);
}
