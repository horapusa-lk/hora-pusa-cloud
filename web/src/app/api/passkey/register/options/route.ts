import { generateRegistrationOptions } from '@simplewebauthn/server';
import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/api';
import { need } from '@/lib/authz';
import { passkeyRecords } from '@/lib/users';
import { fromB64u, rp, saveChallenge, WA_COOKIE } from '@/lib/webauthn';

export const dynamic = 'force-dynamic';
export const POST = (req: NextRequest) => guard(async () => {
  const me = await need(req);
  const { rpName, rpID } = rp(req);
  const opts = await generateRegistrationOptions({
    rpName, rpID, userName: me.username, userDisplayName: me.username, userID: new TextEncoder().encode(me.username), attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    excludeCredentials: passkeyRecords(me.username).map((k) => ({ id: k.id, transports: k.transports as any })),
  });
  const res = NextResponse.json(opts);
  res.cookies.set(WA_COOKIE, saveChallenge(opts.challenge, me.username), { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/api/passkey', maxAge: 300 });
  return res;
});
