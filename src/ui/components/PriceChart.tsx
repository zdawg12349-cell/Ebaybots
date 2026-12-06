import { useEffect, useMemo, useRef, useState } from 'react';
import type { Condition, ItemType } from '../../catalog/types';
import { marketHistory, compStats, conditionGroup, type SaleEvent } from '../../pricing/history';
import { DAY } from '../../pricing/market';
import { useLive, liveSalesFor } from '../../store/live';
import { useNow } from '../../store/clock';
import { cx, money, dateShort } from '../format';

/*
 * Sold-price history: every completed sale as a dot, a daily (or weekly) average line,
 * and a low–high band. 90 days by default with 30d / 1y toggles, condition filters,
 * a crosshair tooltip, a table view, and live updates as bots trade.
 */

export type RangeKey = '30d' | '90d' | '1y';
export type CondFilter = 'all' | 'new' | 'used' | 'parts';
const RANGE_DAYS: Record<RangeKey, number> = { '30d': 30, '90d': 90, '1y': 365 };

interface Bucket {
  t: number;
  avg: number;
  low: number;
  high: number;
  n: number;
}

export function useSalesHistory(item: ItemType, range: RangeKey, cond: CondFilter) {
  const now = useNow(5000);
  const liveV = useLive((s) => s.version);
  return useMemo(() => {
    const from = now - RANGE_DAYS[range] * DAY;
    const base = marketHistory(item, from, now, now);
    const live = liveSalesFor(item.id, from, now);
    let all: SaleEvent[] = [...base, ...live].sort((a, b) => a.t - b.t);
    if (cond !== 'all') all = all.filter((s) => conditionGroup(s.cond) === cond);
    const bucketMs = range === '1y' ? 7 * DAY : DAY;
    const buckets: Bucket[] = [];
    const startB = Math.floor(from / bucketMs);
    const endB = Math.floor(now / bucketMs);
    const map = new Map<number, number[]>();
    for (const s of all) {
      const b = Math.floor(s.t / bucketMs);
      const arr = map.get(b);
      if (arr) arr.push(s.price);
      else map.set(b, [s.price]);
    }
    for (let b = startB; b <= endB; b++) {
      const arr = map.get(b);
      if (!arr?.length) continue;
      const sum = arr.reduce((x, y) => x + y, 0);
      buckets.push({ t: b * bucketMs + bucketMs / 2, avg: sum / arr.length, low: Math.min(...arr), high: Math.max(...arr), n: arr.length });
    }
    return { sales: all, buckets, stats: compStats(all), from, now };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, range, cond, Math.floor(now / 5000), liveV]);
}

