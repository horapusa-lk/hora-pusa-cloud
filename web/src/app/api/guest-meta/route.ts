import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need } from '@/lib/authz';
import { assertOwner } from '@/lib/owner';
import { getNode, pve } from '@/lib/pve';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';
const TAG = /^[A-Za-z0-9_.+-]{1,24}$/;

/** Sets a guest's tags and notes. Tags the system manages itself (hpc-owner-…, hpc-vm …) are kept as they are. */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.edit');
    const b = await req.json().catch(() => ({}));
    const vmid = Number(b.vmid);
    if ((b.type !== 'qemu' && b.type !== 'lxc') || !Number.isInteger(vmid)) throw new HttpError('Bad request', 400);
    await assertOwner(user, vmid);
    const tags: string[] = Array.isArray(b.tags) ? b.tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [];
    if (tags.length > 10 || tags.some((t) => !TAG.test(t) || t.startsWith('hpc-'))) throw new HttpError('Tags: up to 10, letters, digits, . _ + - only, max 24 characters, not starting with "hpc-"', 400);
    const notes = String(b.notes ?? '').slice(0, 4000);
    const node = await getNode();
    const base = `/nodes/${node}/${b.type}/${vmid}/config`;
    const cfg = await pve<{ tags?: string }>('GET', base);
    const system = String(cfg.tags || '').split(/[;,\s]+/).filter((t) => t.startsWith('hpc-'));
    const all = [...new Set([...system, ...tags])];
    await pve('PUT', base, all.length ? { tags: all.join(';'), description: notes } : { delete: 'tags', description: notes });
    audit(user.username, 'edit tags/notes', String(vmid));
    return ok({ ok: true });
  });
