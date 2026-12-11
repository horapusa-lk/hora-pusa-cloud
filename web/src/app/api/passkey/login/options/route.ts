import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/api';
import { rp, saveChallenge, WA_COOKIE } from '@/lib/webauthn';

export const dynamic = 'force-dynamic';
/** Public: discoverable-credential (username-less) sign-in. */
export const POST = (req: NextRequest) => guard(async () => {
  const opts = await generateAuthenticationOptions({ rpID: rp(req).rpID, userVerification: 'preferred' });
  const res = NextResponse.json(opts);
  res.cookies.set(WA_COOKIE, saveChallenge(opts.challenge), { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/api/passkey', maxAge: 300 });
  return res;
});
