import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { audit } from '@/lib/users';
import { fileExists, listDownloads, removeDownload, startDownload, DlKind } from '@/lib/hostfs';

export const dynamic = 'force-dynamic';

export const GET = (req: NextRequest) =>
  guard(async () => {
    await need(req, 'storage.view', 'storage.manage', 'guests.create');
    const p = req.nextUrl.searchParams;
    if (p.get('check')) return ok({ exists: await fileExists(p.get('storage')!, (p.get('kind') as DlKind) || 'iso', p.get('check')!) });
    return ok(await listDownloads());
  });

export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'storage.manage', 'guests.create');
    const b = await req.json();
    audit(user.username, 'download', `${b.file} -> ${b.storage}`);
    const kind: DlKind = b.kind || 'iso';
    if (!b.force && (await fileExists(b.storage, kind, b.file))) return ok({ exists: true, id: null });
    return ok({ id: await startDownload({ storage: b.storage, kind, url: b.url, file: b.file }) });
  });

export const DELETE = (req: NextRequest) =>
  guard(async () => {
    await need(req, 'storage.manage', 'guests.create');
    await removeDownload(req.nextUrl.searchParams.get('id') || '');
    return ok({ ok: true });
  });
