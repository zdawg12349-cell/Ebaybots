import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, TrendingDown, ShoppingCart, Trash2 } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { getListing, currentPrice, isActive, auctionFor, sellerOf } from '../../../sim/market';
import { toggleWatch, addToCart, inCart } from '../../../sim/actions';
import { coverPhoto } from '../../../images/photos';
import { CONDITION_SHORT } from '../../../catalog';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState, Countdown } from '../../components/ui';
import { money, cx } from '../../format';
import { TabHeader } from './MyBotBay';

type Sort = 'ending' | 'recent' | 'price' | 'drop';
type Filter = 'all' | 'active' | 'ended' | 'auction' | 'bin';

export default function Watchlist() {
  const watch = useGame((s) => s.watchlist);
  useGame((s) => s.cart.length);
  const now = useNow(1000);
  const [sort, setSort] = useState<Sort>('ending');
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(() => {
    return watch
      .map((w) => {
        const L = getListing(w.listingId);
        if (!L) return null;
        const price = currentPrice(L, now);
        return { w, L, price, active: isActive(L, now), drop: w.priceAtAdd - price };
      })
      .filter((r): r is NonNullable<typeof r> => !!r);
  }, [watch, now]);
  const shown = rows
    .filter((r) => (filter === 'all' ? true : filter === 'active' ? r.active : filter === 'ended' ? !r.active : filter === 'auction' ? r.L.format === 'auction' : r.L.format === 'bin'))
    .sort((a, b) =>
      sort === 'ending' ? Number(!a.active) - Number(!b.active) || a.L.end - b.L.end : sort === 'recent' ? b.w.addedAt - a.w.addedAt : sort === 'price' ? a.price - b.price : b.drop - a.drop,
    );
  if (!watch.length)
    return (
      <div>
        <TabHeader title="Watchlist" />
        <EmptyState
          icon={<Heart size={26} />}
          title="Your watchlist is empty"
          body="Tap the heart on any listing to keep an eye on it. We’ll tell you when the price drops or it’s ending soon."
          action={
            <Link to="/" className="btn-primary">
              Find something
            </Link>
          }
        />
      </div>
    );
  return (
    <div>
      <TabHeader title="Watchlist" sub={`${rows.filter((r) => r.active).length} active · ${rows.filter((r) => !r.active).length} ended`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', 'active', 'ended', 'auction', 'bin'] as Filter[]).map((f) => (
          <button key={f} className={cx('chip', filter === f && 'chip-on')} onClick={() => setFilter(f)} aria-pressed={filter === f}>
            {{ all: 'All', active: 'Active', ended: 'Ended', auction: 'Auctions', bin: 'Buy It Now' }[f]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm text-fg-2">
          Sort
          <select className="input h-9 w-auto py-0" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="ending">Ending soonest</option>
            <option value="recent">Recently added</option>
            <option value="price">Price: lowest first</option>
            <option value="drop">Biggest price drop</option>
          </select>
        </label>
      </div>
      <ul className="card divide-y divide-line">
        {shown.map(({ w, L, price, active, drop }) => {
          const a = L.format === 'auction' ? auctionFor(L, now) : null;
          return (
            <li key={w.listingId} className={cx('flex flex-wrap items-center gap-4 p-4', !active && 'opacity-60')}>
              <Link to={`/itm/${L.id}`}>
                <ItemImage desc={coverPhoto(L)} alt="" className="h-24 w-24 rounded-xl" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={`/itm/${L.id}`} className="line-clamp-2 text-sm font-medium hover:underline">
                  {L.title}
                </Link>
                <div className="mt-0.5 text-xs text-fg-3">
                  {CONDITION_SHORT[L.condition]} · {sellerOf(L).handle}
                </div>
                <div className="mt-1 text-xs">
                  {active ? <Countdown end={L.end} compact className={cx(L.end - now < 5 * 60_000 && 'font-semibold text-bb-red')} /> : <span className="font-semibold">Ended</span>}
                </div>
                {drop > 0.5 && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-green-50 px-1.5 py-0.5 text-xs font-semibold text-bb-green dark:bg-green-500/10">
                    <TrendingDown size={12} /> {money(drop)} lower than when you saved it
                  </div>
                )}
              </div>
              <div className="text-right">
                <div className="text-lg font-bold tabular-nums">{money(price)}</div>
                <div className="text-xs text-fg-3">{a ? `${a.bidCount} bids` : L.acceptsOffers ? 'or Best Offer' : 'Buy It Now'}</div>
              </div>
              <div className="flex w-full justify-end gap-2 sm:w-40 sm:flex-col">
                {active && L.format === 'bin' && (
                  <button
                    className="btn-primary btn-sm"
                    disabled={inCart(L.id)}
                    onClick={() => {
                      const r = addToCart(L);
                      if (!r.ok) toast(r.error ?? 'Couldn’t add', undefined, 'error');
                      else toast('Added to cart', L.title, 'success', '/cart');
                    }}
                  >
                    <ShoppingCart size={14} /> {inCart(L.id) ? 'In cart' : 'Add to cart'}
                  </button>
                )}
                {active && L.format === 'auction' && (
                  <Link to={`/itm/${L.id}`} className="btn-primary btn-sm">
                    Bid
                  </Link>
                )}
                <button className="btn-ghost btn-sm" onClick={() => toggleWatch(L)}>
                  <Trash2 size={14} /> Remove
                </button>
              </div>
            </li>
          );
        })}
        {!shown.length && <li className="p-8 text-center text-sm text-fg-3">Nothing matches this filter.</li>}
      </ul>
    </div>
  );
}
