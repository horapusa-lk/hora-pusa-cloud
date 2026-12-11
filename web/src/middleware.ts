import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, verifySession } from '@/lib/session';

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === '/login' || pathname === '/api/auth/login' || pathname === '/api/health' || pathname.startsWith('/api/passkey/login/')) return NextResponse.next();
  const user = await verifySession(req.cookies.get(COOKIE)?.value);
  if (user) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // behind the gateway / Cloudflare the app sees an internal address, so build the redirect from the public Host header
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0] || (/^(localhost|127\.|\[::1\])/.test(host) ? 'http' : 'https');
  return NextResponse.redirect(`${proto}://${host}/login`);
}

export const config = { matcher: ['/((?!_next/|favicon.ico|icon.svg|manifest.webmanifest|sw.js|offline.html|icons/).*)'] };
