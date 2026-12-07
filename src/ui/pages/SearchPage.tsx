import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { LayoutGrid, List, SlidersHorizontal, X, Heart, RefreshCw, Search as SearchIcon, ChevronDown, Infinity as InfinityIcon } from 'lucide-react';
import { getCatalog, getCategory, CONDITION_LABEL } from '../../catalog';
import type { Condition } from '../../catalog/types';
import { searchListings, type SearchResult } from '../../search/query';
import { saveSearch } from '../../sim/actions';
import { useGame } from '../../store/game';
import type { SearchFilters, SortKey } from '../../store/types';
import { ListingCard } from '../components/ListingCard';
import { Pagination, Breadcrumbs, EmptyState, Modal, Disclosure } from '../components/ui';
import { useTitle, useMediaQuery } from '../hooks';
import { filtersToParams, paramsToFilters, activeFilterCount, searchHref } from '../searchUrl';
import { cx, money } from '../format';

const PAGE_SIZE = 48;
const SORTS: { id: SortKey; label: string }[] = [
  { id: 'best', label: 'Best Match' },
  { id: 'ending', label: 'Time: ending soonest' },
  { id: 'newest', label: 'Time: newly listed' },
  { id: 'price_asc', label: 'Price + Shipping: lowest first' },
  { id: 'price_desc', label: 'Price + Shipping: highest first' },
  { id: 'distance', label: 'Distance: nearest first' },
];

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const f = useMemo(() => paramsToFilters(params), [params]);
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const view = (params.get('view') as 'grid' | 'list' | null) ?? 'grid';
  const infinite = params.get('scroll') === 'inf';
  const [refreshKey, setRefreshKey] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const saved = useGame((s) => s.savedSearches);
  const cat = f.cat ? getCategory(f.cat) : undefined;
  const label = f.q ? `“${f.q}”` : cat ? cat.name : f.sold ? 'Sold items' : 'All listings';
  useTitle(f.q ? `${f.q}${cat ? ` in ${cat.name}` : ''}` : (cat?.name ?? 'Search'));

  const res: SearchResult = useMemo(
    () => searchListings(f),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params.toString(), refreshKey],
  );
  const [stamp, setStamp] = useState(Date.now());
  useEffect(() => setStamp(Date.now()), [res]);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    setStale(false);
    const t = setTimeout(() => setStale(true), 90000);
    return () => clearTimeout(t);
  }, [stamp]);

  const update = (patch: Partial<SearchFilters>, keepPage = false) => {
    const next = { ...f, ...patch };
    const p = filtersToParams(next);
    if (view !== 'grid') p.set('view', view);
    if (infinite) p.set('scroll', 'inf');
    if (keepPage && page > 1) p.set('page', String(page));
    setParams(p);
  };
  const setUi = (k: 'view' | 'scroll' | 'page', v: string | null) => {
    const p = new URLSearchParams(params);
    if (v === null) p.delete(k);
    else p.set(k, v);
    if (k !== 'page') p.delete('page');
    setParams(p);
    if (k === 'page') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pages = Math.ceil(res.total / PAGE_SIZE);
  const pageItems = infinite ? res.listings : res.listings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const isSaved = saved.some((s) => filtersToParams({ ...s.filters, sort: undefined }).toString() === filtersToParams({ ...f, sort: undefined }).toString());
  const nActive = activeFilterCount(f);

  const crumbs = [{ label: 'BotBay', to: '/' }];
  if (cat) {
    if (cat.parentId) crumbs.push({ label: getCategory(cat.parentId)!.name, to: searchHref({ cat: cat.parentId }) });
    crumbs.push({ label: cat.name, to: searchHref({ cat: cat.id }) });
  }

  const filters = <FilterPanel f={f} res={res} update={update} />;

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[...crumbs, ...(f.q ? [{ label: f.q }] : [])]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            {res.total.toLocaleString()} {f.sold ? 'sold ' : ''}results for {label}
          </h1>
          <p className="mt-0.5 text-xs text-fg-3">
            Found in {res.ms < 1 ? '<1' : Math.round(res.ms)} ms
            {res.partial && ' · showing partial matches'}
          </p>
          {res.corrected && f.q && res.corrected.toLowerCase() !== f.q.toLowerCase() && (
            <p className="mt-1 text-sm">
              Showing results for <strong>{res.corrected}</strong>.{' '}
              <button className="link" onClick={() => update({ q: res.corrected! })}>
                Search instead for {res.corrected}
              </button>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={cx('btn-sm btn', isSaved ? 'bg-bb-red/10 text-bb-red' : 'border border-line text-fg-2 hover:border-bb-red hover:text-bb-red')}
            onClick={() => {
              if (!isSaved) saveSearch(f);
              else nav('/my/saved');
            }}
            aria-pressed={isSaved}
          >
            <Heart size={14} className={cx(isSaved && 'fill-bb-red')} /> {isSaved ? 'Saved search' : 'Save this search'}
          </button>
          <button className="btn-sm btn border border-line text-fg-2 lg:hidden" onClick={() => setDrawer(true)}>
            <SlidersHorizontal size={14} /> Filters{nActive ? ` (${nActive})` : ''}
          </button>
          <label className="sr-only" htmlFor="sort">
            Sort
          </label>
          <div className="relative">
            <select
              id="sort"
              value={f.sort ?? 'best'}
              onChange={(e) => update({ sort: e.target.value as SortKey })}
              className="appearance-none rounded-full border border-line bg-surface py-1.5 pr-8 pl-3.5 text-xs font-semibold text-fg-2"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  Sort: {s.label}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fg-3" />
          </div>
          <div className="inline-flex rounded-full border border-line p-0.5" role="group" aria-label="View">
            <button
              onClick={() => setUi('view', null)}
              aria-pressed={view === 'grid'}
              className={cx('rounded-full p-1.5', view === 'grid' ? 'bg-bb-ink text-white dark:bg-white dark:text-bb-ink' : 'text-fg-3')}
              aria-label="Grid view"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              onClick={() => setUi('view', 'list')}
              aria-pressed={view === 'list'}
              className={cx('rounded-full p-1.5', view === 'list' ? 'bg-bb-ink text-white dark:bg-white dark:text-bb-ink' : 'text-fg-3')}
              aria-label="List view"
            >
              <List size={15} />
            </button>
          </div>
          <button
            onClick={() => setUi('scroll', infinite ? null : 'inf')}
            aria-pressed={infinite}
            className={cx('btn-sm btn border', infinite ? 'border-bb-teal text-bb-teal' : 'border-line text-fg-2')}
            title="Infinite scroll"
          >
            <InfinityIcon size={14} /> <span className="hidden sm:inline">Infinite scroll</span>
          </button>
        </div>
      </div>

      <ActiveChips f={f} update={update} />

      {stale && (
        <button
          onClick={() => setRefreshKey((k) => k + 1)}
          className="animate-fade mx-auto flex items-center gap-2 rounded-full bg-bb-ink px-4 py-2 text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-bb-ink"
        >
          <RefreshCw size={13} /> New listings available — refresh results
        </button>
      )}

      <div className="flex gap-8">
        {isDesktop && (
          <aside className="w-64 shrink-0" aria-label="Filters">
            {filters}
          </aside>
        )}
        <div className="min-w-0 flex-1">
          {res.total === 0 ? (
            <EmptyState
              icon={<SearchIcon size={28} />}
              title="No exact matches found"
              body={
                <>
                  Try fewer words, check the spelling, or remove some filters.
                  {nActive > 0 && (
                    <>
                      {' '}
                      <button className="link" onClick={() => setParams(filtersToParams({ q: f.q, cat: f.cat }))}>
                        Clear all filters
                      </button>
                    </>
                  )}
                </>
              }
              action={
                <button className="btn-secondary" onClick={() => saveSearch(f)}>
                  <Heart size={15} /> Save search & get notified
                </button>
              }
            />
          ) : infinite ? (
            <VirtualResults listings={pageItems} view={view} sponsored={res.sponsoredIds} sold={!!f.sold} />
          ) : (
            <>
              {view === 'grid' ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {pageItems.map((L) => (
                    <ListingCard key={L.id} L={L} sponsored={res.sponsoredIds.has(L.id) && page === 1} sold={!!f.sold} />
                  ))}
                </div>
              ) : (
                <div>
                  {pageItems.map((L) => (
                    <ListingCard key={L.id} L={L} variant="list" sponsored={res.sponsoredIds.has(L.id) && page === 1} sold={!!f.sold} />
                  ))}
                </div>
              )}
              <div className="mt-10">
                <Pagination page={Math.min(page, pages)} pages={Math.min(pages, 200)} onPage={(p) => setUi('page', String(p))} />
              </div>
            </>
          )}
        </div>
      </div>

      <Modal
        open={drawer && !isDesktop}
        onClose={() => setDrawer(false)}
        title="Filters"
        size="md"
        footer={
          <button className="btn-primary w-full" onClick={() => setDrawer(false)}>
            Show {res.total.toLocaleString()} results
          </button>
        }
      >
        {filters}
      </Modal>
    </div>
  );
}

