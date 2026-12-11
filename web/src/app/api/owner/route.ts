import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { needSuper } from '@/lib/authz';
import { tagGuest } from '@/lib/owner';
import { audit, listAdmins, SUPER } from '@/lib/users';

export const dynamic = 'force-dynamic';

/** Super admin only: hands a VM or container to another admin (or back to the super admin). */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const me = await needSuper(req);
    const { type, vmid, owner } = await req.json();
    const o = String(owner || '').toLowerCase();
    if (o !== SUPER.toLowerCase() && !listAdmins().some((a) => a.username.toLowerCase() === o)) throw new Error('Unknown admin');
    await tagGuest(type === 'lxc' ? 'lxc' : 'qemu', Number(vmid), o);
    audit(me.username, 'changed owner', `${type} ${vmid} -> ${o}`);
    return ok({ ok: true });
  });
