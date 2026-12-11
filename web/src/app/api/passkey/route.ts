import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { audit, listPasskeys, removePasskey } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => guard(async () => ok(listPasskeys((await need(req)).username)));
export const DELETE = (req: NextRequest) => guard(async () => {
  const me = await need(req);
  removePasskey(me.username, req.nextUrl.searchParams.get('id') || '');
  audit(me.username, 'removed passkey');
  return ok({ ok: true });
});
