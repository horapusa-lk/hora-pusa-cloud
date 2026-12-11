import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { needSuper } from '@/lib/authz';
import { readAudit } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => guard(async () => { await needSuper(req); return ok(readAudit(Math.min(Number(req.nextUrl.searchParams.get('limit')) || 300, 20000)).map((l) => { const [t, u, a, d] = l.split('\t'); return { time: t, user: u, action: a, detail: d }; })); });
