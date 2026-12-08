import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Search, Store as StoreIcon, Users, Star } from 'lucide-react';
import { useGame } from '../../store/game';
import { getCategory, getItem } from '../../catalog';
import { mySellerView } from '../../sim/market';
import { ME } from '../../sim/auction';
import { ListingCard } from '../components/ListingCard';
import { MyAvatar } from '../components/Avatar';
import { EmptyState } from '../components/ui';
import { cx } from '../format';
import { useTitle } from '../hooks';
import { THEME_BG } from './seller/StoreTab';

/** The player's store page: banner, about, featured items and every active listing. */
export default function StorePage() {
  const { slug = '' } = useParams();
  const store = useGame((s) => (s.store && s.store.slug === slug ? s.store : null));
  const listings = useGame((s) => s.listings);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  useTitle(store ? store.name : 'Store not found');
  const active = useMemo(() => listings.filter((l) => l.status === 'active' && l.sellerId === ME), [listings]);
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    for (const L of active) {
      const top = getItem(L.itemId).topId;
      m.set(top, (m.get(top) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [active]);
  if (!store)
    return (
      <EmptyState
        page
        icon={<StoreIcon size={26} />}
        title="Store not found"
        body="This store doesn’t exist, or it has a new name."
        action={
          <Link to="/" className="btn-primary">
            Back to BotBay
          </Link>
        }
      />
    );
  const me = mySellerView();
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = active.filter((L) => (!cat || getItem(L.itemId).topId === cat) && words.every((w) => L.title.toLowerCase().includes(w)));
  const featured = store.featured.map((id) => active.find((l) => l.id === id)).filter((l) => !!l);
  const closed = store.status !== 'open';
  return (
    <div className="space-y-6" data-testid="store-page">
      <section className="card overflow-hidden">
        <div className={cx('h-28 bg-gradient-to-br sm:h-36', THEME_BG[store.theme])} />
        <div className="flex flex-wrap items-end gap-4 px-5 pb-5">
          <MyAvatar size={80} className="-mt-10 rounded-2xl ring-4 ring-surface" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-black tracking-tight">{store.name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 text-sm text-fg-2">
              <Link to={`/usr/${ME}`} className="hover:underline">
                {me.handle}
              </Link>
              <span className="inline-flex items-center gap-1">
                <Star size={13} className="text-bb-orange" /> {me.positivePct}% positive ({me.feedbackScore})
              </span>
              <span className="inline-flex items-center gap-1">
                <Users size={13} /> {store.followers.length} follower{store.followers.length === 1 ? '' : 's'}
              </span>
              <span>{active.length} items for sale</span>
            </div>
          </div>
        </div>
        {(store.about || closed) && (
          <div className="border-t border-line px-5 py-4 text-sm text-fg-2">
            {closed && <p className="mb-1 font-semibold text-bb-red">This store is closed right now. Its listings are still for sale.</p>}
            {store.about && <p className="whitespace-pre-line">{store.about}</p>}
          </div>
        )}
      </section>

      {featured.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold">Featured</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="store-featured">
            {featured.map((L) => (
              <ListingCard key={L!.id} L={L!} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">All items</h2>
          <label className="relative ml-auto w-full sm:w-72">
            <span className="sr-only">Search this store</span>
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
            <input className="input pl-9" placeholder="Search this store" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        {cats.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2">
            <button className={cx('chip', !cat && 'chip-on')} onClick={() => setCat(null)} aria-pressed={!cat}>
              All ({active.length})
            </button>
            {cats.map(([id, n]) => (
              <button key={id} className={cx('chip', cat === id && 'chip-on')} onClick={() => setCat(id)} aria-pressed={cat === id}>
                {getCategory(id)?.name ?? id} ({n})
              </button>
            ))}
          </div>
        )}
        {shown.length === 0 ? (
          <EmptyState icon={<StoreIcon size={26} />} title={active.length ? 'No matches' : 'Nothing for sale right now'} body={active.length ? 'Try another search.' : 'Check back soon.'} />
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {shown.map((L) => (
              <ListingCard key={L.id} L={L} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
