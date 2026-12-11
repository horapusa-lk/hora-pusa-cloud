import { NextRequest } from 'next/server';
import { dismissAlert, listAlerts, runChecks } from '@/lib/alerts';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { audit } from '@/lib/users';

export const dynamic = 'force-dynamic';
const SEE = ['dashboard.view', 'node.view', 'backups.manage', 'guests.view'];

export const GET = (req: NextRequest) => guard(async () => { await need(req, ...SEE); return ok(listAlerts()); });

/** { action: 'dismiss', key? } hides an alert until it clears; { action: 'check' } re-runs the checks now. */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, ...SEE);
    const b = await req.json().catch(() => ({}));
    if (b.action === 'dismiss') { dismissAlert(typeof b.key === 'string' ? b.key : undefined); audit(user.username, 'dismiss alert', String(b.key || 'all')); }
    else if (b.action === 'check') await runChecks();
    return ok(listAlerts());
  });
