import { useId, useMemo, useRef, useState } from 'react';
import { cx, dateTime, money } from '../format';

/**
 * Single-series area/line chart with a crosshair tooltip and keyboard navigation.
 * One series → no legend (the card title names it). Text stays in text inks.
 */
export function MiniChart({
  data,
  height = 200,
  label,
  format = money,
  className,
  stepped = false,
}: {
  data: { t: number; v: number }[];
  height?: number;
  label: string;
  format?: (v: number) => string;
  className?: string;
  stepped?: boolean;
}) {
  const W = 640;
  const H = height;
  const pad = { l: 72, r: 14, t: 12, b: 26 };
  const gid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const m = useMemo(() => {
    if (data.length < 2) return null;
    const t0 = data[0].t;
    const t1 = data[data.length - 1].t;
    const dMin = Math.min(...data.map((d) => d.v));
    const dMax = Math.max(...data.map((d) => d.v));
    let lo = dMin;
    let hi = dMax;
    if (hi - lo < 1) {
      hi += 1;
      lo -= 1;
    }
    const span0 = hi - lo;
    lo -= span0 * 0.08;
    hi += span0 * 0.08;
    // never invent negative values for a series that never goes below zero
    if (dMin >= 0) lo = Math.max(0, lo);
    // snap the axis to round numbers so tick labels read cleanly
    const raw = (hi - lo) / 4;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((st) => (hi - lo) / st <= 4.5) ?? 10 * mag;
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
    let d = '';
    data.forEach((p, i) => {
      if (i === 0) d += `M${x(p.t)},${y(p.v)}`;
      else if (stepped) d += `H${x(p.t)}V${y(p.v)}`;
      else d += `L${x(p.t)},${y(p.v)}`;
    });
    const area = `${d}V${H - pad.b}H${x(t0)}Z`;
    const ticks: number[] = [];
    for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.round(v * 100) / 100);
    return { x, y, d, area, ticks, t0, t1 };
  }, [data, H, stepped]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!m)
    return (
      <div className={cx('grid place-items-center rounded-xl bg-surface-2 text-sm text-fg-3', className)} style={{ height }}>
        Not enough history yet
      </div>
    );
  const h = hover !== null ? data[hover] : null;
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    let bd = Infinity;
    data.forEach((p, i) => {
      const dd = Math.abs(m.x(p.t) - px);
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    setHover(best);
  };
  return (
    <div className={cx('relative', className)}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-bb-teal"
        role="img"
        aria-label={`${label}: from ${format(data[0].v)} to ${format(data[data.length - 1].v)}`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setHover((hh) => Math.max(0, (hh ?? data.length) - 1));
          if (e.key === 'ArrowRight') setHover((hh) => Math.min(data.length - 1, (hh ?? -1) + 1));
          if (e.key === 'Escape') setHover(null);
        }}
      >
        <defs>
          <linearGradient id={`g${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--viz-1)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--viz-1)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {m.ticks.map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={m.y(v)} y2={m.y(v)} stroke="var(--viz-grid)" strokeWidth={1} />
            <text x={pad.l - 8} y={m.y(v) + 4} textAnchor="end" fontSize={11} fill="var(--fg-3)">
              {format(v)}
            </text>
          </g>
        ))}
        <path d={m.area} fill={`url(#g${gid})`} />
        <path d={m.d} fill="none" stroke="var(--viz-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={m.x(data[data.length - 1].t)} cy={m.y(data[data.length - 1].v)} r={4} fill="var(--viz-1)" stroke="var(--surface)" strokeWidth={2} />
        {h && (
          <g pointerEvents="none">
            <line x1={m.x(h.t)} x2={m.x(h.t)} y1={pad.t} y2={H - pad.b} stroke="var(--fg-3)" strokeDasharray="3 3" />
            <circle cx={m.x(h.t)} cy={m.y(h.v)} r={5} fill="var(--viz-1)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lg"
          style={{ left: `clamp(0px, calc(${(m.x(h.t) / W) * 100}% - 70px), calc(100% - 150px))` }}
        >
          <div className="font-bold tabular-nums text-fg">{format(h.v)}</div>
          <div className="text-fg-3">{dateTime(h.t)}</div>
        </div>
      )}
    </div>
  );
}
