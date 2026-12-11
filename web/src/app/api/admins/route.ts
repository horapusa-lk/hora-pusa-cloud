import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { needSuper } from '@/lib/authz';
import { audit, createAdmin, deleteAdmin, listAdmins, updateAdmin } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => guard(async () => { await needSuper(req); return ok(listAdmins()); });
export const POST = (req: NextRequest) => guard(async () => {
  const me = await needSuper(req);
  const b = await req.json();
  createAdmin(me.username, String(b.username || '').trim(), String(b.password || ''), b.perms || []);
  audit(me.username, 'created admin', `${b.username} perms=${(b.perms || []).length}`);
  return ok({ ok: true });
});
export const PATCH = (req: NextRequest) => guard(async () => {
  const me = await needSuper(req);
  const b = await req.json();
  updateAdmin(b.username, { perms: b.perms, disabled: b.disabled, password: b.password });
  audit(me.username, 'updated admin', `${b.username}${b.perms ? ' perms=' + b.perms.length : ''}${b.disabled !== undefined ? ' disabled=' + b.disabled : ''}${b.password ? ' password-reset' : ''}`);
  return ok({ ok: true });
});
export const DELETE = (req: NextRequest) => guard(async () => {
  const me = await needSuper(req);
  const u = req.nextUrl.searchParams.get('username') || '';
  deleteAdmin(u); audit(me.username, 'deleted admin', u);
  return ok({ ok: true });
});
