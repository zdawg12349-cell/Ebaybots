import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, HandCoins, Megaphone, PencilLine, XCircle, Send, RotateCw, Bot as BotIcon, Ticket } from 'lucide-react';
import type { UserListing } from '../../../sim/types';
import { auctionFor } from '../../../sim/market';
import { endListing, revisePrice, sendOfferToWatchers, stopAutoRelist } from '../../../sell/sell';
import { activePromo } from '../../../sell/promote';
import { offerThresholds, setListingAutoOffers } from '../../../sell/offerRules';
import { addCouponToTitle, createCoupon, removeCoupon } from '../../../sell/coupons';
import { couponVisible, normalizeCode, COUPON_MAX_PCT } from '../../../pricing/coupons';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { Countdown, Modal, Field } from '../../components/ui';
import { money, timeLeft } from '../../format';

/** The listing's coupon: make one, put it in the title, or take it off. */
function CouponBox({ L, onCreate }: { L: UserListing; onCreate: () => void }) {
  const c = L.coupon && !L.coupon.used ? L.coupon : null;
  if (!c)
    return (
      <button className="btn-ghost btn-sm w-full border border-line" onClick={onCreate}>
        <Ticket size={14} className="text-bb-orange" /> Make a coupon
      </button>
    );
  const shown = couponVisible(L);
  return (
    <div className="rounded-xl bg-bb-orange/10 px-3 py-2 text-xs text-fg-2" data-testid="coupon-box">
      <div className="flex items-center gap-1.5">
        <Ticket size={14} className="text-bb-orange" />
        <strong className="text-fg">
          Coupon {c.code}: {money(c.off)} off
        </strong>
        <span className="ml-auto text-fg-3">paid {money(c.paid ?? c.off)}</span>
      </div>
      <p className="mt-1">{shown ? '✓ It’s in your title, so buyers can see it.' : 'Buyers can’t see it yet. Add it to your title.'}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {!shown && (
          <button
            className="btn-primary btn-sm"
            onClick={() => {
              const r = addCouponToTitle(L.id);
              if (!r.ok) return toast(r.error ?? 'Couldn’t add it', undefined, 'error');
              toast('Added to your title', r.shortened ? 'Your title was shortened a little to fit (80 characters max).' : undefined, 'success');
            }}
          >
            Auto add to title
          </button>
        )}
        <button
          className="btn-ghost btn-sm border border-line"
          onClick={() => {
            const r = removeCoupon(L.id);
            if (!r.ok) return toast(r.error ?? 'Couldn’t remove it', undefined, 'error');
            toast('Coupon removed', `${money(c.paid ?? c.off)} came back to your balance.`, 'success');
          }}
        >
          Remove coupon
        </button>
      </div>
    </div>
  );
}

