import { Agent, fetch as ufetch } from 'undici';

const agent = new Agent({ connect: { rejectUnauthorized: false }, headersTimeout: 60_000 });

export const PVE_HOST = process.env.PVE_HOST || '';
const PORT = process.env.PVE_PORT || '8006';

export class PveError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function toForm(params?: Record<string, unknown>) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) { v.forEach((x) => body.append(k, String(x))); continue; }
    body.append(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  return body;
}

export async function pve<T = any>(method: string, path: string, params?: Record<string, unknown>): Promise<T> {
  if (!PVE_HOST) throw new PveError('PVE_HOST is not configured', 500);
  const url = new URL(`https://${PVE_HOST}:${PORT}/api2/json${path}`);
  const headers: Record<string, string> = { Authorization: `PVEAPIToken=${process.env.PVE_TOKEN_ID}=${process.env.PVE_TOKEN_SECRET}` };
  let body: URLSearchParams | undefined;
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'DELETE') {
    for (const [k, v] of toForm(params)) url.searchParams.append(k, v);
  } else {
    body = toForm(params);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const res = await ufetch(url, { method: m, headers, body: body?.toString(), dispatcher: agent });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    const detail = json?.errors ? Object.entries(json.errors).map(([k, v]) => `${k}: ${v}`).join('; ') : '';
    throw new PveError(`${res.status} ${res.statusText}${detail ? ' – ' + detail : ''}`, res.status);
  }
  return (json ? json.data : null) as T;
}

let nodeCache: string | undefined;
export async function getNode(): Promise<string> {
  if (process.env.PVE_NODE) return process.env.PVE_NODE;
  if (nodeCache) return nodeCache;
  const nodes = await pve<{ node: string }[]>('GET', '/nodes');
  nodeCache = nodes[0].node;
  return nodeCache;
}

export async function waitTask(node: string, upid: string, timeoutMs = 120_000) {
  const start = Date.now();
  for (;;) {
    const s = await pve<{ status: string; exitstatus?: string }>('GET', `/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`);
    if (s.status === 'stopped') {
      if (s.exitstatus !== 'OK') throw new Error(`Task failed: ${s.exitstatus}`);
      return;
    }
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for task');
    await new Promise((r) => setTimeout(r, 1500));
  }
}
