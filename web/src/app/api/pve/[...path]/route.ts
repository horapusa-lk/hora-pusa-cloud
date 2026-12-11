import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need, pvePerms } from '@/lib/authz';
import { dropVm } from '@/lib/forwards';
import { pve } from '@/lib/pve';
import { filterPve, guardPve } from '@/lib/owner';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';

async function run(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return guard(async () => {
    const { path } = await ctx.params;
    const method = req.method;
    const full = '/' + path.map(encodeURIComponent).join('/');
    const needed = pvePerms(method, '/' + path.join('/'));
    const user = needed ? await need(req, ...needed) : await need(req, '__super_only__');
    if (!needed && user.role !== 'super') throw new HttpError('Forbidden', 403);
    let params: Record<string, unknown> = Object.fromEntries(req.nextUrl.searchParams);
    if (method !== 'GET' && method !== 'DELETE') params = { ...params, ...(await req.json().catch(() => ({}))) };
    await guardPve(user, method, '/' + path.join('/'), params);
    if (method !== 'GET') audit(user.username, `${method} ${full}`, Object.keys(params).filter((k) => !/pass|secret|ticket/i.test(k)).join(','));
    const data = await pve(method, full, params);
    const gone = method === 'DELETE' && path.join('/').match(/^nodes\/[^/]+\/(?:qemu|lxc)\/(\d+)$/);
    if (gone) await dropVm(Number(gone[1])).catch(() => {}); // its public ports go with it
    return ok({ data: await filterPve(user, method, '/' + path.join('/'), data) });
  });
}
export const GET = run, POST = run, PUT = run, DELETE = run;
