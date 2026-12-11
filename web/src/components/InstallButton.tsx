'use client';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';

/** "Install app" – shown when the browser offers PWA installation (beforeinstallprompt). */
export default function InstallButton() {
  const [evt, setEvt] = useState<any>(null);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvt(e); };
    window.addEventListener('beforeinstallprompt', h);
    window.addEventListener('appinstalled', () => setEvt(null));
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (evt) return <button className="btn btn-primary" onClick={async () => { evt.prompt(); await evt.userChoice; setEvt(null); }}><Download className="h-4 w-4" /><span className="hidden sm:inline">Install app</span></button>;
  if (ios) return <button className="btn" onClick={() => alert('On iPhone/iPad: tap the Share button, then "Add to Home Screen".')} title="Install"><Download className="h-4 w-4" /></button>;
  return null;
}
