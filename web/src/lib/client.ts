'use client';
import useSWR, { SWRConfiguration } from 'swr';

export class ApiError extends Error {}

export async function api<T = any>(url: string, opts?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: opts?.method || 'GET',
    headers: opts?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts?.body ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 401 && typeof window !== 'undefined' && !location.pathname.startsWith('/login')) location.href = '/login';
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error || `HTTP ${res.status}`);
  return json as T;
}

/** Proxmox API through the authenticated proxy: pve('GET', '/nodes') */
export const pve = async <T = any>(method: string, path: string, body?: Record<string, unknown>): Promise<T> => {
  const r = await api<{ data: T }>(`/api/pve${path}`, { method, body });
  return r.data;
};

export function usePve<T = any>(path: string | null, refreshMs = 0, cfg?: SWRConfiguration) {
  return useSWR<T>(path ? `pve:${path}` : null, () => pve<T>('GET', path!), { refreshInterval: refreshMs, revalidateOnFocus: false, ...cfg });
}
export function useApi<T = any>(url: string | null, refreshMs = 0, cfg?: SWRConfiguration) {
  return useSWR<T>(url, (u: string) => api<T>(u), { refreshInterval: refreshMs, revalidateOnFocus: false, ...cfg });
}
export const useInfo = () => useApi<{ node: string; pveHost: string; iloHost: string; iloUser: string; user: string }>('/api/info');

export const fmtBytes = (n?: number, digits = 1) => {
  if (n === undefined || n === null || isNaN(n)) return '–';
  const u = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i === 0 ? 0 : digits)} ${u[i]}`;
};
export const fmtUptime = (s?: number) => {
  if (!s) return '–';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
export const fmtTime = (t?: number) => (t ? new Date(t * 1000).toLocaleString() : '–');
export const pct = (a?: number, b?: number) => (a && b ? Math.round((a / b) * 100) : 0);

/** In-app noVNC console (no second Proxmox login or certificate prompt needed). */
export const consoleUrl = (_host: string, g: { type: string; vmid: number; node?: string; name?: string }) => `/console/${g.type}/${g.vmid}`;
