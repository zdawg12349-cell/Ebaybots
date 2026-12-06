import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Store, PackageCheck } from 'lucide-react';
import { getItem, categoryPath, getCategory } from '../../../catalog';
import { currentPrice } from '../../../sim/market';
import type { Listing } from '../../../sim/types';
import { ListingCard } from '../../components/ListingCard';
import { EmptyState } from '../../components/ui';
import { searchHref } from '../../searchUrl';
import { cx, money, ago } from '../../format';

type Sort = 'best' | 'ending' | 'newest' | 'price_asc' | 'price_desc';
const SORTS: [Sort, string][] = [
  ['best', 'Best match'],
  ['ending', 'Ending soonest'],
  ['newest', 'Newly listed'],
  ['price_asc', 'Price: lowest first'],
  ['price_desc', 'Price: highest first'],
];

const topCat = (L: Listing) => categoryPath(getItem(L.itemId).categoryId)[0]?.id ?? '';
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * A seller's items for sale, browsable like a little store: search within the seller's
 * items, narrow to one of their store categories, and sort.
 */
export function SellerItems({ listings, now, empty }: { listings: Listing[]; now: number; empty: React.ReactNode }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [sort, setSort] = useState<Sort>('best');

  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const L of listings) n.set(topCat(L), (n.get(topCat(L)) ?? 0) + 1);
    return [...n.entries()].filter(([id]) => id).sort((a, b) => b[1] - a[1]);
  }, [listings]);

  const shown = useMemo(() => {
    const qw = words(q);
    const price = (L: Listing) => (L.format === 'bin' ? L.price : currentPrice(L, now)) + L.shipping;
    const out = listings.filter((L) => (cat === 'all' || topCat(L) === cat) && (qw.length === 0 || qw.every((w) => L.title.toLowerCase().includes(w))));
    if (sort === 'ending') out.sort((a, b) => a.end - b.end);
    else if (sort === 'newest') out.sort((a, b) => b.start - a.start);
    else if (sort === 'price_asc') out.sort((a, b) => price(a) - price(b));
    else if (sort === 'price_desc') out.sort((a, b) => price(b) - price(a));
    return out;
  }, [listings, q, cat, sort, now]);

  if (listings.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search this seller’s items</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Search this seller’s items" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-2">
          Sort
          <select className="input w-auto py-2" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {cats.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Store categories">
          <button className={cx('chip', cat === 'all' && 'chip-on')} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
            All <span className="text-fg-3">{listings.length}</span>
          </button>
          {cats.map(([id, n]) => (
            <button key={id} className={cx('chip', cat === id && 'chip-on')} aria-pressed={cat === id} onClick={() => setCat(id)}>
              {getCategory(id)?.name ?? id} <span className="text-fg-3">{n}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-fg-2" aria-live="polite">
        {shown.length === listings.length ? `${listings.length} item${listings.length === 1 ? '' : 's'}` : `${shown.length} of ${listings.length} items`}
      </p>
      {shown.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((L) => (
            <ListingCard key={L.id} L={L} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Store size={26} />}
          title="No items match"
          body="Try another word or category."
          action={
            <button
              className="btn-secondary"
              onClick={() => {
                setQ('');
                setCat('all');
              }}
            >
              Show all items
            </button>
          }
        />
      )}
    </div>
  );
}

export interface SoldEntry {
  id: string;
  title: string;
  price: number;
  t: number;
}

/** Recently sold items, newest first, each linking to sold listings like it. */
export function SoldList({ entries, now }: { entries: SoldEntry[]; now: number }) {
  if (entries.length === 0) return <EmptyState icon={<PackageCheck size={26} />} title="Nothing sold yet" body="Sold items show up here." />;
  return (
    <ul className="card divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className="flex items-center gap-3 p-4 text-sm">
          <PackageCheck size={18} className="shrink-0 text-bb-green" aria-hidden />
          <div className="min-w-0 flex-1">
            <Link to={searchHref({ q: e.title, sold: true })} className="line-clamp-1 font-medium hover:underline">
              {e.title}
            </Link>
            <div className="text-xs text-fg-3">Sold {ago(e.t, now)}</div>
          </div>
          <span className="shrink-0 font-semibold tabular-nums">{money(e.price)}</span>
        </li>
      ))}
    </ul>
  );
}
