import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/api';
import { HttpError } from '@/lib/authz';
import { COOKIE, signSession } from '@/lib/session';
import { audit, findPasskeyOwner, passkeyRecords, principal, touchPasskey } from '@/lib/users';
import { fromB64u, rp, takeChallenge, WA_COOKIE } from '@/lib/webauthn';

export const dynamic = 'force-dynamic';
export const POST = (req: NextRequest) => guard(async () => {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local';
  const { response } = await req.json();
  const ch = takeChallenge(req.cookies.get(WA_COOKIE)?.value);
  const owner = findPasskeyOwner(String(response?.id || ''));
  const user = owner ? principal(owner) : null;
  const key = owner ? passkeyRecords(owner).find((k) => k.id === response.id) : null;
  if (!ch || !user || !key) { audit(owner || '?', 'PASSKEY LOGIN FAILED', ip); throw new HttpError('This passkey is not registered (or the account is disabled)', 401); }
  const { rpID, origin } = rp(req);
  const v = await verifyAuthenticationResponse({
    response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: key.id, publicKey: fromB64u(key.publicKey), counter: key.counter, transports: key.transports as any },
  }).catch(() => null);
  if (!v?.verified) { audit(user.username, 'PASSKEY LOGIN FAILED', ip); throw new HttpError('Passkey verification failed', 401); }
  touchPasskey(user.username, key.id, v.authenticationInfo.newCounter);
  audit(user.username, 'login (passkey)', ip);
  const res = NextResponse.json({ ok: true, username: user.username });
  res.cookies.set(COOKIE, await signSession(user.username), { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 12 * 3600 });
  return res;
});
