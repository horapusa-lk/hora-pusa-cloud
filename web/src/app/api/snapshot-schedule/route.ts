import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need } from '@/lib/authz';
import { assertOwner, ownerMap, mine } from '@/lib/owner';
import { deleteRule, getRule, getRules, setRule } from '@/lib/snapsched';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';

/** GET ?vmid=105 → that guest's rule (or null); GET with no vmid → every rule you may see. */
export const GET = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.view');
    const v = req.nextUrl.searchParams.get('vmid');
    if (v) { await assertOwner(user, Number(v)); return ok(getRule(Number(v))); }
    const owners = await ownerMap();
    return ok(getRules().filter((r) => mine(user, owners.get(r.vmid))));
  });

export const PUT = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.edit');
    const b = await req.json().catch(() => ({}));
    const vmid = Number(b.vmid);
    if (b.type !== 'qemu' && b.type !== 'lxc') throw new HttpError('Bad guest type', 400);
    await assertOwner(user, vmid).catch((e) => { throw e; });
    try { setRule({ vmid, type: b.type, every: b.every, keep: Number(b.keep), enabled: !!b.enabled, owner: user.username }); } catch (e) { throw new HttpError(e instanceof Error ? e.message : 'Bad rule', 400); }
    audit(user.username, 'snapshot schedule', `${vmid} ${b.enabled ? `${b.every} keep ${b.keep}` : 'off'}`);
    return ok(getRule(vmid));
  });

export const DELETE = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.edit');
    const vmid = Number(req.nextUrl.searchParams.get('vmid'));
    await assertOwner(user, vmid);
    deleteRule(vmid);
    audit(user.username, 'snapshot schedule removed', String(vmid));
    return ok({ ok: true });
  });


