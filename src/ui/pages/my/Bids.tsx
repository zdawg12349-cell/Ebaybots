import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gavel, HandCoins, Check, X, Undo2 } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { getListing, auctionFor, sellerOf } from '../../../sim/market';
import { acceptCounter, declineCounter, withdrawOffer } from '../../../sim/actions';
import { coverPhoto } from '../../../images/photos';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState, Tabs, Countdown } from '../../components/ui';
import { money, cx, ago } from '../../format';
import { TabHeader } from './MyBotBay';
import type { OfferStatus } from '../../../store/types';

const OFFER_LABEL: Record<OfferStatus, string> = {
  pending: 'Waiting for seller',
  accepted: 'Accepted: pay now',
  declined: 'Declined',
  countered: 'Seller countered',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
  purchased: 'Purchased',
};

export default function Bids() {
  const [tab, setTab] = useState<'bids' | 'offers'>('bids');
  const auctions = useGame((s) => s.auctions);
  const offers = useGame((s) => s.offers);
  const cart = useGame((s) => s.cart);
  const sco = useGame((s) => s.secondChance);
  const now = useNow(1000);
  const nav = useNavigate();
  const rows = auctions
    .map((a) => ({ a, L: getListing(a.listingId) }))
    .filter((x) => x.L)
    .map((x) => ({ ...x, s: auctionFor(x.L!, now) }))
    .sort((x, y) => Number(x.s.ended) - Number(y.s.ended) || x.L!.end - y.L!.end);
  const active = rows.filter((r) => !r.s.ended);
  const ended = rows.filter((r) => r.s.ended);
  return (
    <div>
      <TabHeader title="Bids & offers" />
      <Tabs
        tabs={[
          { id: 'bids', label: 'Bids', count: active.length },
          { id: 'offers', label: 'Offers', count: offers.filter((o) => o.status === 'pending' || o.status === 'countered' || o.status === 'accepted').length },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-5"
      />
      {tab === 'bids' &&
        (rows.length === 0 ? (
          <EmptyState
            icon={<Gavel size={26} />}
            title="No bids yet"
            body="Bid on an auction and track it here. Your max bid is kept secret and BotBay bids for you, just enough to stay ahead."
            action={
              <Link to="/search?fmt=auction&sort=ending" className="btn-primary">
                Auctions ending soon
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            {[
              ['Active', active],
              ['Ended', ended],
            ].map(([label, list]) =>
              (list as typeof rows).length ? (
                <section key={label as string}>
                  <h2 className="mb-2 text-sm font-bold text-fg-3 uppercase">{label as string}</h2>
                  <ul className="card divide-y divide-line">
                    {(list as typeof rows).map(({ a, L, s }) => {
                      const won = s.myStatus === 'won';
                      const paid = won && !cart.some((c) => c.listingId === L!.id);
                      return (
                        <li key={a.listingId} className="flex flex-wrap items-center gap-4 p-4">
                          <Link to={`/itm/${L!.id}`}>
                            <ItemImage desc={coverPhoto(L!)} alt="" className="h-20 w-20 rounded-xl" />
                          </Link>
                          <div className="min-w-0 flex-1">
                            <Link to={`/itm/${L!.id}`} className="line-clamp-2 text-sm font-medium hover:underline">
                              {L!.title}
                            </Link>
                            <div className="mt-1 text-xs text-fg-3">
                              {s.ended ? 'Ended' : <Countdown end={L!.end} compact />} · {s.bidCount} bids · Seller {sellerOf(L!).handle}
                            </div>
                            <div className="mt-1 text-xs text-fg-2">Your max bid: {money(s.myMax || Math.max(...a.bids.map((b) => b.max)))}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-lg font-bold tabular-nums">{money(s.price)}</div>
                            <span
                              className={cx(
                                'badge',
                                s.myStatus === 'winning' || won
                                  ? 'bg-green-50 text-bb-green dark:bg-green-500/10'
                                  : s.myStatus === 'outbid' || s.myStatus === 'lost'
                                    ? 'bg-red-50 text-bb-red dark:bg-red-500/10'
                                    : 'bg-surface-2 text-fg-2',
                              )}
                            >
                              {{ winning: 'Winning', outbid: 'Outbid', won: 'You won!', lost: 'Didn’t win', none: '—' }[s.myStatus]}
                            </span>
                          </div>
                          <div className="flex w-full justify-end gap-2 sm:w-auto">
                            {s.myStatus === 'outbid' && (
                              <Link to={`/itm/${L!.id}`} className="btn-primary btn-sm">
                                Bid again
                              </Link>
                            )}
                            {s.myStatus === 'winning' && (
                              <Link to={`/itm/${L!.id}`} className="btn-secondary btn-sm">
                                Raise max bid
                              </Link>
                            )}
                            {won && !paid && (
                              <button className="btn-primary btn-sm" onClick={() => nav(`/checkout?buy=${L!.id}`)}>
                                Pay now
                              </button>
                            )}
                            {won && paid && <span className="text-xs font-semibold text-bb-green">Paid</span>}
                            {(() => {
                              const o = sco.find((x) => x.listingId === L!.id && x.status === 'open');
                              return o ? (
                                <Link to={`/itm/${L!.id}`} className="btn-primary btn-sm">
                                  Second Chance Offer: {money(o.price)}
                                </Link>
                              ) : null;
                            })()}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null,
            )}
          </div>
        ))}
      {tab === 'offers' &&
        (offers.length === 0 ? (
          <EmptyState icon={<HandCoins size={26} />} title="No offers yet" body="Look for “or Best Offer” on Buy It Now listings and name your price. Sellers may accept, decline or counter." />
        ) : (
          <ul className="card divide-y divide-line">
            {offers.map((o) => {
              const L = getListing(o.listingId);
              if (!L) return null;
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-4 p-4">
                  <Link to={`/itm/${L.id}`}>
                    <ItemImage desc={coverPhoto(L)} alt="" className="h-20 w-20 rounded-xl" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/itm/${L.id}`} className="line-clamp-2 text-sm font-medium hover:underline">
                      {L.title}
                    </Link>
                    <div className="mt-1 text-xs text-fg-3">
                      Listed at {money(L.price)} · sent {ago(o.createdAt, now)} · round {o.round} of 3
                    </div>
                    {o.reply && <div className="mt-1 rounded-lg bg-surface-2 px-2 py-1 text-xs whitespace-pre-line text-fg-2">“{o.reply}”</div>}
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-fg-3">Your offer</div>
                    <div className="text-lg font-bold tabular-nums">{money(o.amount)}</div>
                    {o.status === 'countered' && o.counter && <div className="text-sm font-semibold text-bb-orange">Counter: {money(o.counter)}</div>}
                    <span
                      className={cx(
                        'badge mt-1',
                        o.status === 'accepted'
                          ? 'bg-green-50 text-bb-green dark:bg-green-500/10'
                          : o.status === 'countered'
                            ? 'bg-orange-50 text-bb-orange dark:bg-orange-500/10'
                            : o.status === 'pending'
                              ? 'bg-surface-2 text-fg-2'
                              : 'bg-surface-2 text-fg-3',
                      )}
                    >
                      {OFFER_LABEL[o.status]}
                    </span>
                  </div>
                  <div className="flex w-full flex-wrap justify-end gap-2">
                    {o.status === 'countered' && (
                      <>
                        <button
                          className="btn-primary btn-sm"
                          onClick={() => {
                            const r = acceptCounter(o.id);
                            if (!r.ok) toast(r.error ?? 'Couldn’t accept', undefined, 'error');
                            else nav(`/checkout?buy=${L.id}`);
                          }}
                        >
                          <Check size={14} /> Accept {money(o.counter!)}
                        </button>
                        <Link to={`/itm/${L.id}`} className="btn-secondary btn-sm">
                          Counter
                        </Link>
                        <button className="btn-ghost btn-sm" onClick={() => declineCounter(o.id)}>
                          <X size={14} /> Decline
                        </button>
                      </>
                    )}
                    {o.status === 'pending' && (
                      <button className="btn-ghost btn-sm" onClick={() => withdrawOffer(o.id)}>
                        <Undo2 size={14} /> Withdraw
                      </button>
                    )}
                    {o.status === 'accepted' && (
                      <button className="btn-primary btn-sm" onClick={() => nav(`/checkout?buy=${L.id}`)}>
                        Pay now
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}
