import { useMemo, useState } from 'react';
import { BadgePercent } from 'lucide-react';
import { getItem } from '../../catalog';
import { TOP_CATEGORIES } from '../../catalog/taxonomy';
import { pickListings } from '../../search/query';
import { dealOf, DEAL_LIMIT, type Deal } from '../../pricing/deals';
import { stockOf } from '../../sim/actions';
import type { Listing } from '../../sim/types';
import { simNow } from '../../store/game';
import { ListingCard } from '../components/ListingCard';
import { useTitle } from '../hooks';
import { cx } from '../format';

export default function DealsPage() {
  useTitle('Daily Deals');
  const [cat, setCat] = useState<string>('all');
  const seed = Math.floor(Date.now() / 3600000);
  const deals = useMemo(() => {
    const now = simNow();
    const out: { L: Listing; deal: Deal }[] = pickListings((L) => (cat === 'all' || getItem(L.itemId).topId === cat) && !!dealOf(L, now), 5000, seed).map((L) => ({ L, deal: dealOf(L, now)! }));
    // big discounts on things people want first; a few per item type so one product can't fill the page
    const score = (x: { L: Listing; deal: Deal }) => x.deal.off * (0.6 + getItem(x.L.itemId).demand * 0.8);
    out.sort((a, b) => score(b) - score(a));
    const perItem = new Map<number, number>();
    return out
      .filter(({ L }) => {
        const n = perItem.get(L.itemId) ?? 0;
        perItem.set(L.itemId, n + 1);
        return n < 2;
      })
      .slice(0, 60);
  }, [cat, seed]);
  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-r from-orange-700 to-red-800 p-8 text-white">
        <h1 className="flex items-center gap-2 text-3xl font-black">
          <BadgePercent size={32} /> Daily Deals
        </h1>
        <p className="mt-1 text-white/90">Sales from trusted sellers, and listings priced at least 15% under recent sold prices. Refreshed every hour.</p>
        <p className="mt-1 text-sm text-white/80">
          Sales have limited stock and a limit of {DEAL_LIMIT} per buyer. Everyone sees these prices, so shoppers won’t pay much more for the same item elsewhere until a deal is over.
        </p>
      </div>
      <div className="scrollbar-none flex gap-2 overflow-x-auto">
        <button className={cx('chip shrink-0', cat === 'all' && 'chip-on')} onClick={() => setCat('all')}>
          All deals
        </button>
        {TOP_CATEGORIES.map((t) => (
          <button key={t.id} className={cx('chip shrink-0', cat === t.id && 'chip-on')} onClick={() => setCat(t.id)}>
            {t.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {deals.map(({ L, deal }) => (
          <div key={L.id} className="relative">
            <span className="absolute top-2 left-2 z-10 rounded-md bg-bb-red-600 px-1.5 py-0.5 text-xs font-bold text-white">
              {Math.round(deal.off * 100)}% {deal.kind === 'sale' ? 'off' : 'under market'}
            </span>
            <ListingCard L={L} />
            <StockLine L={L} />
          </div>
        ))}
      </div>
      {deals.length === 0 && <p className="py-10 text-center text-fg-3">No deals in this category right now. Check back soon.</p>}
    </div>
  );
}

function StockLine({ L }: { L: Listing }) {
  const s = stockOf(L);
  if (!s) return null;
  return (
    <div className="mt-1 text-xs text-fg-2">
      <span className={cx('font-semibold', s.left <= 3 && 'text-bb-red')}>{s.left <= 3 ? `Only ${s.left} left` : `${s.left} left`}</span> · {s.qty - s.left} sold
    </div>
  );
}
