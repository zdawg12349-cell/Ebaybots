import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Truck, RotateCcw, Gavel, Zap, MapPin, Tag, HandHeart } from 'lucide-react';
import { getItem, CONDITION_SHORT } from '../../catalog';
import type { Listing, UserListing } from '../../sim/types';
import { activePromo } from '../../sell/promote';
import { auctionFor, sellerOf, watcherCount, isActive, listingOutcome, isTopRatedPlus } from '../../sim/market';
import { toggleWatch } from '../../sim/actions';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { coverPhoto } from '../../images/photos';
import { ItemImage } from './ItemImage';
import { TopRatedBadge, TopRatedPlusBadge } from './ui';
import { cx, money, timeLeft, compact, dateShort } from '../format';
import { AUTH_THRESHOLD } from '../../checkout/checkout';
import { lowPriceOf } from '../../pricing/lowPrice';
import { listingCharity } from '../../sell/charity';
import { pickupOf } from '../../shipping/delivery';

export type CardVariant = 'grid' | 'list' | 'rail';

function WatchButton({ L, className }: { L: Listing; className?: string }) {
  const on = useGame((s) => s.watchlist.some((w) => w.listingId === L.id));
  if (L.kind === 'user') return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleWatch(L);
      }}
      aria-pressed={on}
      aria-label={on ? 'Remove from Watchlist' : 'Add to Watchlist'}
      className={cx('grid h-9 w-9 place-items-center rounded-full bg-white/95 text-bb-ink shadow-md transition hover:scale-105 dark:bg-surface-3 dark:text-fg', className)}
    >
      <Heart size={17} className={cx(on && 'fill-bb-red text-bb-red')} />
    </button>
  );
}

