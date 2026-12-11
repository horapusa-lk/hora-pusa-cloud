import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need } from '@/lib/authz';
import { addPasskey, audit } from '@/lib/users';
import { b64u, rp, takeChallenge, WA_COOKIE } from '@/lib/webauthn';

export const dynamic = 'force-dynamic';
export const POST = (req: NextRequest) => guard(async () => {
  const me = await need(req);
  const { response, name } = await req.json();
  const ch = takeChallenge(req.cookies.get(WA_COOKIE)?.value);
  if (!ch || ch.user !== me.username) throw new HttpError('Passkey request expired – try again', 400);
  const { rpID, origin } = rp(req);
  const v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID });
  if (!v.verified || !v.registrationInfo) throw new HttpError('Passkey could not be verified', 400);
  const c = v.registrationInfo.credential;
  addPasskey(me.username, { id: c.id, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports, name: String(name || 'Passkey').slice(0, 40), createdAt: Date.now() });
  audit(me.username, 'added passkey', String(name || ''));
  return ok({ ok: true });
});
