import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { getNode, pve } from '@/lib/pve';
import { assertOwner } from '@/lib/owner';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';

/** Opens a Proxmox VNC proxy session; the browser then connects to the console bridge with {port, ticket}. */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.console');
    const { type, vmid } = await req.json();
    await assertOwner(user, Number(vmid));
    audit(user.username, 'console', `${type} ${vmid}`);
    const t = type === 'lxc' ? 'lxc' : 'qemu';
    const node = await getNode();
    const r = await pve<{ ticket: string; port: string | number }>('POST', `/nodes/${node}/${t}/${Number(vmid)}/vncproxy`, { websocket: 1 });
    return ok({ ticket: r.ticket, port: String(r.port) });
  });
