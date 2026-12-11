import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { getNode, pve } from '@/lib/pve';

export const dynamic = 'force-dynamic';

/** Container template catalogue (pveam). Downloading is done through /api/downloads (aria2c), using `location`. */
export const GET = (req: NextRequest) =>
  guard(async () => {
    await need(req, 'guests.create');
    const node = await getNode();
    const list = await pve<any[]>('GET', `/nodes/${node}/aplinfo`);
    return ok(list.filter((t) => t.type === 'lxc' && t.architecture === 'amd64').map((t) => ({ template: t.template, os: t.os, version: t.version, headline: t.headline, section: t.section, location: t.location, package: t.package })));
  });
