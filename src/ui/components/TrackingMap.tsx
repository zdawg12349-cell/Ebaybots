import { useMemo } from 'react';
import { WORLD_LAND, US_NATION, US_STATE_BORDERS } from '../../shipping/geoData';
import { packagePosition, type RoutePlan } from '../../shipping/route';
import { CITIES } from '../../bots/locations';
import { kmLabel } from '../format';

const W = 800;
const H = 380;

type Pt = { x: number; y: number };

function bezier(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** Animated tracking map: real coastlines and state borders, the route arc, and the package. */
export function TrackingMap({ plan, now, delivered, failed }: { plan: RoutePlan; now: number; delivered: boolean; failed?: boolean }) {
  const view = useMemo(() => {
    const pts = plan.stops.map((s) => s.place);
    let lonMin = Math.min(...pts.map((p) => p.lon));
    let lonMax = Math.max(...pts.map((p) => p.lon));
    let latMin = Math.min(...pts.map((p) => p.lat));
    let latMax = Math.max(...pts.map((p) => p.lat));
    const midLat = (latMin + latMax) / 2;
    const kx = Math.cos((midLat * Math.PI) / 180);
    // pad and enforce a minimum span so short hops still show some geography
    let spanLon = Math.max(lonMax - lonMin, 9) * 1.35;
    let spanLat = Math.max(latMax - latMin, 5) * 1.5;
    const cLon = (lonMin + lonMax) / 2;
    const cLat = (latMin + latMax) / 2;
    // match the viewBox aspect
    const aspect = W / H;
    if ((spanLon * kx) / spanLat > aspect) spanLat = (spanLon * kx) / aspect;
    else spanLon = (spanLat * aspect) / kx;
    lonMin = cLon - spanLon / 2;
    lonMax = cLon + spanLon / 2;
    latMin = cLat - spanLat / 2;
    latMax = cLat + spanLat / 2;
    const s = W / (spanLon * kx);
    const proj = (p: { lat: number; lon: number }): Pt => ({ x: (p.lon - lonMin) * kx * s, y: (latMax - p.lat) * s });
    const transform = `matrix(${kx * s},0,0,${-s},${-lonMin * kx * s},${latMax * s})`;
    const stops = plan.stops.map((st) => ({ ...st, pt: proj(st.place) }));
    const segs = stops.slice(1).map((b, i) => {
      const a = stops[i].pt;
      const dx = b.pt.x - a.x;
      const dy = b.pt.y - a.y;
      const len = Math.hypot(dx, dy);
      const c = { x: (a.x + b.pt.x) / 2 + (dy / (len || 1)) * len * 0.2, y: (a.y + b.pt.y) / 2 - (Math.abs(dx) / (len || 1)) * len * 0.2 };
      return { a, b: b.pt, c };
    });
    // background towns, culled so labels never collide with each other or the route labels
    const placed: Pt[] = stops.map((st) => st.pt);
    const towns: { name: string; pt: Pt }[] = [];
    for (const c of [...CITIES].sort((a, b) => b.w - a.w)) {
      if (c.lon <= lonMin || c.lon >= lonMax || c.lat <= latMin || c.lat >= latMax) continue;
      const pt = proj(c);
      if (placed.some((q) => Math.abs(q.x - pt.x) < 80 && Math.abs(q.y - pt.y) < 22)) continue;
      placed.push(pt);
      towns.push({ name: c.name, pt });
      if (towns.length >= 14) break;
    }
    const showUS = lonMax > -130 && lonMin < -65 && latMax > 24 && latMin < 50;
    return { transform, stops, segs, towns, showUS, scale: s };
  }, [plan]);

  const pos = packagePosition(plan, now);
  const seg = view.segs[Math.min(pos.seg, view.segs.length - 1)];
  const marker = pos.atStop !== null ? view.stops[pos.atStop].pt : bezier(seg.a, seg.c, seg.b, pos.f);
  // traveled part of the current segment (de Casteljau split)
  const split = (() => {
    const { a, c } = seg;
    const t = pos.atStop !== null ? (pos.atStop > pos.seg ? 1 : 0) : pos.f;
    const c1 = { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t };
    return `M${a.x},${a.y} Q${c1.x},${c1.y} ${marker.x},${marker.y}`;
  })();
  const strokeW = 1 / view.scale;

  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-sky-50/70 dark:bg-slate-900">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Route map from ${plan.stops[0].label} to ${plan.stops[plan.stops.length - 1].label}`}>
        <defs>
          <filter id="tm-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        <g transform={view.transform}>
          <path d={WORLD_LAND} className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-700" strokeWidth={strokeW} strokeLinejoin="round" />
          {view.showUS && (
            <>
              <path d={US_NATION} className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-700" strokeWidth={strokeW} strokeLinejoin="round" />
              <path d={US_STATE_BORDERS} fill="none" className="stroke-slate-200 dark:stroke-slate-700/70" strokeWidth={strokeW * 0.9} />
            </>
          )}
        </g>
        {view.towns.map((t) => (
          <g key={t.name} className="fill-slate-400 dark:fill-slate-500">
            <circle cx={t.pt.x} cy={t.pt.y} r={2} />
            <text x={t.pt.x + 5} y={t.pt.y + 3} fontSize={9} className="fill-slate-400 dark:fill-slate-500">
              {t.name}
            </text>
          </g>
        ))}
        {/* full route, dashed */}
        {view.segs.map((s, i) => (
          <path
            key={i}
            d={`M${s.a.x},${s.a.y} Q${s.c.x},${s.c.y} ${s.b.x},${s.b.y}`}
            fill="none"
            strokeWidth={2.5}
            strokeDasharray="6 6"
            strokeLinecap="round"
            className="stroke-slate-400/70 dark:stroke-slate-500"
          />
        ))}
        {/* traveled route, solid */}
        {view.segs.slice(0, pos.seg).map((s, i) => (
          <path key={i} d={`M${s.a.x},${s.a.y} Q${s.c.x},${s.c.y} ${s.b.x},${s.b.y}`} fill="none" strokeWidth={3.5} strokeLinecap="round" className={failed ? 'stroke-bb-red' : 'stroke-bb-teal'} />
        ))}
        <path d={split} fill="none" strokeWidth={3.5} strokeLinecap="round" className={failed ? 'stroke-bb-red' : 'stroke-bb-teal'} />
        {view.stops.map((s, i) => {
          const label = s.kind === 'origin' ? `From ${s.label}` : s.kind === 'dest' ? `To ${s.label}` : s.label;
          const right = s.pt.x < W * 0.7;
          return (
            <g key={i}>
              <circle
                cx={s.pt.x}
                cy={s.pt.y}
                r={s.kind === 'dest' || s.kind === 'origin' ? 6 : 5}
                className={s.kind === 'auth' ? 'fill-amber-500' : s.kind === 'hub' ? 'fill-slate-500' : 'fill-bb-ink dark:fill-white'}
                stroke="white"
                strokeWidth={2}
              />
              <text
                x={s.pt.x + (right ? 10 : -10)}
                y={s.pt.y - 9}
                textAnchor={right ? 'start' : 'end'}
                fontSize={12}
                fontWeight={700}
                className="fill-fg"
                style={{ paintOrder: 'stroke', stroke: 'var(--color-surface, #fff)', strokeWidth: 4, strokeLinejoin: 'round' }}
              >
                {label}
              </text>
            </g>
          );
        })}
        {!delivered && !failed && (
          <g transform={`translate(${marker.x},${marker.y})`}>
            <circle r={16} className="fill-bb-teal/30 motion-safe:animate-ping" style={{ transformOrigin: 'center', transformBox: 'fill-box' }} />
            <circle r={11} className="fill-bb-teal" stroke="white" strokeWidth={2.5} />
            {/* little truck */}
            <path d="M-6,-3 h7 v6 h-7 z M1,-1 h3 l2,2 v2 h-5 z" fill="white" />
            <circle cx={-3.5} cy={4} r={1.4} fill="white" />
            <circle cx={3.5} cy={4} r={1.4} fill="white" />
          </g>
        )}
        {delivered && (
          <g transform={`translate(${marker.x},${marker.y})`}>
            <circle r={13} className="fill-bb-green" stroke="white" strokeWidth={2.5} />
            <path d="M-5,0 l3.5,3.5 l6.5,-7" fill="none" stroke="white" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs text-fg-3">
        <span>Route: {plan.stops.map((s) => s.label).join(' → ')}</span>
        <span>{kmLabel(plan.km)}</span>
      </figcaption>
    </figure>
  );
}
