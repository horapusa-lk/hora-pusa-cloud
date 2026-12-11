import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { scanIps } from '@/lib/ips';
import { mine, ownerMap } from '@/lib/owner';
import { loadState } from '@/lib/store';
import type { Principal } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** Other admins' guests keep a row but lose their addresses. */
async function visibleState(user: Principal) {
  const s = loadState();
  if (user.role === 'super') return s;
  const m = await ownerMap();
  const ips = Object.fromEntries(Object.entries(s.ips).map(([k, r]) => [k, mine(user, m.get(Number(k))) ? r : { vmid: r.vmid, name: r.name, type: r.type, ip: null, ips: [], via: 'hidden', checked: 0, hidden: true }]));
  return { ...s, ips };
}

export const GET = (req: NextRequest) => guard(async () => { const user = await need(req, 'guests.view', 'dashboard.view'); return ok(await visibleState(user)); });

/** POST {} rechecks all running guests; POST {vmid} rechecks one. Returns the stored state. */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.view', 'dashboard.view');
    const b = await req.json().catch(() => ({}));
    if (!b.vmid || user.role === 'super' || mine(user, (await ownerMap()).get(Number(b.vmid)))) await scanIps(b.vmid ? Number(b.vmid) : undefined);
    return ok(await visibleState(user));
  });
