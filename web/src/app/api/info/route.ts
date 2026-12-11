import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { getNode, PVE_HOST } from '@/lib/pve';

export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) =>
  guard(async () => {
    const u = await need(req);
    return ok({ node: await getNode(), pveHost: PVE_HOST, iloHost: process.env.ILO_HOST || '', iloUser: process.env.ILO_USER || 'Administrator', user: u.username });
  });
