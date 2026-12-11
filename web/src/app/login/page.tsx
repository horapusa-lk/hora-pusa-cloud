'use client';
import { startAuthentication } from '@simplewebauthn/browser';
import { Fingerprint, Lock } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/client';
import { Btn, ErrorBox } from '@/components/ui';

export default function Login() {
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pk, setPk] = useState(false);
  async function passkey() {
    setPk(true); setErr(null);
    try {
      const optionsJSON = await api('/api/passkey/login/options', { method: 'POST' });
      const response = await startAuthentication({ optionsJSON });
      await api('/api/passkey/login/verify', { method: 'POST', body: { response } });
      location.href = '/';
    } catch (e: any) { setErr(e?.name === 'NotAllowedError' ? 'Passkey sign-in was cancelled' : e.message); setPk(false); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await api('/api/auth/login', { method: 'POST', body: { username, password } }); location.href = '/'; }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600 text-white"><Lock className="h-5 w-5" /></div>
          <div><h1 className="text-lg font-semibold">Hora Pusa Cloud</h1><p className="text-xs text-slate-500">Sign in to manage your server</p></div>
        </div>
        <div><label className="label">Username</label><input className="input" autoFocus autoComplete="username" value={username} onChange={(e) => setU(e.target.value)} /></div>
        <div><label className="label">Password</label><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} /></div>
        <ErrorBox error={err} />
        <Btn variant="primary" className="w-full" busy={busy} type="submit">Sign in</Btn>
        <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />or<span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" /></div>
        <Btn className="w-full" busy={pk} type="button" onClick={passkey}><Fingerprint className="h-4 w-4" />Sign in with a passkey</Btn>
      </form>
    </main>
  );
}