function VirtualResults({ listings, view, sponsored, sold }: { listings: SearchResult['listings']; view: 'grid' | 'list'; sponsored: Set<string>; sold: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = view === 'list' ? 1 : width >= 1250 ? 5 : width >= 900 ? 4 : width >= 560 ? 3 : 2;
  const rows = Math.ceil(listings.length / cols);
  const colW = (width - (cols - 1) * 16) / cols;
  const v = useWindowVirtualizer({
    count: rows,
    estimateSize: () => (view === 'list' ? 220 : colW + 190),
    overscan: 3,
    scrollMargin: ref.current?.offsetTop ?? 0,
  });
  return (
    <div ref={ref}>
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((row) => (
          <div
            key={row.key}
            data-index={row.index}
            ref={v.measureElement}
            className={cx('absolute top-0 left-0 w-full', view === 'grid' && 'grid gap-x-4 pb-7')}
            style={{ transform: `translateY(${row.start - v.options.scrollMargin}px)`, gridTemplateColumns: view === 'grid' ? `repeat(${cols}, minmax(0, 1fr))` : undefined }}
          >
            {listings.slice(row.index * cols, row.index * cols + cols).map((L) => (
              <ListingCard key={L.id} L={L} variant={view === 'list' ? 'list' : 'grid'} sponsored={sponsored.has(L.id)} sold={sold} />
            ))}
          </div>
        ))}
      </div>
      <p className="py-8 text-center text-sm text-fg-3">That’s all {listings.length.toLocaleString()} results.</p>
    </div>
  );
}

