import net from 'node:net';
import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { need } from '@/lib/authz';
import { getGroup } from '@/lib/ilocache';
import { PVE_HOST } from '@/lib/pve';

export const dynamic = 'force-dynamic';

const tcp = (host: string, port: number, ms = 3000) =>
  new Promise<boolean>((resolve) => {
    const s = net.connect({ host, port, timeout: ms });
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('timeout', () => { s.destroy(); resolve(false); });
    s.once('error', () => resolve(false));
  });

/** Fast reachability check for the dashboard banner: iLO (RIBCL) and Proxmox (TCP 8006). */
export const GET = (req: NextRequest) =>
  guard(async () => {
    await need(req);
    const t0 = Date.now();
    const iloConfigured = !!process.env.ILO_HOST;
    const [pve, ilo] = await Promise.all([
      tcp(PVE_HOST, Number(process.env.PVE_PORT || 8006)),
      !iloConfigured ? Promise.resolve({ ok: true, power: undefined as string | undefined, error: '', disabled: true }) : getGroup('overview', { timeout: 10_000 })
        .then((r) => ({ disabled: false, ok: r.value.ok, power: r.value.data?.GET_HOST_POWER?.HOST_POWER as string | undefined, error: r.value.errors.join(' ') }))
        .catch((e) => ({ disabled: false, ok: false, power: undefined, error: e instanceof Error ? e.message : String(e) })),
    ]);
    return ok({ pve, ilo, ms: Date.now() - t0, host: process.env.ILO_HOST });
  });