export function condFilterFor(c: Condition): CondFilter {
  return conditionGroup(c);
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = Math.max(1e-6, hi - lo);
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

function tickLabel(v: number): string {
  if (v >= 10000) return `$${Math.round(v / 1000)}K`;
  if (v >= 1000) return `$${(v / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return v < 10 ? `$${v.toFixed(2).replace(/\.00$/, '')}` : `$${Math.round(v)}`;
}

export function PriceChart({
  item,
  defaultCond = 'all',
  listingPrice,
  height = 260,
  compact,
  range: rangeProp,
  cond: condProp,
  onRangeChange,
  onCondChange,
}: {
  item: ItemType;
  defaultCond?: CondFilter;
  listingPrice?: number;
  height?: number;
  compact?: boolean;
  /** optional controlled range/condition (e.g. shared with Product Research tiles) */
  range?: RangeKey;
  cond?: CondFilter;
  onRangeChange?: (r: RangeKey) => void;
  onCondChange?: (c: CondFilter) => void;
}) {
  const [rangeS, setRangeS] = useState<RangeKey>(rangeProp ?? '90d');
  const [condS, setCondS] = useState<CondFilter>(condProp ?? defaultCond);
  const range = rangeProp ?? rangeS;
  const cond = condProp ?? condS;
  const setRange = (r: RangeKey) => {
    setRangeS(r);
    onRangeChange?.(r);
  };
  const setCond = (c: CondFilter) => {
    setCondS(c);
    onCondChange?.(c);
  };
  const [showTable, setShowTable] = useState(false);
  const { sales, buckets, stats, from, now } = useSalesHistory(item, range, cond);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const prevCount = useRef(sales.length);
  const [pulse, setPulse] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // live update: flash the newest sale when one arrives
  useEffect(() => {
    if (sales.length > prevCount.current && sales.length) {
      setPulse(sales[sales.length - 1].t);
      const t = setTimeout(() => setPulse(null), 2400);
      prevCount.current = sales.length;
      return () => clearTimeout(t);
    }
    prevCount.current = sales.length;
  }, [sales]);

  const pad = { l: 52, r: listingPrice ? 16 : 12, t: 14, b: 26 };
  const W = width;
  const H = height;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const prices = sales.map((s) => s.price);
  let lo = prices.length ? Math.min(...prices) : 0;
  let hi = prices.length ? Math.max(...prices) : 1;
  if (listingPrice) {
    lo = Math.min(lo, listingPrice);
    hi = Math.max(hi, listingPrice);
  }
  const span = hi - lo || hi * 0.2 || 1;
  lo = Math.max(0, lo - span * 0.12);
  hi = hi + span * 0.12;
  const ticks = niceTicks(lo, hi, compact ? 3 : 4);
  lo = Math.min(lo, ticks[0] ?? lo);
  hi = Math.max(hi, ticks[ticks.length - 1] ?? hi);
  const x = (t: number) => pad.l + ((t - from) / (now - from)) * iw;
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;

  const linePath = buckets.map((b, i) => `${i ? 'L' : 'M'}${x(b.t).toFixed(1)},${y(b.avg).toFixed(1)}`).join('');
  const bandPath = buckets.length
    ? `M${buckets.map((b) => `${x(b.t).toFixed(1)},${y(b.high).toFixed(1)}`).join('L')}L${[...buckets]
        .reverse()
        .map((b) => `${x(b.t).toFixed(1)},${y(b.low).toFixed(1)}`)
        .join('L')}Z`
    : '';
  // thin out dots on long ranges
  const maxDots = compact ? 160 : 420;
  const step = Math.max(1, Math.ceil(sales.length / maxDots));
  const dots = sales.filter((_, i) => i % step === 0 || i === sales.length - 1);

  const xTicks = useMemo(() => {
    const n = compact ? 3 : width < 480 ? 3 : 5;
    return Array.from({ length: n }, (_, i) => from + ((now - from) * (i + 0.5)) / n);
  }, [from, now, width, compact]);

  const hb = hover !== null ? buckets[hover] : null;
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    if (!buckets.length) return;
    const rect = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const px = e.clientX - rect.left + pad.l;
    let best = 0;
    let bd = Infinity;
    buckets.forEach((b, i) => {
      const d = Math.abs(x(b.t) - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!buckets.length) return;
    if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? buckets.length) - 1));
    else if (e.key === 'ArrowRight') setHover((h) => Math.min(buckets.length - 1, (h ?? -1) + 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };

  const rangeLabel = range === '1y' ? 'past year' : `past ${RANGE_DAYS[range]} days`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-line p-0.5" role="group" aria-label="Time range">
          {(['30d', '90d', '1y'] as RangeKey[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              aria-pressed={range === r}
              className={cx('rounded-full px-3 py-1 text-xs font-semibold', range === r ? 'bg-bb-ink text-white dark:bg-white dark:text-bb-ink' : 'text-fg-2 hover:text-fg')}
            >
              {r === '1y' ? '1Y' : r.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="inline-flex flex-wrap gap-1" role="group" aria-label="Condition filter">
          {(['all', 'new', 'used', 'parts'] as CondFilter[]).map((c) => (
            <button key={c} onClick={() => setCond(c)} aria-pressed={cond === c} className={cx('chip', cond === c && 'chip-on')}>
              {c === 'all' ? 'All conditions' : c === 'new' ? 'New' : c === 'used' ? 'Used' : 'For parts'}
            </button>
          ))}
        </div>
        <button className="link ml-auto text-xs font-semibold" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>
          {showTable ? 'Hide table' : 'Table view'}
        </button>
      </div>

      <div className={cx('grid gap-3', compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
        <Stat label="Average sold" value={stats.count ? money(stats.avg) : '—'} />
        <Stat label="Lowest" value={stats.count ? money(stats.low) : '—'} />
        <Stat label="Highest" value={stats.count ? money(stats.high) : '—'} />
        {!compact && <Stat label={`Sold, ${rangeLabel}`} value={stats.count.toLocaleString()} />}
      </div>

      <div ref={wrapRef} className="relative">
        {sales.length === 0 ? (
          <div className="grid place-items-center rounded-xl border border-dashed border-line text-sm text-fg-3" style={{ height: H }}>
            No sales in the {rangeLabel} for this condition.
          </div>
        ) : (
          <svg
            width={W}
            height={H}
            role="img"
            aria-label={`Sold prices for ${item.name}, ${rangeLabel}: ${stats.count} sales, average ${money(stats.avg)}, low ${money(stats.low)}, high ${money(stats.high)}.`}
            className="block select-none"
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--viz-grid)" strokeWidth={1} />
                <text x={pad.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-fg-3 text-[11px] tabular-nums">
                  {tickLabel(v)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="fill-fg-3 text-[11px]">
                {dateShort(t)}
              </text>
            ))}
            {bandPath && <path d={bandPath} fill="var(--viz-1)" opacity={0.1} />}
            {dots.map((s, i) => (
              <circle
                key={i}
                cx={x(s.t)}
                cy={y(s.price)}
                r={s.src === 'me' ? 4.5 : 3}
                fill="var(--viz-1)"
                opacity={s.src === 'market' ? 0.45 : 0.85}
                stroke="var(--surface)"
                strokeWidth={s.src === 'market' ? 0 : 2}
              />
            ))}
            {linePath && <path d={linePath} fill="none" stroke="var(--viz-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
            {listingPrice !== undefined && (
              <g>
                <line x1={pad.l} x2={W - pad.r} y1={y(listingPrice)} y2={y(listingPrice)} stroke="var(--viz-2)" strokeWidth={1.5} />
                <rect x={W - pad.r - 110} y={y(listingPrice) - 20} width={110} height={17} rx={4} fill="var(--surface)" opacity={0.9} />
                <text x={W - pad.r - 4} y={y(listingPrice) - 8} textAnchor="end" className="fill-fg text-[11px] font-semibold">
                  This listing {money(listingPrice, { cents: listingPrice < 100 })}
                </text>
              </g>
            )}
            {pulse !== null && pulse >= from && (
              <circle cx={x(pulse)} cy={y(sales[sales.length - 1].price)} r={5} fill="none" stroke="var(--viz-2)" strokeWidth={2}>
                <animate attributeName="r" from="5" to="18" dur="1.2s" repeatCount="2" />
                <animate attributeName="opacity" from="1" to="0" dur="1.2s" repeatCount="2" />
              </circle>
            )}
            {hb && (
              <g pointerEvents="none">
                <line x1={x(hb.t)} x2={x(hb.t)} y1={pad.t} y2={pad.t + ih} stroke="var(--fg-3)" strokeWidth={1} />
                <circle cx={x(hb.t)} cy={y(hb.avg)} r={5} fill="var(--viz-1)" stroke="var(--surface)" strokeWidth={2} />
              </g>
            )}
            <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} style={{ cursor: 'crosshair' }} />
          </svg>
        )}
        {hb && (
          <div
            className="pointer-events-none absolute z-10 min-w-36 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-xl"
            style={{ left: Math.min(Math.max(8, x(hb.t) - 72), W - 160), top: Math.max(0, y(hb.high) - 86) }}
            role="status"
          >
            <div className="font-semibold text-fg-3">{range === '1y' ? `Week of ${dateShort(hb.t - 3.5 * DAY)}` : dateShort(hb.t)}</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="h-0.5 w-3 rounded bg-[var(--viz-1)]" aria-hidden />
              <span className="text-sm font-bold text-fg tabular-nums">{money(hb.avg)}</span>
              <span className="text-fg-3">avg</span>
            </div>
            <div className="mt-0.5 text-fg-2 tabular-nums">
              {money(hb.low)} – {money(hb.high)} · {hb.n} sold
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-[var(--viz-1)] opacity-60" aria-hidden /> Sold listing
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-[var(--viz-1)]" aria-hidden /> {range === '1y' ? 'Weekly' : 'Daily'} average
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-[var(--viz-1)] opacity-20" aria-hidden /> Low–high range
        </span>
        {listingPrice !== undefined && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded bg-[var(--viz-2)]" aria-hidden /> This listing
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bb-green-600 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-bb-green-600" />
          </span>
          Live
        </span>
      </div>

      {showTable && (
        <div className="max-h-64 overflow-auto rounded-xl border border-line">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Recent sold prices</caption>
            <thead className="sticky top-0 bg-surface-2 text-fg-3">
              <tr>
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">Condition</th>
                <th className="px-3 py-2 text-right font-semibold">Sold price</th>
              </tr>
            </thead>
            <tbody>
              {[...sales]
                .reverse()
                .slice(0, 200)
                .map((s, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-3 py-1.5 text-fg-2">{new Date(s.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                    <td className="px-3 py-1.5 text-fg-2">
                      {s.cond === 'NEW_IN_BOX'
                        ? 'New'
                        : s.cond === 'NEW_OTHER'
                          ? 'New (other)'
                          : s.cond === 'LIKE_NEW'
                            ? 'Like new'
                            : s.cond === 'USED'
                              ? 'Used'
                              : s.cond === 'FAIR'
                                ? 'Fair'
                                : 'For parts'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold text-fg tabular-nums">{money(s.price)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5">
      <div className="text-[11px] font-medium text-fg-3">{label}</div>
      <div className="text-base font-bold text-fg">{value}</div>
    </div>
  );
}
