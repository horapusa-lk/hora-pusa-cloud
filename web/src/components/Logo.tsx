import { ICONS } from '@/lib/icons';

/** Brand mark on a tinted tile. Falls back to a generic Linux mark. */
export default function Logo({ name, size = 40, color, plain }: { name: string; size?: number; color?: string; plain?: boolean }) {
  const ic = ICONS[name] || ICONS.linux;
  const c = color || `#${ic.hex}`;
  const svg = (
    <svg viewBox="0 0 24 24" width={plain ? size : size * 0.58} height={plain ? size : size * 0.58} fill={plain ? c : '#fff'} aria-hidden>
      <path d={ic.path} />
    </svg>
  );
  if (plain) return svg;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-xl shadow-md" style={{ width: size, height: size, background: `linear-gradient(135deg, ${c}, ${c}cc)` }}>
      {svg}
    </span>
  );
}
