import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2, Bookmark, BookmarkMinus, Lock, AlertCircle, ShieldCheck, Package, Percent, MapPin } from 'lucide-react';
import { combinePolicy } from '../../shipping/combined';
import { priceOrder } from '../../checkout/pricing';
import { volumeEligible, volumePolicy } from '../../pricing/volume';
import { cartRows, removeFromCart, toggleSaveForLater, type CartRow } from '../../sim/actions';
import { sellerOf } from '../../sim/market';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { simNow } from '../../store/game';
import { CONDITION_SHORT } from '../../catalog';
import { coverPhoto } from '../../images/photos';
import { ItemImage } from '../components/ItemImage';
import { EmptyState, TopRatedBadge } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx, timeLeft } from '../format';
import { round2 } from '../../pricing/market';

export default function CartPage() {
  useTitle('Shopping cart');
  useGame((s) => s.cart);
  const wallet = useGame((s) => s.wallet);
  useNow(5000);
  const nav = useNavigate();
  const rows = cartRows();
  const active = rows.filter((r) => !r.saved);
  const saved = rows.filter((r) => r.saved);
  const payable = active.filter((r) => r.available);
  const subtotal = round2(payable.reduce((a, r) => a + r.price, 0));
  const priced = priceOrder(payable.map((r) => ({ listingId: r.listing.id, price: r.price, shipping: r.shipping })));
  const combined = { groups: priced.combinedGroups, saved: priced.combinedSaved };
  const shipping = round2(priced.lines.reduce((a, l) => a + l.shipping, 0));
  const total = round2(subtotal - priced.volumeSaved + shipping);
  const groups = new Map<string, CartRow[]>();
  for (const r of active) {
    const k = r.listing.sellerId;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  if (!rows.length)
    return (
      <EmptyState
        page
        icon={<ShoppingCart size={28} />}
        title="You don't have any items in your cart."
        body="Find something you love: auctions ending soon, daily deals, or that one thing you saw earlier."
        action={
          <Link to="/" className="btn-primary">
            Start shopping
          </Link>
        }
      />
    );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-6">
        <h1 className="text-2xl font-black tracking-tight">Shopping cart</h1>
        {active.length === 0 && <p className="rounded-2xl bg-surface-2 p-5 text-sm text-fg-2">Everything is saved for later. Move something back to your cart to check out.</p>}
        {[...groups.entries()].map(([sid, list]) => {
          const s = sellerOf(list[0].listing);
          const policy = combinePolicy(sid);
          const g = combined.groups.find((x) => x.sellerId === sid);
          const vol = volumePolicy(sid);
          const vg = priced.volumeGroups.find((x) => x.sellerId === sid);
          const volCount = list.filter((r) => !r.locked && volumeEligible(r.listing)).length;
          const pk = priced.sellers.find((x) => x.sellerId === sid)?.pickup;
          return (
            <section key={sid} className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-5 py-3 text-sm">
                <span className="text-fg-3">Seller:</span>
                <Link to={`/usr/${sid}`} className="font-semibold hover:underline">
                  {s.handle}
                </Link>
                <span className="text-fg-3">({s.feedbackScore.toLocaleString()})</span>
                {s.level === 'top' && <TopRatedBadge small />}
              </div>
              <ul className="divide-y divide-line">
                {list.map((r) => (
                  <Line key={r.listing.id} r={r} />
                ))}
              </ul>
              {policy && (
                <div
                  role="note"
                  aria-label="Combined shipping"
                  className={cx('flex items-start gap-2 border-t border-line px-5 py-3 text-xs', g ? 'bg-green-50 text-fg dark:bg-green-500/10' : 'text-fg-2')}
                >
                  <Package size={14} className={cx('mt-0.5 shrink-0', g ? 'text-bb-green' : 'text-fg-3')} />
                  {g ? (
                    <span>
                      <strong>Combined shipping:</strong> {g.listingIds.length} items ship together in one package, saving {money(g.saved)}.
                    </span>
                  ) : (
                    <span>
                      This seller combines shipping: buy more from them in one checkout and each extra item ships {Math.round(policy.pct * 100)}% cheaper. Sale items and items that go through
                      authentication ship on their own.
                    </span>
                  )}
                </div>
              )}
              {vol && volCount > 0 && (
                <div
                  role="note"
                  aria-label="Volume discount"
                  className={cx('flex items-start gap-2 border-t border-line px-5 py-3 text-xs', vg ? 'bg-green-50 text-fg dark:bg-green-500/10' : 'text-fg-2')}
                >
                  <Percent size={14} className={cx('mt-0.5 shrink-0', vg ? 'text-bb-green' : 'text-fg-3')} />
                  {vg ? (
                    <span>
                      <strong>Volume discount:</strong> {vg.listingIds.length} items, {Math.round(vg.rate * 100)}% off each, saving {money(vg.saved)}.
                      {vg.listingIds.length === 2 && ` Add one more of their items to save ${Math.round(vol.three * 100)}%.`}
                    </span>
                  ) : (
                    <span>
                      <strong>
                        Buy 2, save {Math.round(vol.two * 100)}% · Buy 3+, save {Math.round(vol.three * 100)}%
                      </strong>{' '}
                      on this seller’s Buy It Now items.{' '}
                      <Link to={`/usr/${sid}`} className="link">
                        See their other items
                      </Link>
                    </span>
                  )}
                </div>
              )}
              {pk && (
                <div role="note" aria-label="Local pickup" className="flex items-start gap-2 border-t border-line px-5 py-3 text-xs text-fg-2">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-fg-3" />
                  <span>
                    Local pickup available at checkout: {pk.place}, {pk.km} km from you. Collect it yourself and pay no shipping.
                  </span>
                </div>
              )}
            </section>
          );
        })}
        {saved.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-bold">Saved for later ({saved.length})</h2>
            <ul className="card divide-y divide-line">
              {saved.map((r) => (
                <Line key={r.listing.id} r={r} />
              ))}
            </ul>
          </section>
        )}
      </div>
      <aside className="lg:sticky lg:top-28 lg:self-start">
        <div className="card space-y-3 p-5">
          <div className="flex justify-between text-sm">
            <span className="text-fg-2">Items ({payable.length})</span>
            <span className="tabular-nums">{money(subtotal)}</span>
          </div>
          {priced.volumeSaved > 0 && (
            <div className="flex justify-between text-sm text-bb-green">
              <span>Volume discount</span>
              <span className="tabular-nums">−{money(priced.volumeSaved)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-fg-2">Shipping</span>
            <span className="tabular-nums">{shipping ? money(shipping) : 'Free'}</span>
          </div>
          {combined.saved > 0 && (
            <div className="flex justify-between text-sm text-bb-green">
              <span>Combined shipping saved</span>
              <span className="tabular-nums">−{money(combined.saved)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-line pt-3 text-lg font-bold">
            <span>Subtotal</span>
            <span className="tabular-nums">{money(total)}</span>
          </div>
          <button className="btn-primary btn-lg w-full" disabled={!payable.length} onClick={() => nav('/checkout')}>
            Go to checkout
          </button>
          <div className={cx('rounded-xl p-3 text-xs', wallet >= total ? 'bg-surface-2 text-fg-2' : 'bg-red-50 text-bb-red dark:bg-red-500/10')}>
            BotBay balance: <strong>{money(wallet)}</strong>
            {wallet < total && ' — not enough for everything in your cart. Sell something or remove items.'}
          </div>
          <p className="flex items-start gap-2 text-xs text-fg-3">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-bb-teal" /> Purchase protected by the BotBay Money Back Guarantee. Simulated money only.
          </p>
        </div>
      </aside>
    </div>
  );
}

function Line({ r }: { r: CartRow }) {
  const L = r.listing;
  const nav = useNavigate();
  return (
    <li className={cx('flex gap-4 p-5', !r.available && 'opacity-70')}>
      <Link to={`/itm/${L.id}`} className="shrink-0" tabIndex={-1} aria-hidden>
        <ItemImage desc={coverPhoto(L)} alt="" className="h-24 w-24 rounded-xl sm:h-28 sm:w-28" />
      </Link>
      <div className="min-w-0 flex-1 space-y-1">
        <Link to={`/itm/${L.id}`} className="line-clamp-2 font-medium hover:underline">
          {L.title}
        </Link>
        <div className="text-xs text-fg-3">{CONDITION_SHORT[L.condition]}</div>
        {r.locked && (
          <div className="inline-flex items-center gap-1 rounded-md bg-green-50 px-1.5 py-0.5 text-xs font-semibold text-bb-green dark:bg-green-500/10">
            <Lock size={11} /> {r.reason === 'auction' ? 'You won this auction' : r.reason === 'buynow' ? 'Buy It Now on an auction' : 'Accepted offer'} — price locked
            {r.payBy ? `, pay within ${timeLeft(r.payBy - simNow())}` : ''}
          </div>
        )}
        {!r.available && (
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-bb-red">
            <AlertCircle size={12} /> This item is no longer available
          </div>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm">
          {r.available && !r.saved && (
            <button className="link font-semibold" onClick={() => nav(`/checkout?buy=${L.id}`)}>
              Buy it now
            </button>
          )}
          {!r.locked && (
            <button className="inline-flex items-center gap-1 text-fg-2 hover:text-fg" onClick={() => toggleSaveForLater(L.id)}>
              {r.saved ? <BookmarkMinus size={14} /> : <Bookmark size={14} />} {r.saved ? 'Move to cart' : 'Save for later'}
            </button>
          )}
          {!r.locked && (
            <button className="inline-flex items-center gap-1 text-fg-2 hover:text-bb-red" onClick={() => removeFromCart(L.id)}>
              <Trash2 size={14} /> Remove
            </button>
          )}
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg font-bold tabular-nums">{money(r.price)}</div>
        <div className="text-xs text-fg-3">{r.shipping ? `+${money(r.shipping)} shipping` : 'Free shipping'}</div>
        <div className="mt-1 text-xs text-fg-3">Qty 1</div>
      </div>
    </li>
  );
}