function ListingCardInner({ L, variant = 'grid', sponsored, sold }: { L: Listing; variant?: CardVariant; sponsored?: boolean; sold?: boolean }) {
  const now = useNow(L.format === 'auction' ? 1000 : 15000);
  const item = getItem(L.itemId);
  const a = L.format === 'auction' ? auctionFor(L, now) : null;
  const price = a ? a.price : L.price;
  const left = L.end - now;
  const ended = !isActive(L, now);
  const outcome = sold || ended ? listingOutcome(L, now) : null;
  const seller = variant === 'list' ? sellerOf(L) : null;
  const watchers = watcherCount(L, now);
  const mine = a?.myStatus;
  const authOk = item.authEligible && price >= AUTH_THRESHOLD;
  const href = `/itm/${L.id}`;
  // the player's Premium promotion: a highlighted card
  const highlight = L.kind === 'user' && !!activePromo(L as UserListing, now)?.highlight;
  const low = !outcome ? lowPriceOf(L, now) : null;
  const charity = listingCharity(L);
  const lowBadge = low && (
    <span className="badge bg-bb-green-600 text-white" title={`${low.pct}% below the usual ${money(low.usual)} (price + shipping)`} data-testid="low-price">
      <Tag size={11} aria-hidden /> Low price!
    </span>
  );
  const title = (
    <h3 className={cx('line-clamp-2 font-medium text-fg group-hover:underline', variant === 'rail' ? 'text-[13px] leading-snug' : 'text-sm leading-snug')}>
      {sponsored && <span className="mr-1 align-middle text-[10px] font-semibold tracking-wide text-fg-3 uppercase">Sponsored</span>}
      {L.title}
    </h3>
  );
  const priceBlock = (
    <div>
      {outcome ? (
        <div className="text-lg font-bold">
          <span className={outcome.sold ? 'text-bb-green' : 'text-fg-3 line-through'}>{money(outcome.sold ? outcome.price : price)}</span>
          <div className="text-xs font-medium text-fg-3">{outcome.sold ? `Sold ${dateShort(L.end)}` : 'Ended — not sold'}</div>
        </div>
      ) : (
        <>
          <div className={cx('font-bold text-fg tabular-nums', variant === 'rail' ? 'text-base' : 'text-lg')}>{money(price)}</div>
          {!a && L.wasPrice > L.price && (
            <div className="text-xs text-fg-3 tabular-nums">
              Was <s>{money(L.wasPrice)}</s> · <span className="font-semibold text-bb-red">{Math.round((1 - L.price / L.wasPrice) * 100)}% off</span>
            </div>
          )}
          {a ? (
            <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-fg-2">
              <span>{a.bidCount ? `${a.bidCount} bid${a.bidCount > 1 ? 's' : ''}` : 'No bids'}</span>
              <span aria-hidden>·</span>
              <span className={cx('tabular-nums', left < 60000 ? 'font-bold text-bb-red' : left < 300000 ? 'font-semibold text-bb-orange' : '')}>{timeLeft(left)}</span>
              {L.buyNow && !a.bidCount ? <span className="w-full text-fg-2">or Buy It Now {money(L.buyNow)}</span> : null}
            </div>
          ) : (
            <div className="text-xs text-fg-2">Buy It Now{L.acceptsOffers && <span> or Best Offer</span>}</div>
          )}
        </>
      )}
    </div>
  );
  const meta = (
    <div className="space-y-0.5 text-xs text-fg-2">
      <div className={cx(L.shipping === 0 && 'font-semibold text-fg')}>
        {L.shipping === 0 ? (
          <span className="inline-flex items-center gap-1">
            <Truck size={12} aria-hidden /> Free shipping
          </span>
        ) : (
          `+${money(L.shipping)} shipping`
        )}
      </div>
      {variant !== 'rail' && L.returns === '30d' && (
        <div className="inline-flex items-center gap-1">
          <RotateCcw size={12} aria-hidden /> Free returns
        </div>
      )}
    </div>
  );
  const badges = (
    <div className="flex flex-wrap gap-1">
      {mine === 'winning' && <span className="badge bg-bb-green-600 text-white">You're winning</span>}
      {mine === 'outbid' && <span className="badge bg-bb-red-600 text-white">Outbid</span>}
      {authOk && variant !== 'rail' && <span className="badge bg-bb-teal-50 text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal-100">✓ Authenticity Guarantee</span>}
      {L.kind === 'user' && <span className="badge bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20 dark:text-violet-200">Your listing</span>}
      {charity && (
        <span className="badge bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-200" title={`${Math.round(charity.pct * 100)}% of the sale goes to charity`}>
          <HandHeart size={11} aria-hidden /> Charity
        </span>
      )}
    </div>
  );

  if (variant === 'list') {
    return (
      <article className={cx('group relative flex gap-4 border-b border-line py-4', highlight && 'rounded-xl bg-bb-violet-50/60 px-3 dark:bg-bb-violet/10')}>
        <Link to={href} className="relative block h-36 w-36 shrink-0 overflow-hidden rounded-xl sm:h-48 sm:w-48" tabIndex={-1} aria-hidden>
          <ItemImage desc={coverPhoto(L)} alt="" className="h-full w-full" />
        </Link>
        <div className="min-w-0 flex-1 space-y-1.5">
          <Link to={href} className="block">
            {title}
          </Link>
          <div className="text-xs text-fg-3">
            {CONDITION_SHORT[L.condition]}
            {L.refurbished && ' · Certified refurbished'} · {item.brand}
          </div>
          <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
            {priceBlock}
            {meta}
          </div>
          {lowBadge}
          {badges}
          {!outcome && pickupOf(L) && (
            <div className="inline-flex items-center gap-1 text-xs text-fg-2">
              <MapPin size={12} aria-hidden /> Local pickup available
            </div>
          )}
          {seller && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
              <span>
                {seller.handle} ({compact(seller.feedbackScore)}) {seller.positivePct}%
              </span>
              {isTopRatedPlus(L) ? <TopRatedPlusBadge small /> : seller.level === 'top' && <TopRatedBadge small />}
              <span className="inline-flex items-center gap-0.5">
                <MapPin size={11} aria-hidden /> {seller.city.cc === 'US' ? `${seller.city.name}, ${seller.city.region}` : seller.city.country}
              </span>
              {watchers >= 8 && !outcome && <span className="font-semibold text-bb-red">{watchers} watchers</span>}
            </div>
          )}
        </div>
        <WatchButton L={L} className="absolute top-4 right-0" />
      </article>
    );
  }

  return (
    <article className={cx('group relative', variant === 'rail' ? 'w-44 shrink-0 sm:w-52' : '')}>
      <Link to={href} className="block">
        <div className={cx('relative aspect-square overflow-hidden rounded-2xl', highlight && 'ring-2 ring-bb-violet ring-offset-2 ring-offset-surface')}>
          <ItemImage desc={coverPhoto(L)} alt={L.title} className="h-full w-full transition duration-300 group-hover:scale-[1.03]" />
          <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
            {a && left > 0 && left < 3600000 && (
              <span className="badge bg-bb-ink/85 text-white backdrop-blur">
                <Gavel size={11} /> {timeLeft(left)}
              </span>
            )}
            {lowBadge}
            {!a && watchers >= 15 && !outcome && (
              <span className="badge bg-bb-red-600 text-white">
                <Zap size={11} /> {watchers} watching
              </span>
            )}
          </div>
        </div>
        <div className="mt-2 space-y-1">
          {title}
          <div className="text-xs text-fg-3">
            {CONDITION_SHORT[L.condition]}
            {L.refurbished && ' · Refurbished'}
          </div>
          {priceBlock}
          {meta}
          {variant === 'grid' && badges}
        </div>
      </Link>
      <WatchButton L={L} className="absolute top-2 right-2 opacity-90 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100" />
    </article>
  );
}

export const ListingCard = memo(ListingCardInner);

export function ListingCardSkeleton({ variant = 'grid' }: { variant?: CardVariant }) {
  if (variant === 'list')
    return (
      <div className="flex gap-4 border-b border-line py-4">
        <div className="skeleton h-36 w-36 rounded-xl sm:h-48 sm:w-48" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-4 w-3/4 rounded" />
          <div className="skeleton h-3 w-1/3 rounded" />
          <div className="skeleton h-6 w-24 rounded" />
        </div>
      </div>
    );
  return (
    <div className={cx(variant === 'rail' && 'w-44 shrink-0 sm:w-52')}>
      <div className="skeleton aspect-square rounded-2xl" />
      <div className="skeleton mt-2 h-4 w-5/6 rounded" />
      <div className="skeleton mt-1.5 h-5 w-1/3 rounded" />
    </div>
  );
}
