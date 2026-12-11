'use client';
import { useApi } from '@/lib/client';

type Q = { limits: { vms?: number; cores?: number; memGb?: number; diskGb?: number }; usage: { vms: number; cores: number; memGb: number; diskGb: number } };
const ROWS: [keyof Q['limits'], string, string][] = [['vms', 'VMs', ''], ['cores', 'CPU cores', ''], ['memGb', 'Memory', ' GB'], ['diskGb', 'Disk', ' GB']];

/** "You are using 3 of 5 VMs…" – only shown to admins who have limits. */
export default function QuotaBar() {
  const { data } = useApi<Q>('/api/quotas', 30000);
  if (!data || !Object.keys(data.limits).length) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-900">
      <span className="font-medium">Your limits</span>
      {ROWS.filter(([k]) => data.limits[k] !== undefined).map(([k, label, unit]) => {
        const used = data.usage[k], max = data.limits[k]!;
        const full = used >= max;
        return <span key={k} className={full ? 'font-semibold text-red-600' : 'text-slate-600 dark:text-slate-300'}>{label}: {+used.toFixed(1)}{unit} / {max}{unit}</span>;
      })}
    </div>
  );
}
