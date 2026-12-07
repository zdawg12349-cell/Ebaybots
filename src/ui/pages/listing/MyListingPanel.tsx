import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, HandCoins, Megaphone, PencilLine, XCircle, Send, RotateCw } from 'lucide-react';
import type { UserListing } from '../../../sim/types';
import { auctionFor } from '../../../sim/market';
import { endListing, revisePrice, sendOfferToWatchers, stopAutoRelist } from '../../../sell/sell';
import { activePromo } from '../../../sell/promote';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { Countdown, Modal, Field } from '../../components/ui';
import { money, timeLeft } from '../../format';

export function MyListingPanel({ L }: { L: UserListing }) {
  const now = useNow(1000);
  const offers = useGame((s) => s.botOffers.filter((o) => o.listingId === L.id && o.status === 'pending').length);
  const sale = useGame((s) => s.sales.find((x) => x.listingId === L.id));
  const [revise, setRevise] = useState(false);
  const [watchOffer, setWatchOffer] = useState(false);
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
