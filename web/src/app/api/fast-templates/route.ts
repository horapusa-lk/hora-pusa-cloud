import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need } from '@/lib/authz';
import { CATALOG, CloudOS, WinOS } from '@/lib/catalog';
import { buildTemplate, buildWindowsTemplate, fastestStorage, listFastTemplates } from '@/lib/fast';
import { startJob } from '@/lib/jobs';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';

export const GET = (req: NextRequest) => guard(async () => { await need(req, 'guests.view', 'guests.create', 'storage.view'); return ok(await listFastTemplates()); });

/** Builds the template for one OS in the background (no VM is created). Poll GET /api/wizard?job=ID. */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.create');
    const { osId, storage, replace } = await req.json();
    const os = CATALOG.find((o) => o.id === osId);
    const lin = os?.mode === 'cloud' && (os as CloudOS).latest ? (os as CloudOS) : undefined;
    const win = os?.mode === 'windows' && (os as WinOS).fast ? (os as WinOS) : undefined;
    if (!lin && !win) throw new HttpError('No fast template for that OS', 400);
    audit(user.username, 'build fast template', osId);
    const job = startJob(user.username, `template ${osId}`, async (ctx) => (lin ? buildTemplate(ctx, lin, storage || (await fastestStorage())) : buildWindowsTemplate(ctx, win!, storage || (await fastestStorage()), !!replace)));
    return ok({ jobId: job.id });
  });
