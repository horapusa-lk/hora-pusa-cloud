'use client';
import { Trash2, Zap } from 'lucide-react';
import { useState } from 'react';
import { api, pve, useApi, useInfo } from '@/lib/client';
import { CATALOG, CloudOS, WinOS } from '@/lib/catalog';
import { Badge, Btn, Card, confirmAction, Notice, Progress, useAction } from './ui';
import Logo from './Logo';

/** Shows the ready-made Linux templates (one per distro, newest version only); build or delete them. */
export default function FastTemplates() {
  const { data: info } = useInfo();
  const { data: tpls, mutate } = useApi<{ osId: string; vmid: number; node: string; sizeGb: number }[]>('/api/fast-templates', 15000);
  const { run, busy, error, msg } = useAction();
  const [job, setJob] = useState<{ os: string; steps: string[]; percent?: number } | null>(null);
  const oses = CATALOG.filter((o): o is CloudOS | WinOS => (o.mode === 'cloud' && !!(o as CloudOS).latest) || (o.mode === 'windows' && !!(o as WinOS).fast));
  const iconOf = (id: string) => (id.startsWith('win') ? 'windows' : id.startsWith('ubuntu') ? 'ubuntu' : id.startsWith('debian') ? 'debian' : id.startsWith('rocky') ? 'rocky' : id.startsWith('alma') ? 'alma' : id.startsWith('fedora') ? 'fedora' : id.startsWith('centos') ? 'centos' : 'arch');

  const build = (os: CloudOS | WinOS) => run('b' + os.id, async () => {
    const { jobId } = await api('/api/fast-templates', { method: 'POST', body: { osId: os.id } });
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000));
      const j = await api<any>(`/api/wizard?job=${jobId}`);
      setJob({ os: os.id, steps: j.steps, percent: j.progress?.percent });
      if (j.status === 'error') throw new Error(j.error);
      if (j.status === 'done') break;
    }
    setJob(null); mutate();
  }, `Template for ${os.id} is ready`);

  return (
    <Card title={<span className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" />Fast templates (Linux newest versions + Windows)</span>} className="mt-4">
      <p className="mb-3 text-xs text-slate-500">One ready-made template per distro. New VMs are cloned from it and are usable in about 30 seconds (Linux) or a few minutes (Windows, instead of ~20). Linux templates take 1–3 GB, Windows ones about 15 GB; building a Windows template takes 20–25 minutes. Built automatically the first time you create that OS; you can also build or remove them here.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {oses.map((os) => {
          const t = tpls?.find((x) => x.osId === os.id);
          return (
            <div key={os.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <Logo name={iconOf(os.id)} size={36} color={undefined} />
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{os.id.replace(/-/g, ' ')} <span className="text-slate-400">· {os.label}</span></div>
                <div className="text-xs text-slate-500">{t ? <Badge tone="green">ready · VM {t.vmid}</Badge> : <Badge>not built</Badge>}</div></div>
              {t
                ? <Btn size="sm" variant="danger" onClick={() => run('d' + os.id, async () => { if (!confirmAction(`Delete the ${os.id} template? Existing linked clones must be removed first.`)) return; await pve('DELETE', `/nodes/${t.node}/qemu/${t.vmid}?purge=1&destroy-unreferenced-disks=1`); setTimeout(() => mutate(), 2500); }, 'Template deleted')}><Trash2 className="h-3.5 w-3.5" /></Btn>
                : <Btn size="sm" busy={busy === 'b' + os.id} disabled={!!busy} onClick={() => build(os)}>Build now</Btn>}
            </div>
          );
        })}
      </div>
      {job && <div className="mt-3 space-y-1 text-sm"><div className="font-medium">Building {job.os}…</div>{job.steps.map((s, i) => <div key={i} className="text-xs text-slate-500">• {s}</div>)}{job.percent !== undefined && <Progress value={job.percent} />}</div>}
      <div className="mt-3"><Notice error={error} msg={msg} /></div>
    </Card>
  );
}
