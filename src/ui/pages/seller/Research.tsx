import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, TrendingUp, Package, Tag, ArrowRight, X } from 'lucide-react';
import { useGame, simNow } from '../../../store/game';
import { getCatalog, getItem, categoryPath, CONDITIONS, CONDITION_LABEL } from '../../../catalog';
import type { ItemType } from '../../../catalog/types';
import { tokenize, scoreItems } from '../../../search/textIndex';
import { pickListings } from '../../../search/query';
import { searchHref } from '../../searchUrl';
import { currentPrice } from '../../../sim/market';
import { suggestPrice } from '../../../pricing/engine';
import { conditionGroup } from '../../../pricing/history';
import { coverPhoto } from '../../../images/photos';
import { PriceChart, useSalesHistory, type RangeKey, type CondFilter } from '../../components/PriceChart';
import { ItemImage } from '../../components/ItemImage';
import { useDebounced } from '../../hooks';
import { HubHeader } from './SellerHub';
import { money, cx, dateShort, pct } from '../../format';

function searchItems(q: string, limit = 8): ItemType[] {
  const toks = tokenize(q);
  if (!toks.length) return [];
  const { scores } = scoreItems(toks);
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => getItem(id));
}

export default function Research() {
  const [params, setParams] = useSearchParams();
  const itemId = params.get('item');
  const item = itemId && !Number.isNaN(Number(itemId)) && Number(itemId) >= 0 && Number(itemId) < getCatalog().items.length ? getItem(Number(itemId)) : null;
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 120);
  const results = useMemo(() => (dq.trim().length >= 2 ? searchItems(dq) : []), [dq]);
  const pick = (id: number) => {
    setParams({ item: String(id) });
    setQ('');
  };

  return (
    <div>
      <HubHeader title="Product research" sub="Sold prices, demand and competition for 10,000+ products, from up to a year of bot trades." />
      <div className="relative mb-6">
        <Search size={17} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-3" />
        <input
          className="input h-12 pl-11 text-base"
          placeholder="Search a product, e.g. “wireless headphones” or a brand"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && results[0] && pick(results[0].id)}
          aria-label="Research a product"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="research-results"
        />
        {results.length > 0 && (
          <ul id="research-results" role="listbox" className="absolute top-full right-0 left-0 z-20 mt-1 max-h-96 overflow-auto rounded-xl border border-line bg-surface p-1 shadow-xl">
            {results.map((it) => (
              <li key={it.id} role="option" aria-selected={false}>
                <button className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2" onClick={() => pick(it.id)}>
                  <ItemImage desc={{ kind: 'stock', itemId: it.id }} alt="" className="h-9 w-9 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{it.name}</span>
                    <span className="block truncate text-xs text-fg-3">
                      {categoryPath(it.categoryId)
                        .map((c) => c.name)
                        .join(' › ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {item ? <ItemResearch key={item.id} item={item} onClear={() => setParams({})} /> : <Landing onPick={pick} />}
    </div>
  );
}

function Landing({ onPick }: { onPick: (id: number) => void }) {
  const inventory = useGame((s) => s.inventory);
  const owned = [...new Map(inventory.filter((i) => !i.soldAt).map((i) => [i.wrongItemId ?? i.itemId, i])).values()].slice(0, 8);
  const trending = useMemo(() => {
    const items = getCatalog().items;
    // a stable sample of high-demand products, one per category
    const seen = new Set<string>();
    return [...items]
      .sort((a, b) => b.demand - a.demand || a.id - b.id)
      .filter((it) => (seen.has(it.categoryId) ? false : (seen.add(it.categoryId), true)))
      .slice(0, 12);
  }, []);
  return (
    <div className="space-y-6">
      {owned.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-bold">
            <Package size={17} className="text-bb-teal" /> Things you own
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {owned.map((i) => {
              const it = getItem(i.wrongItemId ?? i.itemId);
              return <ItemTile key={i.id} item={it} onClick={() => onPick(it.id)} />;
            })}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-bold">
          <TrendingUp size={17} className="text-bb-violet" /> High-demand products
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {trending.map((it) => (
            <ItemTile key={it.id} item={it} onClick={() => onPick(it.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ItemTile({ item, onClick }: { item: ItemType; onClick: () => void }) {
  return (
    <button onClick={onClick} className="card group overflow-hidden text-left transition hover:-translate-y-0.5 hover:shadow-md">
      <ItemImage desc={{ kind: 'stock', itemId: item.id }} alt="" className="aspect-square w-full" />
      <div className="p-2.5">
        <div className="line-clamp-2 text-xs font-medium group-hover:underline">{item.name}</div>
      </div>
    </button>
  );
}

function ItemResearch({ item, onClear }: { item: ItemType; onClear: () => void }) {
  const [range, setRange] = useState<RangeKey>('90d');
  const [cond, setCond] = useState<CondFilter>('all');
  const { sales, stats } = useSalesHistory(item, range, cond);
  const inventory = useGame((s) => s.inventory);
  const now = simNow();
  const active = useMemo(() => {
    const xs = pickListings((L) => L.itemId === item.id && (cond === 'all' || conditionGroup(L.condition) === cond), 400);
    return xs.map((L) => ({ L, price: currentPrice(L, now) })).sort((a, b) => a.price - b.price);
  }, [item.id, cond]); // eslint-disable-line react-hooks/exhaustive-deps
  const sellThrough = stats.count + active.length ? stats.count / (stats.count + active.length) : 0;
  const mine = inventory.find((i) => !i.soldAt && !i.listingId && (i.wrongItemId ?? i.itemId) === item.id);
  const path = categoryPath(item.categoryId);
  const recent = sales.slice(-15).reverse();

  return (
    <div className="space-y-6">
      <section className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <ItemImage desc={{ kind: 'stock', itemId: item.id }} alt="" className="h-24 w-24 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-fg-3">{path.map((c) => c.name).join(' › ')}</div>
          <h2 className="text-xl font-bold">{item.name}</h2>
          <div className="text-sm text-fg-2">
            {item.brand} · {item.year} · MSRP {money(item.msrp)}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {mine ? (
            <Link to={`/sell/inventory/${mine.id}`} className="btn-primary btn-sm">
              <Tag size={14} /> Sell yours
            </Link>
          ) : (
            <Link to={searchHref({ q: item.name, sort: 'price_asc' })} className="btn-secondary btn-sm">
              Find one to flip <ArrowRight size={14} />
            </Link>
          )}
          <button className="btn-ghost btn-sm" onClick={onClear} aria-label="Clear research">
            <X size={14} />
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Tile label="Avg sold price" value={stats.count ? money(stats.avg) : '—'} />
        <Tile label="Median" value={stats.count ? money(stats.median) : '—'} />
        <Tile label="Price range" value={stats.count ? `${money(stats.low, { cents: false })}–${money(stats.high, { cents: false })}` : '—'} small />
        <Tile label={`Sold (${range})`} value={stats.count.toLocaleString()} />
        <Tile label="Active listings" value={String(active.length)} sub={active[0] ? `from ${money(active[0].price)}` : undefined} />
        <Tile label="Sell-through" value={stats.count + active.length ? pct(sellThrough * 100, 0) : '—'} sub={sellThrough > 0.6 ? 'High demand' : sellThrough > 0.35 ? 'Steady' : 'Crowded'} />
      </div>

      <section className="card p-5">
        <h3 className="mb-3 font-bold">Sold price history</h3>
        <PriceChart item={item} range={range} cond={cond} onRangeChange={setRange} onCondChange={setCond} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-1 font-bold">Price distribution</h3>
          <p className="mb-3 text-xs text-fg-3">
            How many sold at each price ({range}, {cond === 'all' ? 'all conditions' : cond}).
          </p>
          <Histogram prices={sales.map((s) => s.price)} />
        </section>
        <section className="card p-5">
          <h3 className="mb-3 font-bold">Suggested price by condition</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-fg-3">
                <th className="pb-2 font-medium">Condition</th>
                <th className="pb-2 text-right font-medium">Quick sale</th>
                <th className="pb-2 text-right font-medium">Recommended</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {CONDITIONS.map((c) => {
                const sp = suggestPrice(item, c, now);
                return (
                  <tr key={c}>
                    <td className="py-1.5">{CONDITION_LABEL[c]}</td>
                    <td className="py-1.5 text-right tabular-nums text-fg-2">{money(sp.quick)}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{money(sp.mid)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-3 font-bold">Recently sold</h3>
          {recent.length === 0 ? (
            <p className="text-sm text-fg-3">No sales in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-fg-3">
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Condition</th>
                  <th className="pb-2 text-right font-medium">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recent.map((s, i) => (
                  <tr key={i}>
                    <td className="py-1.5 text-fg-2">{dateShort(s.t)}</td>
                    <td className="py-1.5">
                      {CONDITION_LABEL[s.cond]}
                      {s.src === 'me' && <span className="badge ml-1.5 bg-bb-teal/15 text-bb-teal">You</span>}
                    </td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{money(s.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-bold">Lowest active listings</h3>
            {active.length > 0 && (
              <Link to={searchHref({ q: item.name, sort: 'price_asc' })} className="link text-xs">
                See all {active.length}
              </Link>
            )}
          </div>
          {active.length === 0 ? (
            <p className="text-sm text-fg-3">No one is selling this right now: little competition.</p>
          ) : (
            <ul className="space-y-2">
              {active.slice(0, 6).map(({ L, price }) => (
                <li key={L.id}>
                  <Link to={`/itm/${L.id}`} className="flex items-center gap-3 rounded-lg p-1 hover:bg-surface-2">
                    <ItemImage desc={coverPhoto(L)} alt="" className="h-10 w-10 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{L.title}</span>
                      <span className="text-xs text-fg-3">
                        {CONDITION_LABEL[L.condition]} · {L.format === 'auction' ? 'Auction' : 'Buy It Now'}
                      </span>
                    </span>
                    <span className="text-sm font-bold tabular-nums">{money(price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Tile({ label, value, sub, small }: { label: string; value: string; sub?: string; small?: boolean }) {
  return (
    <div className="card p-3.5">
      <div className="text-[11px] font-medium text-fg-3">{label}</div>
      <div className={cx('mt-0.5 font-black tabular-nums', small ? 'text-base' : 'text-lg')}>{value}</div>
      {sub && <div className="text-[11px] text-fg-3">{sub}</div>}
    </div>
  );
}

/** Single-series histogram: thin bars, rounded tops, 2px gaps, hover tooltip. */
function Histogram({ prices }: { prices: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (prices.length < 3) return <div className="grid h-44 place-items-center rounded-xl bg-surface-2 text-sm text-fg-3">Not enough sales to chart</div>;
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const n = Math.min(12, Math.max(4, Math.round(Math.sqrt(prices.length))));
  const w = (hi - lo) / n || 1;
  const bins = Array.from({ length: n }, (_, i) => ({ from: lo + i * w, to: lo + (i + 1) * w, c: 0 }));
  for (const p of prices) bins[Math.min(n - 1, Math.floor((p - lo) / w))].c++;
  const max = Math.max(...bins.map((b) => b.c));
  const W = 520;
  const H = 180;
  const pad = { l: 8, r: 8, t: 10, b: 24 };
  const bw = (W - pad.l - pad.r) / n;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Price distribution from ${money(lo)} to ${money(hi)}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--viz-grid)" />
        {bins.map((b, i) => {
          const h = max ? ((H - pad.t - pad.b) * b.c) / max : 0;
          const x = pad.l + i * bw + 1;
          const y = H - pad.b - h;
          const bwi = bw - 2;
          const r = Math.min(4, bwi / 2, h);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={pad.l + i * bw} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${H - pad.b} V${y + r} Q${x},${y} ${x + r},${y} H${x + bwi - r} Q${x + bwi},${y} ${x + bwi},${y + r} V${H - pad.b} Z`}
                  fill="var(--viz-1)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
        <text x={pad.l} y={H - 6} fontSize={11} fill="var(--fg-3)">
          {money(lo, { cents: false })}
        </text>
        <text x={W - pad.r} y={H - 6} fontSize={11} fill="var(--fg-3)" textAnchor="end">
          {money(hi, { cents: false })}
        </text>
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lg"
          style={{ left: `clamp(0px, calc(${((pad.l + (hover + 0.5) * bw) / W) * 100}% - 60px), calc(100% - 130px))` }}
        >
          <div className="font-bold text-fg">{bins[hover].c} sold</div>
          <div className="text-fg-3">
            {money(bins[hover].from)}–{money(bins[hover].to)}
          </div>
        </div>
      )}
    </div>
  );
}
