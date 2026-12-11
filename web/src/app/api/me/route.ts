import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { audit, changePassword } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => guard(async () => ok(await need(req)));
export const POST = (req: NextRequest) =>
  guard(async () => {
    const p = await need(req);
    const { current, next } = await req.json();
    changePassword(p, String(current || ''), String(next || ''));
    audit(p.username, 'changed own password');
    return ok({ ok: true });
  });
