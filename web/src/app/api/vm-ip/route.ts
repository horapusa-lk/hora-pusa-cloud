import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { scanIps } from '@/lib/ips';
import { mine, ownerMap } from '@/lib/owner';
import { loadState } from '@/lib/store';

export const dynamic = 'force-dynamic';

export const GET = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.view');
    const vmid = Number(req.nextUrl.searchParams.get('vmid'));
    if (user.role !== 'super' && !mine(user, (await ownerMap()).get(vmid))) return ok({ ip: null, ips: [], via: 'hidden', hidden: true, lastKnown: null });
    await scanIps(vmid);
    const r = loadState().ips[vmid];
    const fresh = !!r?.lastFound && Date.now() - r.lastFound < 60_000; // only report an address that was just detected
    return ok({ ip: fresh ? r.ip : null, ips: fresh ? r.ips : [], mac: r?.mac, via: fresh ? r.via : 'none', lastKnown: r?.ip ?? null });
  });
