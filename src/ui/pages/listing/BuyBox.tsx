import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, ShoppingCart, HandCoins, Gavel, CheckCircle2, AlertTriangle, Trophy, Clock } from 'lucide-react';
import type { Listing } from '../../../sim/types';
import { auctionFor, buyNowPrice, isActive, listingOutcome } from '../../../sim/market';
import { minNextBid, ME } from '../../../sim/auction';
import { addToCart, toggleWatch, placeBid, offersOn, offersLeft, acceptCounter, declineCounter, withdrawOffer, stockOf, buyAuctionNow, myUnits } from '../../../sim/actions';
import { DEAL_LIMIT, isSaleEvent, type DealStock } from '../../../pricing/deals';
import { acceptSecondChance, declineSecondChance } from '../../../sim/secondChance';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { bidIncrement } from '../../../pricing/market';
import { Modal, Countdown } from '../../components/ui';
import { OfferModal } from './OfferModal';
import { BidHistoryModal } from './BidHistoryModal';
import { cx, money, dateTime } from '../../format';

export function BuyBox({ L }: { L: Listing }) {
  const now = useNow(1000);
  const active = isActive(L, now);
  const watching = useGame((s) => s.watchlist.some((w) => w.listingId === L.id));
  const cartLine = useGame((s) => s.cart.find((c) => c.listingId === L.id));
  const purchase = useGame((s) => s.purchases.find((p) => p.listingId === L.id));
  const sco = useGame((s) => s.secondChance.find((o) => o.listingId === L.id && (o.status === 'open' || o.status === 'accepted')));
  useGame((s) => s.offers.length + s.auctions.length); // re-render on new offers/bids
  const offers = offersOn(L.id);
  const nav = useNavigate();
  const [offerOpen, setOfferOpen] = useState(false);
  const [counterTo, setCounterTo] = useState<number | undefined>();
  const [histOpen, setHistOpen] = useState(false);

  const stock = active ? stockOf(L, now) : null;
  if (purchase && !(stock && stock.canBuy > 0)) {
    return (
      <div className="card space-y-3 p-5">
        <div className="flex items-center gap-2 font-bold text-bb-green">
          <CheckCircle2 size={20} /> You bought this item for {money(purchase.price)}
        </div>
        {isSaleEvent(L) && myUnits(L.id) >= DEAL_LIMIT && (
          <p className="text-sm text-fg-2">
            You bought {myUnits(L.id)}: that’s the limit of {DEAL_LIMIT} per buyer for this deal.
          </p>
        )}
        <Link to={`/order/${purchase.id}`} className="btn-primary w-full">
          View order & tracking
        </Link>
      </div>
    );
  }

  if (cartLine?.lockedPrice !== undefined) {
    return (
      <div className="card space-y-3 border-bb-green/40 bg-green-50/50 p-5 dark:bg-green-500/5">
        <div className="flex items-center gap-2 font-bold text-bb-green">
          <Trophy size={20} />{' '}
          {cartLine.reason === 'auction'
            ? 'You won this auction!'
            : cartLine.reason === 'buynow'
              ? 'It’s yours: you used Buy It Now'
              : sco?.status === 'accepted'
                ? 'Second Chance Offer accepted'
                : 'Your offer was accepted!'}
        </div>
        <p className="text-sm text-fg-2">
          Pay <strong>{money(cartLine.lockedPrice)}</strong> + {L.shipping ? money(L.shipping) : 'free'} shipping to complete your purchase.
        </p>
        <button className="btn-primary btn-lg w-full" onClick={() => nav(`/checkout?buy=${L.id}`)}>
          Pay now
        </button>
      </div>
    );
  }

  const watchBtn = (
    <button className={cx('btn w-full border-2', watching ? 'border-bb-red/40 text-bb-red' : 'border-line text-fg-2 hover:border-fg-3')} onClick={() => toggleWatch(L)} aria-pressed={watching}>
      <Heart size={16} className={cx(watching && 'fill-bb-red')} /> {watching ? 'Watching' : 'Add to Watchlist'}
    </button>
  );

  if (sco?.status === 'open') return <SecondChanceBox L={L} id={sco.id} price={sco.price} expiresAt={sco.expiresAt} reason={sco.reason} />;

  if (!active) {
    const o = listingOutcome(L, now);
    return (
      <div className="card space-y-3 p-5">
        <div className="flex items-center gap-2 font-semibold text-fg-2">
          <Clock size={18} /> This listing has ended
        </div>
        <div className="text-2xl font-bold">
          {o.sold ? (
            <>
              <span className="text-bb-green">{money(o.price)}</span> <span className="text-base font-medium text-fg-3">sold {o.toMe ? 'to you' : ''}</span>
            </>
          ) : (
            <span className="text-fg-3">Not sold</span>
          )}
        </div>
        <p className="text-xs text-fg-3">Ended {dateTime(Math.min(L.end, L.soldAt ?? L.end))}</p>
      </div>
    );
  }

  if (L.format === 'auction') return <AuctionBox L={L} watchBtn={watchBtn} onHistory={() => setHistOpen(true)} histOpen={histOpen} closeHist={() => setHistOpen(false)} />;

  const latest = offers[0];
  const left = offersLeft(L.id);
  const buyNow = () => {
    const r = addToCart(L);
    if (!r.ok && !r.error?.includes('already')) return toast(r.error ?? 'Could not buy', undefined, 'error');
    nav(`/checkout?buy=${L.id}`);
  };
  return (
    <div className="card space-y-4 p-5">
      <div>
        <div className="text-xs font-semibold text-fg-3">Price</div>
        <div className="text-3xl font-black tracking-tight">{money(L.price)}</div>
        {L.wasPrice > L.price && (
          <div className="mt-0.5 text-sm text-fg-2">
            Was <s>{money(L.wasPrice)}</s> ·{' '}
            <span className="font-semibold text-bb-red">
              Save {money(L.wasPrice - L.price)} ({Math.round((1 - L.price / L.wasPrice) * 100)}% off)
            </span>
          </div>
        )}
        {L.drop && L.price === L.drop.price && (
          <div className="mt-0.5 text-sm text-fg-2" data-testid="price-cut">
            📉 Price cut from <s>{money(L.drop.from)}</s> <span className="font-semibold text-bb-green">(−{money(L.drop.from - L.price)})</span>
          </div>
        )}
        {L.acceptsOffers && !stock && <div className="text-sm text-fg-2">or Best Offer</div>}
        {stock && <DealStockBar stock={stock} />}
      </div>
      {latest && <OfferStatus o={latest} onCounter={(v) => (setCounterTo(v), setOfferOpen(true))} />}
      <div className="space-y-2.5">
        <button className="btn-primary btn-lg w-full" onClick={buyNow}>
          Buy It Now
        </button>
        {cartLine ? (
          <Link to="/cart" className="btn-secondary w-full">
            <ShoppingCart size={16} /> See in cart
          </Link>
        ) : (
          <button
            className="btn-secondary w-full"
            onClick={() => {
              const r = addToCart(L);
              if (r.ok) toast('Added to cart', L.title, 'success', '/cart');
              else toast(r.error ?? 'Could not add', undefined, 'error');
            }}
          >
            <ShoppingCart size={16} /> Add to cart
          </button>
        )}
        {L.acceptsOffers && !stock && (
          <button className="btn-secondary w-full" disabled={left <= 0 || latest?.status === 'pending'} onClick={() => (setCounterTo(undefined), setOfferOpen(true))}>
            <HandCoins size={16} /> {latest?.status === 'pending' ? 'Offer pending…' : left <= 0 ? 'No offers left' : 'Make offer'}
          </button>
        )}
        {watchBtn}
      </div>
      <OfferModal L={L} open={offerOpen} onClose={() => setOfferOpen(false)} counterTo={counterTo} />
    </div>
  );
}

