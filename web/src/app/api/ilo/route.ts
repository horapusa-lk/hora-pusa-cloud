import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { audit } from '@/lib/users';
import { iloActions, iloQueries, ribcl } from '@/lib/ilo';
import { getGroup, groupOf, invalidate } from '@/lib/ilocache';

export const dynamic = 'force-dynamic';

// GET /api/ilo?q=power,health[&fresh=1] -> { power: {...}, health: {...} }; served from cache, refreshed in the background.
export const GET = (req: NextRequest) =>
  guard(async () => {
    await need(req, 'ilo.view');
    const names = (req.nextUrl.searchParams.get('q') || 'power').split(',').filter((n) => iloQueries[n]);
    const force = req.nextUrl.searchParams.get('fresh') === '1';
    if (req.nextUrl.searchParams.get('prefetch') === '1') {
      for (const g of new Set(names.map(groupOf))) getGroup(g, { prio: 1 }).catch(() => {});
      return ok({ ok: true });
    }
    const groups = Array.from(new Set(names.map(groupOf)));
    const res = new Map<string, Awaited<ReturnType<typeof getGroup>> | { error: string }>();
    await Promise.all(groups.map(async (g) => {
      try { res.set(g, await getGroup(g, { force })); } catch (e) { res.set(g, { error: e instanceof Error ? e.message : String(e) }); }
    }));
    const out: Record<string, unknown> = {};
    for (const n of names) {
      const r: any = res.get(groupOf(n));
      out[n] = r.error ? { ok: false, errors: [r.error], data: {} } : { ok: r.value.ok, errors: r.value.errors, data: r.value.data, cachedAt: r.at, stale: r.stale };
    }
    return ok(out);
  });

export const POST = (req: NextRequest) =>
  guard(async () => {
    const ACTION_PERM: Record<string, string> = { powerOn: 'ilo.power', powerOff: 'ilo.power', press: 'ilo.power', reset: 'ilo.power', coldBoot: 'ilo.power', warmBoot: 'ilo.power' };
    const { action, params } = await req.json();
    const user = await need(req, ACTION_PERM[action] || 'ilo.manage');
    audit(user.username, `iLO ${action}`);
    const build = iloActions[action];
    if (!build) return ok({ error: 'Unknown action' }, { status: 400 });
    const r = await ribcl(build(params || {}));
    invalidate();
    return ok({ ok: r.ok, errors: r.errors, data: r.data }, { status: r.ok ? 200 : 502 });
  });
