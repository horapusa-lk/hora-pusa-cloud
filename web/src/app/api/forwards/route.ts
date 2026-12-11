import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need, needSuper } from '@/lib/authz';
import { addSystemForward, addUserForward, fwdEnabled, fwdHost, fwdTsHost, guestKind, listForwards, MAX_USER_FORWARDS, PUB_MAX, PUB_MIN, relayState, removeForward, requestSync, viewsFor } from '@/lib/forwards';
import { assertOwner, mine, ownerMap } from '@/lib/owner';
import { pve } from '@/lib/pve';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';

const typeOf = async (vmid: number): Promise<'qemu' | 'lxc'> => {
  const g = (await pve<any[]>('GET', '/cluster/resources?type=vm')).find((x) => (x.type === 'qemu' || x.type === 'lxc') && x.vmid === vmid);
  if (!g) throw new HttpError('No such VM', 404);
  return g.type;
};

/** GET ?vmid=N lists the forwards of one VM; without vmid, those of every VM the caller may manage. */
export const GET = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.view');
    const base = { enabled: fwdEnabled(), host: fwdHost(), tsHost: fwdTsHost() || undefined, min: PUB_MIN, max: PUB_MAX, maxUser: MAX_USER_FORWARDS, relay: user.role === 'super' ? relayState() : undefined };
    if (!fwdEnabled()) return ok({ ...base, forwards: [] });
    const vmidParam = req.nextUrl.searchParams.get('vmid');
    if (vmidParam) {
      const vmid = Number(vmidParam);
      await assertOwner(user, vmid);
      return ok({ ...base, forwards: viewsFor(new Set([vmid])) });
    }
    const owners = await ownerMap();
    return ok({ ...base, forwards: viewsFor(new Set([...owners.keys()].filter((v) => mine(user, owners.get(v))))) });
  });

/**
 * POST { vmid, proto, port, label? }        adds a port forward to a VM the caller owns (SSH/RDP cannot be added or changed here).
 * POST { vmid, ensure: true }               super admin only: gives an existing VM its SSH/RDP forward.
 */
export const POST = (req: NextRequest) =>
  guard(async () => {
    if (!fwdEnabled()) throw new HttpError('Public access is not configured', 503);
    const b = await req.json();
    const vmid = Number(b.vmid);
    if (!Number.isInteger(vmid)) throw new HttpError('Missing VM', 400);
    if (b.ensure) {
      const me = await needSuper(req);
      const type = await typeOf(vmid);
      if (listForwards().some((f) => f.vmid === vmid && f.kind !== 'user')) return ok({ ok: true, already: true });
      const kind = await guestKind(type, vmid);
      await addSystemForward(type, vmid, kind, me.username);
      audit(me.username, 'public access enabled', `${type} ${vmid} (${kind})`);
      return ok({ ok: true });
    }
    const user = await need(req, 'guests.edit');
    await assertOwner(user, vmid);
    const type = await typeOf(vmid);
    const f = await addUserForward(type, vmid, user.username, { proto: String(b.proto || 'tcp'), port: Number(b.port), label: b.label });
    audit(user.username, 'port forward added', `${vmid} ${f.proto}/${f.pub} -> ${f.port}`);
    return ok({ ok: true, id: f.id, pub: f.pub });
  });

/** DELETE ?id=ID removes a forward. Only the super admin may remove the SSH/RDP forward of a VM. */
export const DELETE = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.edit');
    const id = req.nextUrl.searchParams.get('id') || '';
    const f = listForwards().find((x) => x.id === id);
    if (!f) throw new HttpError('No such forward', 404);
    await assertOwner(user, f.vmid);
    if (f.kind !== 'user' && user.role !== 'super') throw new HttpError('SSH and RDP forwards are managed by the system', 403);
    await removeForward(id);
    audit(user.username, 'port forward removed', `${f.vmid} ${f.proto}/${f.pub}`);
    return ok({ ok: true });
  });

/** PUT: super admin only, forces an immediate refresh of the relay. */
export const PUT = (req: NextRequest) =>
  guard(async () => {
    await needSuper(req);
    requestSync(0);
    return ok({ ok: true });
  });
