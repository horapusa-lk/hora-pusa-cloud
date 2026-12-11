import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';

/** Relying-party identity derived from the public host (Cloudflare / localhost); override with RP_ID / RP_ORIGIN. */
export function rp(req: NextRequest) {
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0] || (/^(localhost|127\.|\[::1\])/.test(host) ? 'http' : 'https');
  return { rpName: 'Hora Pusa Cloud', rpID: process.env.RP_ID || host.replace(/:\d+$/, ''), origin: process.env.RP_ORIGIN || `${proto}://${host}` };
}

const challenges = new Map<string, { challenge: string; user?: string; exp: number }>();
export const WA_COOKIE = 'pm_wa';
export function saveChallenge(challenge: string, user?: string) {
  const id = randomBytes(16).toString('hex');
  for (const [k, v] of challenges) if (v.exp < Date.now()) challenges.delete(k);
  challenges.set(id, { challenge, user, exp: Date.now() + 5 * 60_000 });
  return id;
}
export function takeChallenge(id?: string) {
  if (!id) return null;
  const c = challenges.get(id);
  challenges.delete(id);
  return c && c.exp > Date.now() ? c : null;
}
export const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
export const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));
