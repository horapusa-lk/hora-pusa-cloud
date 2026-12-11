import { SignJWT, jwtVerify } from 'jose';

export const COOKIE = 'pm_session';
// In production SESSION_SECRET is mandatory (checked at start-up, see instrumentation.ts); the fallback only exists for `next dev`.
const key = () => new TextEncoder().encode(process.env.SESSION_SECRET || 'insecure-dev-secret-change-me');

export async function signSession(user: string, hours = 12) {
  return new SignJWT({ user }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${hours}h`).sign(key());
}
export async function verifySession(token?: string): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return String(payload.user);
  } catch {
    return null;
  }
}