/** A seller's Second Chance Offer on an auction the player didn't win. */
function SecondChanceBox({ L, id, price, expiresAt, reason }: { L: Listing; id: string; price: number; expiresAt: number; reason: 'outbid' | 'reserve' }) {
  const nav = useNavigate();
  return (
    <div className="card space-y-3 border-bb-violet/40 bg-bb-violet-50/60 p-5 dark:bg-bb-violet/10" role="region" aria-label="Second Chance Offer">
      <div className="flex items-center gap-2 font-bold text-bb-violet dark:text-violet-200">
        <Gavel size={20} /> Second Chance Offer
      </div>
      <p className="text-sm text-fg-2">
        {reason === 'reserve' ? 'The auction ended below the seller’s reserve, but your bid came close.' : 'You didn’t win, but the seller has another one.'} They’ll sell it to you at your highest
        bid:
      </p>
      <div className="text-3xl font-black tracking-tight">
        {money(price)} <span className="text-base font-medium text-fg-3">+ {L.shipping ? money(L.shipping) : 'free'} shipping</span>
      </div>
      <div className="text-xs text-fg-3">
        Expires in <Countdown end={expiresAt} compact />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-primary flex-1"
          onClick={() => {
            const r = acceptSecondChance(id);
            if (!r.ok) return toast(r.error ?? 'Not available', undefined, 'error');
            nav(`/checkout?buy=${L.id}`);
          }}
        >
          Buy for {money(price)}
        </button>
        <button className="btn-secondary" onClick={() => declineSecondChance(id)}>
          No thanks
        </button>
      </div>
    </div>
  );
}

