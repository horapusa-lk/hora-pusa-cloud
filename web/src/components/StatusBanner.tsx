'use client';
import { AlertTriangle, Power, RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { api, useApi } from '@/lib/client';

type Status = { pve: boolean; ilo: { ok: boolean; power?: string; error?: string; disabled?: boolean }; host?: string };

/** Global banner: shows when the iLO (and therefore usually the whole server) cannot be reached. */
export default function StatusBanner() {
  const { data, mutate, isValidating } = useApi<Status>('/api/status', 30000);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const retry = () => mutate();
  const powerOn = async () => {
    setBusy(true);
    try { await api('/api/ilo', { method: 'POST', body: { action: 'powerOn' } }); setTimeout(() => mutate(), 4000); } finally { setBusy(false); }
  };
  let tone = '', icon = <WifiOff className="h-5 w-5" />, title = '', text = '', action: React.ReactNode = null;
  if (data.ilo.disabled) {
    if (data.pve) return null;
    tone = 'from-red-600 to-rose-700'; title = 'Proxmox is not responding';
    text = 'The Proxmox API does not answer. The server may be off, rebooting or unreachable from this app.';
  } else if (!data.ilo.ok && !data.pve) {
    tone = 'from-red-600 to-rose-700'; title = 'iLO is not reachable — the entire server appears to be offline';
    text = `Neither the iLO (${data.host}) nor Proxmox answers. The server is probably powered off, unplugged or off the network.`;
  } else if (!data.ilo.ok) {
    tone = 'from-amber-500 to-orange-600'; icon = <AlertTriangle className="h-5 w-5" />; title = 'iLO is not reachable';
    text = `Proxmox is up, but the iLO (${data.host}) is not answering${data.ilo.error ? ': ' + data.ilo.error : ''}. Hardware monitoring and remote power control are unavailable.`;
  } else if (data.ilo.power && data.ilo.power !== 'ON') {
    tone = 'from-slate-600 to-slate-800'; icon = <Power className="h-5 w-5" />; title = 'Server is powered off';
    text = 'The iLO is reachable but the host is off, so Proxmox is down.';
    action = <button onClick={powerOn} disabled={busy} className="rounded-lg bg-white/20 px-3 py-1.5 text-sm font-semibold hover:bg-white/30">{busy ? 'Sending…' : 'Power on now'}</button>;
  } else if (!data.pve) {
    tone = 'from-orange-500 to-red-600'; icon = <AlertTriangle className="h-5 w-5" />; title = 'Proxmox is not responding';
    text = 'The server is powered on (iLO says so) but the Proxmox API does not answer – it may still be booting or has crashed.';
  } else return null;
  return (
    <div className={`flex flex-wrap items-center gap-3 bg-gradient-to-r px-4 py-3 text-white shadow ${tone}`}>
      {icon}
      <div className="min-w-0 flex-1"><div className="font-semibold">{title}</div><div className="text-sm text-white/85">{text}</div></div>
      {action}
      <button onClick={retry} className="flex items-center gap-1.5 rounded-lg bg-white/20 px-3 py-1.5 text-sm font-medium hover:bg-white/30"><RefreshCw className={`h-4 w-4 ${isValidating ? 'animate-spin' : ''}`} />Retry</button>
    </div>
  );
}