function ActiveChips({ f, update }: { f: SearchFilters; update: (p: Partial<SearchFilters>) => void }) {
  const chips: { label: string; clear: Partial<SearchFilters> }[] = [];
  f.conditions?.forEach((c) => chips.push({ label: CONDITION_LABEL[c], clear: { conditions: f.conditions!.filter((x) => x !== c) } }));
  f.formats?.forEach((x) => chips.push({ label: x === 'auction' ? 'Auction' : x === 'bin' ? 'Buy It Now' : 'Accepts offers', clear: { formats: f.formats!.filter((y) => y !== x) } }));
  if (f.minPrice !== undefined || f.maxPrice !== undefined)
    chips.push({
      label: `${f.minPrice !== undefined ? money(f.minPrice, { cents: false }) : '$0'} – ${f.maxPrice !== undefined ? money(f.maxPrice, { cents: false }) : 'any'}`,
      clear: { minPrice: undefined, maxPrice: undefined },
    });
  if (f.freeShipping) chips.push({ label: 'Free shipping', clear: { freeShipping: undefined } });
  if (f.fastShipping) chips.push({ label: 'Fast shipping', clear: { fastShipping: undefined } });
  if (f.returns) chips.push({ label: 'Returns accepted', clear: { returns: undefined } });
  if (f.topRated) chips.push({ label: 'Top Rated sellers', clear: { topRated: undefined } });
  if (f.minSellerPct) chips.push({ label: `Seller ≥ ${f.minSellerPct}% positive`, clear: { minSellerPct: undefined } });
  if (f.location && f.location !== 'any') chips.push({ label: f.location === 'us' ? 'US only' : f.location === 'intl' ? 'International' : 'Near me', clear: { location: undefined } });
  if (f.sold) chips.push({ label: 'Sold items', clear: { sold: undefined } });
  if (f.auth) chips.push({ label: 'Authenticity Guarantee', clear: { auth: undefined } });
  if (f.refurb) chips.push({ label: 'Certified refurbished', clear: { refurb: undefined } });
  if (f.sale) chips.push({ label: 'On sale', clear: { sale: undefined } });
  if (f.lowPrice) chips.push({ label: 'Low price', clear: { lowPrice: undefined } });
  if (f.pickup) chips.push({ label: 'Local pickup', clear: { pickup: undefined } });
  for (const [k, vals] of Object.entries(f.specifics ?? {})) for (const v of vals) chips.push({ label: `${k}: ${v}`, clear: { specifics: { ...f.specifics, [k]: vals.filter((x) => x !== v) } } });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <button key={c.label} className="chip chip-on" onClick={() => update(c.clear)} aria-label={`Remove filter ${c.label}`}>
          {c.label} <X size={12} />
        </button>
      ))}
      <button
        className="link text-xs font-semibold"
        onClick={() =>
          update({
            conditions: undefined,
            formats: undefined,
            minPrice: undefined,
            maxPrice: undefined,
            freeShipping: undefined,
            fastShipping: undefined,
            returns: undefined,
            topRated: undefined,
            minSellerPct: undefined,
            location: undefined,
            sold: undefined,
            auth: undefined,
            refurb: undefined,
            sale: undefined,
            lowPrice: undefined,
            pickup: undefined,
            specifics: undefined,
          })
        }
      >
        Clear all
      </button>
    </div>
  );
}

