'use client';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export type Series = { key: string; label: string; color: string };
const fmtT = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function Chart({ data, series, format, height = 180, domain }: { data: any[]; series: Series[]; format: (v: number) => string; height?: number; domain?: [number | 'auto', number | 'auto'] }) {
  return (
    <div style={{ height }} className="w-full text-xs">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={s.color} stopOpacity={0.35} />
                <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.1} />
          <XAxis dataKey="time" tickFormatter={fmtT} stroke="currentColor" strokeOpacity={0.4} tick={{ fill: 'currentColor', fillOpacity: 0.6 }} minTickGap={40} />
          <YAxis tickFormatter={format} stroke="currentColor" strokeOpacity={0.4} tick={{ fill: 'currentColor', fillOpacity: 0.6 }} width={58} domain={domain || [0, 'auto']} />
          <Tooltip
            labelFormatter={(t) => new Date(Number(t) * 1000).toLocaleString()}
            formatter={(v: any, n: any) => [format(Number(v)), series.find((s) => s.key === n)?.label || n]}
            contentStyle={{ background: 'rgba(15,23,42,.95)', border: '1px solid #334155', borderRadius: 8, color: '#e2e8f0', fontSize: 12 }}
          />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} dot={false} isAnimationActive={false} connectNulls />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
