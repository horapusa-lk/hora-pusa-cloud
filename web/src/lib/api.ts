import { NextResponse } from 'next/server';
import { HttpError } from './authz';
import { PveError } from './pve';

export const ok = (data: unknown, init?: ResponseInit) => NextResponse.json(data, init);
export function fail(e: unknown) {
  const status = e instanceof PveError || e instanceof HttpError ? e.status : 500;
  const message = e instanceof Error ? e.message : String(e);
  return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 500 });
}
export async function guard(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    return fail(e);
  }
}
