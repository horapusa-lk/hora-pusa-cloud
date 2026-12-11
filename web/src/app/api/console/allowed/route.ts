import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';

export const dynamic = 'force-dynamic';
/** Used by the WebSocket gateway to ask whether the session may open a console. */
export const GET = (req: NextRequest) => guard(async () => { await need(req, 'guests.console'); return ok({ ok: true }); });
