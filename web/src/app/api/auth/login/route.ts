import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, signSession } from '@/lib/session';
import { audit, authenticate } from '@/lib/users';

export const dynamic = 'force-dynamic';
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: NextRequest) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local';
  const rec = attempts.get(ip);
  if (rec && rec.until > Date.now() && rec.n >= 5) return NextResponse.json({ error: 'Too many attempts, try again in a minute' }, { status: 429 });
  const { username, password } = await req.json().catch(() => ({}));
  const p = typeof username === 'string' && typeof password === 'string' ? authenticate(username.trim(), password) : null;
  if (!p) {
    attempts.set(ip, { n: (rec && rec.until > Date.now() ? rec.n : 0) + 1, until: Date.now() + 60_000 });
    audit(String(username || '?').slice(0, 40), 'LOGIN FAILED', ip);
    return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
  }
  attempts.delete(ip);
  audit(p.username, 'login', ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await signSession(p.username), { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 12 * 3600 });
  return res;
}