/** Units left in a seller-run sale, and the per-buyer limit. */
function DealStockBar({ stock }: { stock: DealStock }) {
  const soldPct = Math.round(((stock.qty - stock.left) / stock.qty) * 100);
  return (
    <div className="mt-2 space-y-1" aria-label="Deal stock">
      <div className="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={soldPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${soldPct}% claimed`}>
        <div className="h-full rounded-full bg-bb-red-600" style={{ width: `${soldPct}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-fg-2">
        <span>
          <strong className={cx(stock.left <= 3 && 'text-bb-red')}>{stock.left <= 3 ? `Only ${stock.left} left` : `${stock.left} available`}</strong> · {stock.qty - stock.left} sold
        </span>
        <span>Limit {DEAL_LIMIT} per buyer</span>
      </div>
      {stock.mine > 0 && (
        <div className="text-xs font-semibold text-bb-green">
          You bought {stock.mine} · {stock.canBuy > 0 ? `you can buy ${stock.canBuy} more` : 'that’s your limit'}
        </div>
      )}
    </div>
  );
}

function OfferStatus({ o, onCounter }: { o: ReturnType<typeof offersOn>[number]; onCounter: (v: number) => void }) {
  const now = useNow(1000);
  if (o.status === 'pending')
    return (
      <div className="rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-500/10">
        <div className="font-semibold text-amber-800 dark:text-amber-200">Your offer of {money(o.amount)} is pending</div>
        <div className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-200/80">The seller usually responds within minutes.</div>
        <button className="link mt-1 text-xs" onClick={() => withdrawOffer(o.id)}>
          Withdraw offer
        </button>
      </div>
    );
  if (o.status === 'countered' && o.counter !== undefined)
    return (
      <div className="space-y-2 rounded-xl bg-bb-violet-50 p-3 text-sm dark:bg-bb-violet/15">
        <div className="font-semibold text-bb-violet dark:text-violet-200">
          Seller countered: {money(o.counter)} <span className="font-normal">(you offered {money(o.amount)})</span>
        </div>
        {o.reply && <p className="text-xs whitespace-pre-line text-fg-2 italic">“{o.reply}”</p>}
        {o.expiresAt && <div className="text-xs text-fg-3">Expires in {Math.max(0, Math.ceil((o.expiresAt - now) / 60000))} min</div>}
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary btn-sm"
            onClick={() => {
              const r = acceptCounter(o.id);
              if (!r.ok) toast(r.error ?? 'Not available', undefined, 'error');
            }}
          >
            Accept {money(o.counter)}
          </button>
          <button className="btn-secondary btn-sm" onClick={() => onCounter(o.counter!)}>
            Counter
          </button>
          <button className="btn-ghost btn-sm" onClick={() => declineCounter(o.id)}>
            Decline
          </button>
        </div>
      </div>
    );
  if (o.status === 'declined')
    return (
      <div className="rounded-xl bg-surface-2 p-3 text-sm">
        <div className="font-semibold text-fg-2">Your offer of {money(o.amount)} was declined</div>
        {o.reply && <p className="mt-0.5 text-xs whitespace-pre-line text-fg-3 italic">“{o.reply}”</p>}
      </div>
    );
  if (o.status === 'expired') return <div className="rounded-xl bg-surface-2 p-3 text-sm text-fg-2">Your last offer expired.</div>;
  return null;
}

function AuctionBox({ L, watchBtn, onHistory, histOpen, closeHist }: { L: Listing; watchBtn: React.ReactNode; onHistory: () => void; histOpen: boolean; closeHist: () => void }) {
  const now = useNow(500);
  const a = auctionFor(L, now);
  const min = minNextBid(a, L);
  const [bid, setBid] = useState('');
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<number | null>(null);
  const inc = bidIncrement(a.price);
  const bn = buyNowPrice(L, now);
  const nav = useNavigate();
  const quick = a.highBidder === ME ? [] : [min, min + inc, min + inc * 3].map((v) => Math.round(v * 100) / 100);
  const review = (v: number) => {
    if (!Number.isFinite(v) || v <= 0) return setErr('Enter a valid bid.');
    if (a.highBidder !== ME && v < min) return setErr(`Enter ${money(min)} or more.`);
    setErr('');
    setConfirm(v);
  };
  const doBid = () => {
    if (confirm === null) return;
    const r = placeBid(L, confirm);
    setConfirm(null);
    if (!r.ok) return setErr(r.error ?? 'Bid failed');
    setBid('');
    if (r.status === 'winning') toast('You’re the high bidder!', `Your max bid: ${money(confirm)}. We’ll bid for you up to that amount.`, 'success');
    else toast('You’ve been outbid', 'Another bidder’s automatic bid is higher. Try again?', 'warn');
  };
  const left = L.end - now;
  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-fg-3">{a.bidCount ? 'Current bid' : 'Starting bid'}</div>
          <div className="text-3xl font-black tracking-tight tabular-nums">{money(a.price)}</div>
          <button className="link text-sm" onClick={onHistory}>
            {a.bidCount} bid{a.bidCount === 1 ? '' : 's'}
          </button>
          {L.reserve > 0 && <span className={cx('ml-2 text-xs font-semibold', a.reserveMet ? 'text-bb-green' : 'text-bb-orange')}>{a.reserveMet ? 'Reserve met' : 'Reserve not met'}</span>}
        </div>
        <div className="text-right">
          <div className="text-xs font-semibold text-fg-3">Time left</div>
          <Countdown end={L.end} className="text-lg" compact />
          <div className="text-[11px] text-fg-3">Ends {dateTime(L.end)}</div>
        </div>
      </div>
      {bn !== null && a.highBidder !== ME && (
        <div className="space-y-2 rounded-xl border-2 border-bb-teal/40 p-3" role="region" aria-label="Buy It Now">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">Or skip the bidding</span>
            <span className="text-xl font-black tabular-nums">{money(bn)}</span>
          </div>
          <button
            className="btn-primary w-full"
            onClick={() => {
              const r = buyAuctionNow(L);
              if (!r.ok) return toast(r.error ?? 'Not available', undefined, 'error');
              nav(`/checkout?buy=${L.id}`);
            }}
          >
            <ShoppingCart size={16} /> Buy It Now
          </button>
          <p className="text-[11px] text-fg-3">Available until the first bid. Buying ends the auction straight away.</p>
        </div>
      )}
      {left < 60000 && left > 0 && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-bb-red dark:bg-red-500/10">Final seconds — snipers strike now!</div>}
      {a.myStatus === 'winning' && (
        <div className="flex items-start gap-2 rounded-xl bg-green-50 p-3 text-sm text-bb-green dark:bg-green-500/10">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <div>
            <div className="font-semibold">You’re the high bidder</div>
            <div className="text-xs">Your maximum bid: {money(a.myMax)}. You can raise it any time.</div>
          </div>
        </div>
      )}
      {a.myStatus === 'outbid' && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-bb-red dark:bg-red-500/10">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <div className="font-semibold">You’ve been outbid</div>
            <div className="text-xs">Your max was {money(a.myMax)}. Increase your bid to stay in it.</div>
          </div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          review(Number(bid));
        }}
        className="space-y-2"
      >
        <label htmlFor="bid" className="text-xs font-semibold text-fg-2">
          {a.highBidder === ME ? `Raise your maximum (more than ${money(a.myMax)})` : `Enter ${money(min)} or more`}
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="absolute top-1/2 left-3.5 -translate-y-1/2 text-fg-3">$</span>
            <input
              id="bid"
              inputMode="decimal"
              className={cx('input pl-7 font-semibold', err && 'input-error')}
              value={bid}
              onChange={(e) => (setBid(e.target.value.replace(/[^0-9.]/g, '')), setErr(''))}
              placeholder={min.toFixed(2)}
              aria-describedby="bid-help"
            />
          </div>
          <button type="submit" className="btn-primary">
            <Gavel size={16} /> Place bid
          </button>
        </div>
        {err && (
          <p className="text-xs font-medium text-bb-red" role="alert">
            {err}
          </p>
        )}
        <p id="bid-help" className="text-[11px] text-fg-3">
          Enter the most you’re willing to pay. We’ll bid for you in increments of {money(inc)}, only as much as needed to keep you in the lead.
        </p>
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <button type="button" key={q} className="chip" onClick={() => review(q)}>
                Bid {money(q)}
              </button>
            ))}
          </div>
        )}
      </form>
      {watchBtn}
      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title="Confirm your bid"
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button className="btn-primary" data-autofocus onClick={doBid}>
              Confirm bid
            </button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-fg-2">Your max bid</span>
            <strong>{confirm !== null && money(confirm)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-fg-2">Shipping</span>
            <span>{L.shipping ? money(L.shipping) : 'Free'}</span>
          </div>
          <p className="pt-2 text-xs text-fg-3">By confirming, you commit to buy this item if you’re the winning bidder (simulated money).</p>
        </div>
      </Modal>
      <BidHistoryModal L={L} open={histOpen} onClose={closeHist} />
    </div>
  );
}