function Check({ checked, onChange, label, count }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; count?: number }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 py-1 text-sm text-fg-2 hover:text-fg">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded accent-bb-teal" />
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-xs text-fg-3">({count.toLocaleString()})</span>}
    </label>
  );
}

function FilterPanel({ f, res, update }: { f: SearchFilters; res: SearchResult; update: (p: Partial<SearchFilters>) => void }) {
  const c = getCatalog();
  const [minP, setMinP] = useState(f.minPrice?.toString() ?? '');
  const [maxP, setMaxP] = useState(f.maxPrice?.toString() ?? '');
  const [brandQ, setBrandQ] = useState('');
  useEffect(() => {
    setMinP(f.minPrice?.toString() ?? '');
    setMaxP(f.maxPrice?.toString() ?? '');
  }, [f.minPrice, f.maxPrice]);
  const cat = f.cat ? getCategory(f.cat) : undefined;
  // category facet: tops (no cat) or leaves
  const catRows = useMemo(() => {
    if (cat?.parentId) return [];
    if (cat) return res.facets.categories.filter((x) => getCategory(x.id)?.parentId === cat.id);
    const tops = new Map<string, number>();
    for (const x of res.facets.categories) {
      const top = getCategory(x.id)?.parentId ?? x.id;
      tops.set(top, (tops.get(top) ?? 0) + x.count);
    }
    return [...tops.entries()].map(([id, count]) => ({ id, name: getCategory(id)!.name, count })).sort((a, b) => b.count - a.count);
  }, [res, cat]);
  const toggleIn = <T,>(arr: T[] | undefined, v: T, on: boolean): T[] | undefined => {
    const next = on ? [...(arr ?? []), v] : (arr ?? []).filter((x) => x !== v);
    return next.length ? next : undefined;
  };
  const brandSel = f.specifics?.Brand ?? [];
  const brands = res.facets.brands.filter((b) => !brandQ || b.value.toLowerCase().includes(brandQ.toLowerCase()));
  const applyPrice = () => {
    const mn = minP.trim() === '' ? undefined : Math.max(0, Number(minP));
    const mx = maxP.trim() === '' ? undefined : Math.max(0, Number(maxP));
    update({ minPrice: Number.isFinite(mn) ? mn : undefined, maxPrice: Number.isFinite(mx) ? mx : undefined });
  };
  return (
    <div className="text-sm">
      <Disclosure title="Category" defaultOpen>
        <ul className="space-y-1">
          {cat && (
            <li>
              <Link to={searchHref({ ...f, cat: cat.parentId ?? undefined, specifics: undefined })} className="link text-xs">
                ‹ {cat.parentId ? getCategory(cat.parentId)!.name : 'All categories'}
              </Link>
            </li>
          )}
          {cat && <li className="font-bold text-fg">{cat.name}</li>}
          {catRows.slice(0, 14).map((x) => (
            <li key={x.id}>
              <button className="flex w-full justify-between pl-2 text-left text-fg-2 hover:text-fg hover:underline" onClick={() => update({ cat: x.id, specifics: undefined })}>
                <span>{x.name}</span>
                <span className="text-xs text-fg-3">{x.count.toLocaleString()}</span>
              </button>
            </li>
          ))}
          {!cat && !catRows.length && <li className="text-fg-3">{c.topIds.length} categories</li>}
        </ul>
      </Disclosure>
      <Disclosure title="Condition" defaultOpen>
        {res.facets.conditions.map((x) => (
          <Check key={x.id} checked={!!f.conditions?.includes(x.id)} onChange={(on) => update({ conditions: toggleIn<Condition>(f.conditions, x.id, on) })} label={x.label} count={x.count} />
        ))}
      </Disclosure>
      <Disclosure title="Price" defaultOpen>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            applyPrice();
          }}
        >
          <input className="input py-1.5" inputMode="decimal" placeholder="$ Min" aria-label="Minimum price" value={minP} onChange={(e) => setMinP(e.target.value.replace(/[^0-9.]/g, ''))} />
          <span className="text-fg-3">to</span>
          <input className="input py-1.5" inputMode="decimal" placeholder="$ Max" aria-label="Maximum price" value={maxP} onChange={(e) => setMaxP(e.target.value.replace(/[^0-9.]/g, ''))} />
          <button className="btn-dark btn-sm" type="submit" aria-label="Go: apply price range">
            Go
          </button>
        </form>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            [undefined, 25],
            [25, 100],
            [100, 500],
            [500, undefined],
          ].map(([a, b]) => (
            <button key={`${a}-${b}`} className={cx('chip', f.minPrice === a && f.maxPrice === b && 'chip-on')} onClick={() => update({ minPrice: a, maxPrice: b })}>
              {a === undefined ? `Under $${b}` : b === undefined ? `Over $${a}` : `$${a} – $${b}`}
            </button>
          ))}
        </div>
      </Disclosure>
      <Disclosure title="Buying format" defaultOpen>
        <Check checked={!!f.formats?.includes('auction')} onChange={(on) => update({ formats: toggleIn(f.formats, 'auction' as const, on) })} label="Auction" count={res.facets.formats.auction} />
        <Check checked={!!f.formats?.includes('bin')} onChange={(on) => update({ formats: toggleIn(f.formats, 'bin' as const, on) })} label="Buy It Now" count={res.facets.formats.bin} />
        <Check checked={!!f.formats?.includes('offers')} onChange={(on) => update({ formats: toggleIn(f.formats, 'offers' as const, on) })} label="Accepts offers" count={res.facets.formats.offers} />
      </Disclosure>
      {res.facets.brands.length > 1 && (
        <Disclosure title="Brand" defaultOpen={!!brandSel.length}>
          {res.facets.brands.length > 8 && <input className="input mb-2 py-1.5" placeholder="Search brands" aria-label="Search brands" value={brandQ} onChange={(e) => setBrandQ(e.target.value)} />}
          <div className="max-h-56 overflow-y-auto pr-1">
            {brands.slice(0, 40).map((b) => (
              <Check
                key={b.value}
                checked={brandSel.includes(b.value)}
                onChange={(on) => update({ specifics: { ...f.specifics, Brand: toggleIn(brandSel, b.value, on) ?? [] } })}
                label={b.value}
                count={b.count}
              />
            ))}
          </div>
        </Disclosure>
      )}
      {res.facets.specifics.map((sp) => {
        const sel = f.specifics?.[sp.name] ?? [];
        return (
          <Disclosure key={sp.name} title={sp.name} defaultOpen={!!sel.length}>
            <div className="max-h-56 overflow-y-auto pr-1">
              {sp.values.slice(0, 30).map((v) => (
                <Check
                  key={v.value}
                  checked={sel.includes(v.value)}
                  onChange={(on) => update({ specifics: { ...f.specifics, [sp.name]: toggleIn(sel, v.value, on) ?? [] } })}
                  label={v.value}
                  count={v.count}
                />
              ))}
            </div>
          </Disclosure>
        );
      })}
      <Disclosure title="Shipping & returns" defaultOpen>
        <Check checked={!!f.freeShipping} onChange={(on) => update({ freeShipping: on || undefined })} label="Free shipping" />
        <Check checked={!!f.fastShipping} onChange={(on) => update({ fastShipping: on || undefined })} label="Fast & expedited shipping" />
        <Check checked={!!f.returns} onChange={(on) => update({ returns: on || undefined })} label="Free returns accepted" />
        <Check checked={!!f.pickup} onChange={(on) => update({ pickup: on || undefined })} label="Local pickup" />
      </Disclosure>
      <Disclosure title="Item location">
        {(
          [
            ['any', 'Default'],
            ['us', 'US only'],
            ['near', 'Within 250 miles of you'],
            ['intl', 'International'],
          ] as const
        ).map(([v, l]) => (
          <label key={v} className="flex cursor-pointer items-center gap-2.5 py-1 text-fg-2 hover:text-fg">
            <input type="radio" name="loc" className="accent-bb-teal" checked={(f.location ?? 'any') === v} onChange={() => update({ location: v === 'any' ? undefined : v })} />
            {l}
          </label>
        ))}
      </Disclosure>
      <Disclosure title="Seller">
        <Check checked={!!f.topRated} onChange={(on) => update({ topRated: on || undefined })} label="Top Rated sellers only" />
        <Check checked={f.minSellerPct === 98} onChange={(on) => update({ minSellerPct: on ? 98 : undefined })} label="98%+ positive feedback" />
      </Disclosure>
      <Disclosure title="Show only" defaultOpen={!!(f.sold || f.auth || f.refurb || f.sale || f.lowPrice)}>
        <Check checked={!!f.sold} onChange={(on) => update({ sold: on || undefined })} label="Sold items" />
        <Check checked={!!f.auth} onChange={(on) => update({ auth: on || undefined })} label="Authenticity Guarantee" />
        <Check checked={!!f.refurb} onChange={(on) => update({ refurb: on || undefined })} label="Certified refurbished" />
        <Check checked={!!f.sale} onChange={(on) => update({ sale: on || undefined })} label="On sale" />
        <Check checked={!!f.lowPrice} onChange={(on) => update({ lowPrice: on || undefined })} label="Low price" />
      </Disclosure>
    </div>
  );
}