export function MyListingPanel({ L }: { L: UserListing }) {
  const store = useGame((st) => st.store);
  const now = useNow(1000);
  const offers = useGame((s) => s.botOffers.filter((o) => o.listingId === L.id && o.status === 'pending').length);
  const sale = useGame((s) => s.sales.find((x) => x.listingId === L.id));
  const [revise, setRevise] = useState(false);
  const [watchOffer, setWatchOffer] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  const [cCode, setCCode] = useState('');
  const [cOff, setCOff] = useState(String(Math.max(1, Math.round(L.price * 0.05))));
  const [cErr, setCErr] = useState('');
  const [aa, setAa] = useState(L.autoAccept ? String(L.autoAccept) : '');
  const [ad, setAd] = useState(L.autoDecline ? String(L.autoDecline) : '');
  useGame((s) => s.settings.offerRules);
  const rules = offerThresholds(L);
  const [price, setPrice] = useState(String(L.price));
  const [wPrice, setWPrice] = useState(String(Math.floor(L.price * 0.9)));
  const [err, setErr] = useState('');
  const a = L.format === 'auction' ? auctionFor(L, now) : null;
  const active = L.status === 'active' && now < L.end;
  const promo = activePromo(L, now);
  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-center justify-between">
        <span className="badge bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20 dark:text-violet-200">Your listing</span>
        <span className="text-xs font-semibold text-fg-3 uppercase">{active ? 'Active' : L.status}</span>
      </div>
      <div className="flex items-end justify-between">
        <div>
          <div className="text-xs font-semibold text-fg-3">{a ? (a.bidCount ? 'Current bid' : 'Starting bid') : 'Price'}</div>
          <div className="text-3xl font-black">{money(a ? a.price : L.price)}</div>
          {a && (
            <div className="text-sm text-fg-2">
              {a.bidCount} bids{L.reserve > 0 && (a.reserveMet ? ' · reserve met' : ' · reserve not met')}
            </div>
          )}
          {a && L.buyNow ? (
            <div className="text-sm text-fg-2">{a.bidCount ? `Buy It Now (${money(L.buyNow)}) ended with the first bid` : `Buy It Now ${money(L.buyNow)} until the first bid`}</div>
          ) : null}
        </div>
        {active && (
          <div className="text-right text-sm">
            <div className="text-xs text-fg-3">Time left</div>
            <Countdown end={L.end} compact className="font-semibold" />
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-surface-2 p-2">
          <Eye size={14} className="mx-auto text-fg-3" />
          <div className="font-bold">{L.views}</div>
          <div className="text-[11px] text-fg-3">views</div>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <Heart size={14} className="mx-auto text-fg-3" />
          <div className="font-bold">{L.watchers}</div>
          <div className="text-[11px] text-fg-3">watchers</div>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <HandCoins size={14} className="mx-auto text-fg-3" />
          <div className="font-bold">{offers}</div>
          <div className="text-[11px] text-fg-3">offers</div>
        </div>
      </div>
      {active && promo && L.promo && (
        <div className="flex items-center gap-2 rounded-xl bg-bb-violet-50 px-3 py-2 text-xs font-semibold text-bb-violet dark:bg-bb-violet/15 dark:text-violet-200">
          <Megaphone size={14} /> {promo.name} promotion · {timeLeft(L.promo.until - now)} left
        </div>
      )}
      {active && L.relist && L.relist.left > 0 && (
        <div role="note" aria-label="Automatic relist" className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-fg-2">
          <RotateCw size={14} className="mt-0.5 shrink-0 text-fg-3" />
          <span className="flex-1">
            <strong className="text-fg">Automatic relist on:</strong> if it doesn’t sell it goes back up, up to {L.relist.left} more time{L.relist.left === 1 ? '' : 's'}
            {L.relist.dropPct ? `, ${L.relist.dropPct}% cheaper each time${L.relist.floor > 0.99 ? ` (not below ${money(L.relist.floor)})` : ''}` : ' at the same price'}.
            {L.relist.done > 0 && ` Relisted ${L.relist.done} time${L.relist.done === 1 ? '' : 's'} so far.`}{' '}
            <button className="link font-semibold" onClick={() => stopAutoRelist(L.id)}>
              Turn off
            </button>
          </span>
        </div>
      )}
      {!active && L.relistedAs && (
        <Link to={`/itm/${L.relistedAs}`} className="btn-ghost w-full">
          <RotateCw size={14} /> Relisted automatically — view the new listing
        </Link>
      )}
      {active && L.format === 'bin' && L.acceptsOffers && (
        <div className="flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-fg-2" data-testid="auto-offers">
          <BotIcon size={14} className="mt-0.5 shrink-0 text-fg-3" />
          <span className="flex-1">
            <strong className="text-fg">Automatic offers:</strong>{' '}
            {rules.accept || rules.decline
              ? [rules.accept && `accept ${money(rules.accept)}+`, rules.decline && `decline under ${money(rules.decline)}`].filter(Boolean).join(' · ')
              : 'off, every offer waits for you'}
            {(rules.acceptFrom === 'store' || rules.declineFrom === 'store') && ' (store rule)'}.{' '}
            <button className="link font-semibold" onClick={() => setAutoOpen(true)}>
              Change
            </button>
          </span>
        </div>
      )}
      {active && L.format === 'bin' && <CouponBox L={L} onCreate={() => (setCErr(''), setCouponOpen(true))} />}
      {sale && (
        <Link to={`/sale/${sale.id}`} className="btn-primary w-full">
          Sold for {money(sale.price)} — view order
        </Link>
      )}
      {active && (
        <div className="grid grid-cols-2 gap-2">
          {L.format === 'bin' && (
            <button className="btn-secondary btn-sm" onClick={() => setRevise(true)}>
              <PencilLine size={14} /> Revise price
            </button>
          )}
          {L.format === 'bin' && (
            <button className="btn-secondary btn-sm" onClick={() => setWatchOffer(true)} disabled={!L.watcherIds.length}>
              <Send size={14} /> Offer to watchers
            </button>
          )}
          <Link to={`/promote/${L.id}`} className="btn-secondary btn-sm">
            <Megaphone size={14} /> {promo ? `${promo.name}: upgrade` : 'Promote'}
          </Link>
          <button
            className="btn-ghost btn-sm border border-line text-bb-red"
            onClick={() => {
              const r = endListing(L.id);
              if (!r.ok) toast(r.error ?? 'Can’t end', undefined, 'error');
            }}
          >
            <XCircle size={14} /> End listing
          </button>
        </div>
      )}
      <Link to="/sh/active" className="link block text-center text-sm font-semibold">
        Manage in Seller Hub
      </Link>
      {store && (
        <Link to={`/str/${store.slug}`} className="link block text-center text-xs" data-testid="listing-store-link">
          In your store: {store.name}
        </Link>
      )}
      <Modal
        open={couponOpen}
        onClose={() => setCouponOpen(false)}
        title="Make a coupon for this listing"
        size="sm"
        footer={
          <button
            className="btn-primary"
            onClick={() => {
              const r = createCoupon(L.id, cCode, Number(cOff));
              if (!r.ok) return setCErr(r.error ?? 'Invalid');
              toast('Coupon made', `${normalizeCode(cCode)}: ${money(Number(cOff))} off. Press “Auto add to title” so buyers see it.`, 'success');
              setCouponOpen(false);
            }}
          >
            Make it for {money(Number(cOff) || 0)}
          </button>
        }
      >
        <div className="space-y-3">
          <Field label="Coupon code (name it)" htmlFor="cp-code" hint="3–12 letters or numbers, e.g. SAVE5">
            <input id="cp-code" className="input uppercase" value={cCode} maxLength={12} onChange={(e) => setCCode(normalizeCode(e.target.value))} placeholder="SAVE5" />
          </Field>
          <Field label="Amount off ($)" htmlFor="cp-off" hint={`Up to 30% of your ${money(L.price)} price (${money(Math.floor(L.price * COUPON_MAX_PCT * 100) / 100)})`} error={cErr || undefined}>
            <input id="cp-off" className="input" inputMode="decimal" value={cOff} onChange={(e) => setCOff(e.target.value)} />
          </Field>
          <p className="rounded-xl bg-surface-2 p-3 text-xs text-fg-2">
            A coupon costs its amount, paid now. When a buyer uses it, that money pays for their discount, so you only pay for it once. If the listing ends without anyone using it, you get the money
            back. Buyers only see coupons that are in the title.
          </p>
        </div>
      </Modal>
      <Modal
        open={autoOpen}
        onClose={() => setAutoOpen(false)}
        title="Automatic offers for this listing"
        size="sm"
        footer={
          <button
            className="btn-primary"
            onClick={() => {
              const r = setListingAutoOffers(L.id, Number(aa) || 0, Number(ad) || 0);
              if (!r.ok) return setErr(r.error ?? 'Invalid');
              setErr('');
              toast('Automatic offers saved', undefined, 'success');
              setAutoOpen(false);
            }}
          >
            Save
          </button>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-fg-2">
            Leave a box empty to use your store-wide rule from{' '}
            <Link to="/sh/offers" className="link">
              Seller Hub › Offers
            </Link>
            . Your price is {money(L.price)}.
          </p>
          <Field label="Auto-accept offers at or above ($)" htmlFor="lp-aa">
            <input id="lp-aa" className="input" inputMode="decimal" value={aa} onChange={(e) => setAa(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Auto-decline offers below ($)" htmlFor="lp-ad" error={err || undefined}>
            <input id="lp-ad" className="input" inputMode="decimal" value={ad} onChange={(e) => setAd(e.target.value)} placeholder="Optional" />
          </Field>
        </div>
      </Modal>
      <Modal
        open={revise}
        onClose={() => setRevise(false)}
        title="Revise price"
        size="sm"
        footer={
          <button
            className="btn-primary"
            onClick={() => {
              const r = revisePrice(L.id, Number(price));
              if (!r.ok) return setErr(r.error ?? 'Invalid');
              toast('Price updated', `Now ${money(Number(price))}. Watchers get a price-drop alert if it’s lower.`, 'success');
              setRevise(false);
            }}
          >
            Save
          </button>
        }
      >
        <Field label="New Buy It Now price" error={err} htmlFor="rev-price">
          <input id="rev-price" data-autofocus className="input" inputMode="decimal" value={price} onChange={(e) => (setPrice(e.target.value.replace(/[^0-9.]/g, '')), setErr(''))} />
        </Field>
      </Modal>
      <Modal
        open={watchOffer}
        onClose={() => setWatchOffer(false)}
        title="Send offer to watchers"
        size="sm"
        footer={
          <button
            className="btn-primary"
            onClick={() => {
              const r = sendOfferToWatchers(L.id, Number(wPrice));
              if (!r.ok) return setErr(r.error ?? 'Invalid');
              setWatchOffer(false);
            }}
          >
            Send offer
          </button>
        }
      >
        <p className="mb-3 text-sm text-fg-2">
          {L.watcherIds.length} bot{L.watcherIds.length === 1 ? ' is' : 's are'} watching. Send them all a one-time discount; the first to accept buys it. Offers expire in 20 minutes.
        </p>
        <Field label="Offer price" error={err} htmlFor="w-price">
          <input id="w-price" data-autofocus className="input" inputMode="decimal" value={wPrice} onChange={(e) => (setWPrice(e.target.value.replace(/[^0-9.]/g, '')), setErr(''))} />
        </Field>
      </Modal>
    </div>
  );
}
