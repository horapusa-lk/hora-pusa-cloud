import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ALL_PERMS } from './perms';

const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'users.json');
export const SUPER = process.env.SUPER_USERNAME || process.env.APP_USERNAME || 'admin';

export type Passkey = { id: string; publicKey: string; counter: number; transports?: string[]; name: string; createdAt: number; lastUsed?: number };
export type AdminUser = { passkeys?: Passkey[]; username: string; passHash: string; perms: string[]; disabled?: boolean; createdAt: number; createdBy: string; lastLogin?: number };
type Store = { admins: AdminUser[]; superHash?: string; superKeys?: Passkey[] };

let cache: { mtime: number; data: Store } | null = null;
function load(): Store {
  try {
    const m = statSync(FILE).mtimeMs;
    if (cache && cache.mtime === m) return cache.data;
    const data = { admins: [], ...JSON.parse(readFileSync(FILE, 'utf8')) } as Store;
    cache = { mtime: m, data };
    return data;
  } catch { return { admins: [] }; }
}
function save(s: Store) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE + '.tmp', JSON.stringify(s, null, 1), { mode: 0o600 });
  renameSync(FILE + '.tmp', FILE);
  cache = null;
}

export const hash = (pw: string) => { const salt = randomBytes(16); return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 32).toString('hex')}`; };
export function verifyHash(pw: string, h: string) {
  const [, salt, key] = h.split('$');
  if (!salt || !key) return false;
  const k = scryptSync(pw, Buffer.from(salt, 'hex'), 32), want = Buffer.from(key, 'hex');
  return k.length === want.length && timingSafeEqual(k, want);
}
const safeEq = (a: string, b: string) => { const A = Buffer.from(a), B = Buffer.from(b); return A.length === B.length && timingSafeEqual(A, B); };

export type Principal = { username: string; role: 'super' | 'admin'; perms: string[] };

/** Checks credentials; the super admin's initial password comes from APP_PASSWORD until it is changed in the UI. */
export function authenticate(username: string, password: string): Principal | null {
  const s = load();
  if (safeEq(username.toLowerCase(), SUPER.toLowerCase())) {
    const ok = s.superHash ? verifyHash(password, s.superHash) : !!process.env.APP_PASSWORD && safeEq(password, process.env.APP_PASSWORD);
    return ok ? { username: SUPER, role: 'super', perms: ALL_PERMS } : null;
  }
  const a = s.admins.find((x) => x.username.toLowerCase() === username.toLowerCase());
  if (!a || a.disabled || !verifyHash(password, a.passHash)) return null;
  a.lastLogin = Date.now(); const st = load(); const i = st.admins.findIndex((x) => x.username === a.username); st.admins[i] = a; save(st);
  return { username: a.username, role: 'admin', perms: a.perms.filter((p) => ALL_PERMS.includes(p)) };
}

/** Current principal for a session user name (re-read on every request so revocation is immediate). */
export function principal(username: string): Principal | null {
  if (username.toLowerCase() === SUPER.toLowerCase()) return { username: SUPER, role: 'super', perms: ALL_PERMS };
  const a = load().admins.find((x) => x.username === username);
  return a && !a.disabled ? { username: a.username, role: 'admin', perms: a.perms.filter((p) => ALL_PERMS.includes(p)) } : null;
}

export const listAdmins = () => load().admins.map(({ passHash, ...r }) => r);
const nameOk = (u: string) => /^[a-z0-9][a-z0-9._-]{2,31}$/i.test(u) && u.toLowerCase() !== SUPER.toLowerCase();

export function createAdmin(by: string, username: string, password: string, perms: string[]) {
  if (!nameOk(username)) throw new Error('Username: 3–32 letters, digits, . _ - (and not the super admin name)');
  if (password.length < 10) throw new Error('Password must be at least 10 characters');
  const s = load();
  if (s.admins.some((a) => a.username.toLowerCase() === username.toLowerCase())) throw new Error('That username already exists');
  s.admins.push({ username, passHash: hash(password), perms: perms.filter((p) => ALL_PERMS.includes(p)), createdAt: Date.now(), createdBy: by });
  save(s);
}
export function updateAdmin(username: string, patch: { perms?: string[]; disabled?: boolean; password?: string }) {
  const s = load();
  const a = s.admins.find((x) => x.username === username);
  if (!a) throw new Error('No such admin');
  if (patch.perms) a.perms = patch.perms.filter((p) => ALL_PERMS.includes(p));
  if (patch.disabled !== undefined) a.disabled = patch.disabled;
  if (patch.password) { if (patch.password.length < 10) throw new Error('Password must be at least 10 characters'); a.passHash = hash(patch.password); }
  save(s);
}
export function deleteAdmin(username: string) { const s = load(); s.admins = s.admins.filter((x) => x.username !== username); save(s); }
export function changePassword(p: Principal, current: string, next: string) {
  if (next.length < 10) throw new Error('New password must be at least 10 characters');
  if (!authenticate(p.username, current)) throw new Error('Current password is wrong');
  const s = load();
  if (p.role === 'super') s.superHash = hash(next);
  else { const a = s.admins.find((x) => x.username === p.username)!; a.passHash = hash(next); }
  save(s);
}

export function audit(user: string, action: string, detail = '') {
  try { mkdirSync(DIR, { recursive: true }); appendFileSync(path.join(DIR, 'audit.log'), `${new Date().toISOString()}\t${user}\t${action}\t${detail}\n`); } catch {}
}
export function readAudit(limit = 200): string[] {
  try { return readFileSync(path.join(DIR, 'audit.log'), 'utf8').trim().split('\n').slice(-limit).reverse(); } catch { return []; }
}

// ---- passkeys (WebAuthn credentials), stored per user; the super admin's live at the top level ----
function keysOf(s: Store, username: string): Passkey[] | null {
  if (username.toLowerCase() === SUPER.toLowerCase()) return (s.superKeys ||= []);
  const a = s.admins.find((x) => x.username === username);
  return a ? (a.passkeys ||= []) : null;
}
export const listPasskeys = (username: string) => (keysOf(load(), username) || []).map(({ publicKey, ...r }) => r);
export const passkeyRecords = (username: string) => keysOf(load(), username) || [];
export function addPasskey(username: string, k: Passkey) { const s = load(); const l = keysOf(s, username); if (!l) throw new Error('No such user'); l.push(k); save(s); }
export function removePasskey(username: string, id: string) { const s = load(); const l = keysOf(s, username); if (!l) return; const i = l.findIndex((k) => k.id === id); if (i >= 0) l.splice(i, 1); save(s); }
export function touchPasskey(username: string, id: string, counter: number) { const s = load(); const k = keysOf(s, username)?.find((x) => x.id === id); if (k) { k.counter = counter; k.lastUsed = Date.now(); save(s); } }
export function findPasskeyOwner(id: string): string | null {
  const s = load();
  if (s.superKeys?.some((k) => k.id === id)) return SUPER;
  return s.admins.find((a) => a.passkeys?.some((k) => k.id === id))?.username || null;
}
