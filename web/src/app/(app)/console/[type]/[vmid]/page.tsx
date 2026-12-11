'use client';
import { Maximize2, Power, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Btn, PageHeader } from '@/components/ui';
import { api } from '@/lib/client';

export default function ConsolePage() {
  const { type, vmid } = useParams<{ type: string; vmid: string }>();
  const box = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<any>(null);
  const [state, setState] = useState('connecting');
  const [err, setErr] = useState('');

  const connect = useCallback(async () => {
    setState('connecting'); setErr('');
    try {
      rfbRef.current?.disconnect();
      const s = await api<{ ticket: string; port: string; consolePort: number }>('/api/console', { method: 'POST', body: { type, vmid } });
      const RFB = (await import(/* webpackIgnore: true */ '/novnc/core/rfb.js' as string)).default;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${location.host}/console?type=${type}&vmid=${vmid}&port=${s.port}&ticket=${encodeURIComponent(s.ticket)}`;
      if (box.current) box.current.innerHTML = '';
      const rfb = new RFB(box.current, url, { credentials: { password: s.ticket }, wsProtocols: ['binary'] });
      rfb.scaleViewport = true; rfb.resizeSession = false; rfb.background = '#000';
      rfb.addEventListener('connect', () => setState('connected'));
      rfb.addEventListener('disconnect', (e: any) => { setState('disconnected'); if (!e.detail?.clean) setErr('Connection closed. Is the guest running?'); });
      rfb.addEventListener('securityfailure', (e: any) => setErr(`Security failure: ${e.detail?.reason || ''}`));
      rfbRef.current = rfb;
    } catch (e: any) { setState('disconnected'); setErr(e.message); }
  }, [type, vmid]);

  useEffect(() => { connect(); return () => rfbRef.current?.disconnect(); }, [connect]);

  return (
    <>
      <PageHeader title={`Console – ${type === 'lxc' ? 'container' : 'VM'} ${vmid}`} sub={<Link href={`/guests/${type}/${vmid}`} className="hover:underline">← back to guest</Link>} actions={<>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${state === 'connected' ? 'bg-emerald-100 text-emerald-700' : state === 'connecting' ? 'bg-sky-100 text-sky-700' : 'bg-red-100 text-red-700'}`}>{state}</span>
        <Btn onClick={() => rfbRef.current?.sendCtrlAltDel()} disabled={state !== 'connected'}><Power className="h-4 w-4" />Ctrl+Alt+Del</Btn>
        <Btn onClick={() => box.current?.requestFullscreen?.()}><Maximize2 className="h-4 w-4" />Fullscreen</Btn>
        <Btn onClick={connect}><RefreshCw className="h-4 w-4" />Reconnect</Btn>
      </>} />
      {err && <p className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      <div ref={box} className="h-[75vh] w-full overflow-hidden rounded-xl bg-black shadow-lg" />
    </>
  );
}
