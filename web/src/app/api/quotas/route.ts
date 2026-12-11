import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need, needSuper } from '@/lib/authz';
import { allLimits, getLimits, setLimits, usageOf } from '@/lib/quotas';
import { audit, listAdmins } from '@/lib/users';

export const dynamic = 'force-dynamic';

/** GET → your own limits and what you use now. GET ?all=1 (super admin) → everyone's. */
export const GET = (req: NextRequest) =>
  guard(async () => {
    if (req.nextUrl.searchParams.get('all')) {
      await needSuper(req);
      const lim = allLimits();
      const out: Record<string, { limits: unknown; usage: unknown }> = {};
      for (const a of listAdmins()) out[a.username] = { limits: lim[a.username.toLowerCase()] || {}, usage: await usageOf(a.username) };
      return ok(out);
    }
    const user = await need(req);
    return ok({ limits: user.role === 'super' ? {} : getLimits(user.username), usage: await usageOf(user.username) });
  });

/** { username, limits: { vms?, cores?, memGb?, diskGb? } } – empty fields mean "no limit". Super admin only. */
export const PUT = (req: NextRequest) =>
  guard(async () => {
    const me = await needSuper(req);
    const b = await req.json().catch(() => ({}));
    const name = String(b.username || '');
    if (!listAdmins().some((a) => a.username === name)) throw new HttpError('Unknown admin', 404);
    try { setLimits(name, b.limits || null); } catch (e) { throw new HttpError(e instanceof Error ? e.message : 'Bad limits', 400); }
    audit(me.username, 'set quota', `${name} ${JSON.stringify(b.limits || {})}`);
    return ok({ ok: true });
  });
