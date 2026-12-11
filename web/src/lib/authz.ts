import { NextRequest } from 'next/server';
import { COOKIE, verifySession } from './session';
import { principal, Principal } from './users';

export class HttpError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }

export async function currentUser(req: NextRequest): Promise<Principal | null> {
  const u = await verifySession(req.cookies.get(COOKIE)?.value);
  return u ? principal(u) : null;
}
/** Requires a logged-in user holding at least ONE of the listed permissions (super admin always passes). */
export async function need(req: NextRequest, ...anyOf: string[]): Promise<Principal> {
  const p = await currentUser(req);
  if (!p) throw new HttpError('Unauthorized', 401);
  if (anyOf.length && p.role !== 'super' && !anyOf.some((x) => p.perms.includes(x))) throw new HttpError(`Forbidden – your account lacks permission (${anyOf.join(' or ')})`, 403);
  return p;
}
export const needSuper = async (req: NextRequest) => {
  const p = await currentUser(req);
  if (!p) throw new HttpError('Unauthorized', 401);
  if (p.role !== 'super') throw new HttpError('Only the super admin can do this', 403);
  return p;
};

/** Maps a Proxmox API call to the permission(s) that unlock it. Returns null = denied for non-super users. */
export function pvePerms(method: string, path: string): string[] | null {
  const m = method.toUpperCase();
  const get = m === 'GET';
  if (path.startsWith('/access')) return ['access.manage'];
  if (path === '/cluster/nextid' || path === '/nodes' || path.startsWith('/cluster/resources')) return get ? ['dashboard.view', 'guests.view', 'guests.create', 'storage.view', 'backups.manage', 'network.view', 'node.view', 'tasks.view'] : null;
  if (path.startsWith('/cluster/tasks')) return get ? ['dashboard.view', 'tasks.view'] : null;
  if (path.startsWith('/cluster/backup')) return ['backups.manage'];
  let r: RegExpMatchArray | null;
  if ((r = path.match(/^\/nodes\/[^/]+\/(qemu|lxc)(\/(\d+)(\/.*)?)?$/))) {
    const sub = r[4] || '';
    if (!r[2]) return get ? ['guests.view'] : ['guests.create'];
    if (/^\/status\/(start|stop|shutdown|reboot|reset|suspend|resume)$/.test(sub)) return ['guests.power'];
    if (/^\/vncproxy/.test(sub)) return ['guests.console'];
    if (/^\/agent/.test(sub) && get) return ['guests.view'];
    if (get) return ['guests.view'];
    if (m === 'DELETE') return ['guests.delete'];
    if (/^\/snapshot\/[^/]+$/.test(sub) && m === 'DELETE') return ['guests.delete'];
    return ['guests.edit'];
  }
  if (m === 'PUT' && /^\/nodes\/[^/]+\/storage\/[^/]+\/content\/.+$/.test(path)) return ['storage.manage', 'backups.manage']; // protect / unprotect a backup
  if (path.startsWith('/storage')) return get ? ['storage.view', 'guests.create', 'backups.manage'] : ['storage.manage'];
  if ((r = path.match(/^\/nodes\/[^/]+\/storage(\/.*)?$/))) return get ? ['storage.view', 'guests.create', 'guests.edit', 'backups.manage'] : ['storage.manage'];
  if (/^\/nodes\/[^/]+\/vzdump$/.test(path)) return ['backups.manage'];
  if (/^\/nodes\/[^/]+\/network/.test(path) || /^\/nodes\/[^/]+\/dns/.test(path)) return get ? ['network.view', 'guests.create', 'guests.edit'] : null;
  if (/^\/nodes\/[^/]+\/status$/.test(path)) return get ? ['dashboard.view', 'node.view'] : ['node.manage'];
  if (/^\/nodes\/[^/]+\/(rrddata|rrd)/.test(path)) return get ? ['dashboard.view', 'node.view'] : null;
  if (/^\/nodes\/[^/]+\/(tasks|syslog|journal)/.test(path)) return get ? ['tasks.view'] : ['node.manage'];
  if (/^\/nodes\/[^/]+\/aplinfo/.test(path)) return get ? ['guests.create'] : null;
  if (/^\/nodes\/[^/]+\/(disks|services|apt)/.test(path)) return get ? ['node.view'] : ['node.manage'];
  return null;
}
