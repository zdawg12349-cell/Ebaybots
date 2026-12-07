import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Truck, RotateCcw, ShieldCheck, MapPin, MessageCircle, Flag, Eye, Heart, Store, BadgeCheck, Info, HelpCircle, Share2, Sparkles, Users, Tag, HandHeart, Zap, Percent } from 'lucide-react';
import { getItem, getCategory, getSpecifics, CONDITION_LABEL, CONDITION_HELP } from '../../catalog';
import { getBot, accountAgeDays } from '../../bots/botGen';
import { describeListing, conditionNote } from '../../bots/templates';
import { feedbackSummary, botFeedback } from '../../bots/profile';
import { getListing, sellerOf, watcherCount, viewCount, isActive, shippingEstimateMin, distanceFromHome, currentPrice, isUserListing, isTopRatedPlus } from '../../sim/market';
import { recordView, toggleSaveSeller, hasReported } from '../../sim/actions';
import { pickListings } from '../../search/query';
import { useShallow } from 'zustand/react/shallow';
import { useGame, toast, simNow } from '../../store/game';
import { useNow } from '../../store/clock';
import { listingPhotos } from '../../images/photos';
import { AUTH_THRESHOLD } from '../../checkout/checkout';
import type { Listing } from '../../sim/types';
import { Gallery } from '../components/Gallery';
import { PriceChart, condFilterFor } from '../components/PriceChart';
import { Rail } from '../components/Rail';
import { Breadcrumbs, TopRatedBadge, TopRatedPlusBadge, InfoTip, Stars, EmptyState } from '../components/ui';
import { BotAvatar, MyAvatar } from '../components/Avatar';
import { ContactModal } from '../components/ContactModal';
import { BuyBox } from './listing/BuyBox';
import { ReportModal } from './listing/ReportModal';
import { MyListingPanel } from './listing/MyListingPanel';
import { useTitle } from '../hooks';
import { searchHref } from '../searchUrl';
import { cx, money, compact, kmLabel, memberSince, ago, plural } from '../format';
import { CARRIERS } from '../../shipping/shipping';
import { combineBlocker, combinePolicy } from '../../shipping/combined';
import { freightOnly, pickupBlocker, sellerPickup, upgradeFees } from '../../shipping/delivery';
import { lowPriceOf } from '../../pricing/lowPrice';
import { volumeEligible, volumePolicy } from '../../pricing/volume';
import { charityById, listingCharity } from '../../sell/charity';

/** "Low price!": what the listing costs next to the usual price, with the too-good-to-be-true caveat. */
function LowPriceNote({ L, now }: { L: Listing; now: number }) {
  const low = lowPriceOf(L, now);
  if (!low) return null;
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-green-50 p-4 text-sm dark:bg-green-500/10" data-testid="low-price-note">
      <Tag size={18} className="mt-0.5 shrink-0 text-bb-green" />
      <div>
        <strong className="text-bb-green">Low price!</strong> {money(L.price + L.shipping)} with shipping is <strong>{low.pct}% below</strong> the usual {money(low.usual)} for this item in this
        condition. A price far under the going rate can also be a scam: check the seller’s feedback, the photos and the description before you buy.
      </div>
    </div>
  );
}

/** Faster shipping, local pickup and the seller's volume discount, as offered at checkout. */
function DeliveryInfo({ L }: { L: Listing }) {
  const item = getItem(L.itemId);
  const seller = sellerOf(L);
  const km = distanceFromHome(seller.city);
  const intl = seller.city.cc !== 'US';
  const fees = upgradeFees(item, km);
  const pick = sellerPickup(L.sellerId);
  const pickBlock = pickupBlocker(L, currentPrice(L));
  const vol = volumePolicy(L.sellerId);
  return (
    <>
      <div className="flex gap-3 p-4">
        <Zap size={18} className="mt-0.5 shrink-0 text-fg-3" />
        <div>
          <strong>Faster shipping at checkout:</strong>{' '}
          {freightOnly(item)
            ? 'not available (this item ships by freight).'
            : `${L.speed === 'expedited' ? 'Expedited is included' : `Expedited +${money(fees.expedited)}`}${intl ? ' · One-day isn’t available from outside the US' : ` · One-day +${money(L.speed === 'expedited' ? fees.oneday - fees.expedited : fees.oneday)}`}.`}
        </div>
      </div>
      <div className="flex gap-3 p-4" data-testid="pickup-info">
        <MapPin size={18} className="mt-0.5 shrink-0 text-fg-3" />
        <div>
          {pick && !pickBlock ? (
            <>
              <strong>Local pickup available:</strong> collect it for free from {pick.place} ({pick.km} km from you). Choose it at checkout.
            </>
          ) : pick ? (
            <>
              <strong>Local pickup:</strong> not for this item ({pickBlock}).
            </>
          ) : (
            <span className="text-fg-2">No local pickup: {pickBlock}.</span>
          )}
        </div>
      </div>
      {vol && (
        <div className="flex gap-3 p-4" data-testid="volume-info">
          <Percent size={18} className="mt-0.5 shrink-0 text-bb-green" />
          <div>
            <strong>Volume discount:</strong> Buy 2, save {Math.round(vol.two * 100)}% · Buy 3+, save {Math.round(vol.three * 100)}% on {seller.handle}’s Buy It Now items in one checkout.
            {!volumeEligible(L) && ' This item doesn’t count (sale items, auctions and items that go through authentication keep their price).'}{' '}
            {/* the combined-shipping note above already links to the seller's items */}
            {!combinePolicy(L.sellerId) && (
              <Link to={`/usr/${L.sellerId}`} className="link">
                See their other items
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function ListingPage() {
  const { id = '' } = useParams();
  const L = useMemo(() => getListing(id), [id]);
  useGame((s) => (id.startsWith('u') ? s.listings.find((l) => l.id === id) : null)); // live updates for my listings
  const live = id.startsWith('u') ? (getListing(id) as Listing | null) : L;
  useTitle(live?.title ?? 'Listing not found');
  useEffect(() => {
    if (live && live.kind !== 'user') recordView(live);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!live)
    return (
      <EmptyState
        page
        title="We looked everywhere."
        body="This listing doesn’t exist or was removed. It may have been taken down by BotBay Trust & Safety."
        action={
          <Link to="/" className="btn-primary">
            Back to home
          </Link>
        }
      />
    );
  return <ListingView key={live.id} L={live} />;
}

function ListingView({ L }: { L: Listing }) {
  const now = useNow(5000);
  const item = getItem(L.itemId);
  const leaf = getCategory(item.categoryId)!;
  const top = getCategory(item.topId)!;
  const seller = sellerOf(L);
  const bot = seller.bot;
  const mine = isUserListing(L);
  const active = isActive(L, now);
  const photos = useMemo(() => listingPhotos(L), [L]);
  const [contact, setContact] = useState(false);
  const [report, setReport] = useState(false);
  const savedSeller = useGame((s) => s.savedSellers.includes(L.sellerId));
  const threads = useGame(useShallow((s) => s.threads.filter((t) => t.listingId === L.id)));
  const watchers = watcherCount(L, now);
  const views = viewCount(L, now);
  const price = currentPrice(L, now);
  const authOk = item.authEligible && price >= AUTH_THRESHOLD && !mine;
  const est = shippingEstimateMin(L);
  const km = distanceFromHome(seller.city);
  const specifics = mine ? L.specifics : getSpecifics(item);
  const description = mine ? L.description : bot ? describeListing(L, item, bot) : '';
  const condNote = !mine && bot ? conditionNote(L, bot) : '';
  const carrier = seller.city.cc !== 'US' ? CARRIERS.intl : item.weight > 25 ? CARRIERS.freight : L.speed === 'expedited' ? CARRIERS.express : CARRIERS.ground;

  const rails = useMemo(() => {
    const t = simNow();
    const used = new Set<string>([L.id]);
    const take = (arr: Listing[], n: number) => arr.filter((x) => (used.has(x.id) ? false : (used.add(x.id), true))).slice(0, n);
    const similar = take(
      pickListings((x) => getItem(x.itemId).groupKey === item.groupKey || (getItem(x.itemId).categoryId === item.categoryId && getItem(x.itemId).brand === item.brand), 30, L.slot),
      14,
    );
    const sponsored = take(
      pickListings((x) => x.promoted && getItem(x.itemId).categoryId === item.categoryId, 20, L.slot + 1),
      10,
    );
    const band = [price * 0.5, price * 1.8];
    const alsoViewed = take(
      pickListings((x) => getItem(x.itemId).topId === item.topId && x.price >= band[0] && x.price <= band[1], 30, L.slot + 2),
      14,
    );
    const fromSeller = mine
      ? []
      : take(
          pickListings((x) => x.sellerId === L.sellerId, 20, L.slot + 3),
          14,
        );
    void t;
    return { similar, sponsored, alsoViewed, fromSeller };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L.id]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Link copied', 'Share this listing with… well, the bots.', 'success');
    } catch {
      toast('Couldn’t copy the link', undefined, 'error');
    }
  };

  return (
    <div className="space-y-10">
      <Breadcrumbs
        items={[
          { label: 'BotBay', to: '/' },
          { label: top.name, to: searchHref({ cat: top.id }) },
          { label: leaf.name, to: searchHref({ cat: leaf.id }) },
          { label: item.brand, to: searchHref({ cat: leaf.id, specifics: { Brand: [item.brand] } }) },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Gallery photos={photos} title={L.title} />
        </div>

        <div className="space-y-5">
          <div>
            <h1 className="text-xl leading-snug font-bold tracking-tight sm:text-2xl">{L.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-2">
              <span className="inline-flex items-center gap-1">
                <strong className="text-fg">Condition:</strong> {CONDITION_LABEL[L.condition]}
                <InfoTip text={CONDITION_HELP[L.condition]} />
              </span>
              {L.refurbished && <span className="badge bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">Certified refurbished</span>}
              {active && watchers > 0 && (
                <span className={cx('inline-flex items-center gap-1', watchers >= 10 && 'font-semibold text-bb-red')}>
                  <Heart size={14} /> {plural(watchers, 'watcher')}
                </span>
              )}
              {active && (
                <span className="inline-flex items-center gap-1 text-fg-3">
                  <Eye size={14} /> {compact(views)} views
                </span>
              )}
            </div>
            {condNote && <p className="mt-1.5 text-sm text-fg-3">“{condNote}”</p>}
            {L.disclosed.length > 0 && <p className="mt-1 text-sm font-medium text-bb-orange">Seller notes: does not include {L.disclosed.join(', ')}.</p>}
          </div>

          {!mine && active && <LowPriceNote L={L} now={now} />}
          {(() => {
            const ch = listingCharity(L);
            const c = ch && charityById(ch.id);
            return c ? (
              <div className="flex items-start gap-3 rounded-2xl bg-pink-50 p-4 text-sm dark:bg-pink-500/10" data-testid="charity-note">
                <HandHeart size={18} className="mt-0.5 shrink-0 text-pink-600" />
                <div>
                  <strong>Charity listing:</strong> {Math.round(ch!.pct * 100)}% of the sale price goes to <strong>{c.name}</strong>, which {c.cause}.
                </div>
              </div>
            ) : null;
          })()}

          {mine ? <MyListingPanel L={L} /> : <BuyBox L={L} />}

          {/* shipping, returns, payments */}
          <div className="card divide-y divide-line text-sm">
            <div className="flex gap-3 p-4">
              <Truck size={18} className="mt-0.5 shrink-0 text-fg-3" />
              <div>
                <div>
                  <strong>{L.shipping === 0 ? 'Free shipping' : `${money(L.shipping)} shipping`}</strong> · {L.speed === 'expedited' ? 'Expedited' : 'Standard'} via {carrier}
                </div>
                <div className="text-fg-2">
                  Estimated delivery in{' '}
                  <strong>
                    {est.min}–{est.max} minutes
                  </strong>{' '}
                  after payment (ships within {L.handlingMin} min)
                </div>
                <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-fg-3">
                  <MapPin size={12} /> Located in {seller.city.cc === 'US' ? `${seller.city.name}, ${seller.city.region}` : `${seller.city.name}, ${seller.city.country}`} · {kmLabel(km)} away
                </div>
                {!mine && combinePolicy(L.sellerId) && (
                  <div className="mt-1 text-xs text-fg-2">
                    <strong className="text-fg">Combined shipping:</strong>{' '}
                    {combineBlocker(L, currentPrice(L))
                      ? `this item ${combineBlocker(L, currentPrice(L))}.`
                      : `buy 2+ items from ${seller.handle} in one checkout and each extra item ships ${Math.round(combinePolicy(L.sellerId)!.pct * 100)}% cheaper.`}{' '}
                    <Link to={`/usr/${L.sellerId}`} className="link">
                      See their other items
                    </Link>
                  </div>
                )}
              </div>
            </div>
            {!mine && <DeliveryInfo L={L} />}
            <div className="flex gap-3 p-4">
              <RotateCcw size={18} className="mt-0.5 shrink-0 text-fg-3" />
              <div>
                {L.returns === '30d' ? (
                  <>
                    <strong>30-day returns.</strong> Seller pays return shipping.
                  </>
                ) : (
                  <>
                    <strong>Seller does not accept returns.</strong> You’re still covered if the item isn’t as described.
                  </>
                )}
              </div>
            </div>
            <div className="flex gap-3 p-4">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-bb-teal" />
              <div>
                <strong>BotBay Money Back Guarantee.</strong> Get the item you ordered or your money back.{' '}
                <Link to="/help/guarantee" className="link">
                  Learn more
                </Link>
              </div>
            </div>
            {authOk && (
              <div className="flex gap-3 bg-bb-teal-50/60 p-4 dark:bg-bb-teal/10">
                <BadgeCheck size={18} className="mt-0.5 shrink-0 text-bb-teal" />
                <div>
                  <strong>Authenticity Guarantee.</strong> This item ships to an independent authenticator first. If it fails inspection, you get a full refund.{' '}
                  <Link to="/auth-center" className="link">
                    How it works
                  </Link>
                </div>
              </div>
            )}
            <div className="flex gap-3 p-4 text-xs text-fg-3">
              <Info size={16} className="mt-0.5 shrink-0" />
              <div>Payments are simulated. No real card is ever charged.</div>
            </div>
          </div>

          {/* seller card */}
          <div className="card p-4">
            <div className="flex items-center gap-3">
              {seller.isMe ? <MyAvatar size={48} /> : <BotAvatar bot={bot} size={48} />}
              <div className="min-w-0 flex-1">
                <Link to={`/usr/${seller.isMe ? 'me' : seller.id}`} className="font-bold hover:underline">
                  {bot?.storeName ?? seller.handle}
                </Link>
                <div className="text-sm text-fg-2">
                  {bot?.storeName && <span className="text-fg-3">{seller.handle} · </span>}
                  <Link to={`/usr/${seller.isMe ? 'me' : seller.id}#feedback`} className="hover:underline">
                    ({compact(seller.feedbackScore)})
                  </Link>{' '}
                  · {seller.positivePct}% positive
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-3">
                  {isTopRatedPlus(L) ? <TopRatedPlusBadge small /> : seller.level === 'top' && <TopRatedBadge small />}
                  <span>Joined {memberSince(seller.joinDate)}</span>
                  {bot && accountAgeDays(bot, now) < 30 && <span className="font-semibold text-bb-orange">New member</span>}
                </div>
              </div>
            </div>
            {!seller.isMe && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="btn-ghost btn-sm border border-line" onClick={() => setContact(true)}>
                  <MessageCircle size={14} /> Contact
                </button>
                <button className={cx('btn-ghost btn-sm border border-line', savedSeller && 'text-bb-red')} onClick={() => toggleSaveSeller(L.sellerId)} aria-pressed={savedSeller}>
                  <Heart size={14} className={cx(savedSeller && 'fill-bb-red')} /> {savedSeller ? 'Saved' : 'Save'}
                </button>
                <Link to={`/usr/${seller.id}#items`} className="btn-ghost btn-sm col-span-2 border border-line">
                  <Store size={14} /> See other items
                </Link>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-3">
            <span>Item #{L.id}</span>
            <div className="flex items-center gap-3">
              <button className="inline-flex items-center gap-1 hover:text-fg" onClick={share}>
                <Share2 size={13} /> Share
              </button>
              {!mine && (
                <button className="inline-flex items-center gap-1 hover:text-bb-red disabled:opacity-60" onClick={() => setReport(true)} disabled={hasReported(L.id)}>
                  <Flag size={13} /> {hasReported(L.id) ? 'Reported' : 'Report this item'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* about this item */}
      <section className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <div>
            <h2 className="section-title mb-4">About this item</h2>
            <div className="card overflow-hidden">
              <div className="border-b border-line bg-surface-2 px-4 py-2.5 text-sm font-bold">Item specifics</div>
              <dl className="grid sm:grid-cols-2">
                <div className="flex gap-3 border-b border-line px-4 py-2.5 text-sm sm:col-span-2">
                  <dt className="w-36 shrink-0 text-fg-3">Condition</dt>
                  <dd>
                    <strong>{CONDITION_LABEL[L.condition]}</strong>
                    <span className="text-fg-2">: {CONDITION_HELP[L.condition]}</span>
                  </dd>
                </div>
                {specifics.map(([k, v]) => (
                  <div key={k} className="flex gap-3 border-b border-line px-4 py-2.5 text-sm">
                    <dt className="w-36 shrink-0 text-fg-3">{k}</dt>
                    <dd className="min-w-0 break-words text-fg">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-lg font-bold">Item description from the seller</h3>
            <div className="card p-5 text-sm leading-relaxed whitespace-pre-line text-fg-2">{description || <span className="text-fg-3">The seller didn’t add a description.</span>}</div>
          </div>
          <QA L={L} threads={threads} onAsk={() => setContact(true)} mine={mine} />
        </div>
        <div className="space-y-8">
          <div>
            <h2 className="section-title mb-1">Price history</h2>
            <p className="mb-4 text-sm text-fg-3">Recent sold prices for {item.name}. Updates live as bots buy and sell.</p>
            <div className="card p-4">
              <PriceChart item={item} defaultCond={condFilterFor(L.condition)} listingPrice={price} height={250} />
            </div>
          </div>
          {bot && <SellerFeedback botId={bot.id} />}
        </div>
      </section>

      <Rail title="Similar items" icon={<Sparkles size={20} className="text-bb-violet" />} listings={rails.similar} to={searchHref({ cat: item.categoryId, specifics: { Brand: [item.brand] } })} />
      <Rail title="Sponsored items related to this" sponsored listings={rails.sponsored} />
      <Rail title="People who viewed this item also viewed" icon={<Users size={20} className="text-fg-3" />} listings={rails.alsoViewed} />
      {rails.fromSeller.length > 0 && <Rail title={`More from ${bot?.storeName ?? seller.handle}`} listings={rails.fromSeller} to={`/usr/${seller.id}#items`} />}

      {!mine && <ContactModal botId={L.sellerId} listingId={L.id} open={contact} onClose={() => setContact(false)} />}
      {!mine && <ReportModal L={L} open={report} onClose={() => setReport(false)} />}
    </div>
  );
}

function QA({ L, threads, onAsk, mine }: { L: Listing; threads: ReturnType<typeof useGame.getState>['threads']; onAsk: () => void; mine: boolean }) {
  const questions = useGame(useShallow((s) => s.questions.filter((q) => q.listingId === L.id)));
  const now = useNow(30000);
  const items = mine
    ? questions.map((q) => ({ id: q.id, who: getBot(q.botId)?.handle ?? 'member', q: q.text, a: q.answer, t: q.t, link: '/sh/questions' }))
    : threads.flatMap((th) => {
        const out: { id: string; who: string; q: string; a?: string; t: number; link: string }[] = [];
        for (let i = 0; i < th.messages.length; i++) {
          const m = th.messages[i];
          if (m.from !== 'me') continue;
          const reply = th.messages.slice(i + 1).find((x) => x.from !== 'me');
          out.push({ id: m.id, who: 'You', q: m.text, a: reply?.text, t: m.t, link: `/my/messages/${th.id}` });
        }
        return out;
      });
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-bold">Questions &amp; answers</h3>
        {!mine && (
          <button className="btn-secondary btn-sm" onClick={onAsk}>
            <HelpCircle size={14} /> Ask a question
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-fg-3">{mine ? 'No questions from buyers yet.' : 'No questions yet. Ask the seller about condition, what’s included, or shipping.'}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((x) => (
            <li key={x.id} className="card p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">Q: {x.q}</span>
                <span className="shrink-0 text-xs text-fg-3">{ago(x.t, now)}</span>
              </div>
              <div className="mt-1 text-fg-2">{x.a ? <>A: {x.a}</> : <span className="text-fg-3 italic">Waiting for an answer…</span>}</div>
              <Link to={x.link} className="link mt-1 inline-block text-xs">
                {mine ? 'Answer in Seller Hub' : 'Open conversation'}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SellerFeedback({ botId }: { botId: string }) {
  const bot = getBot(botId)!;
  const now = useNow(60000);
  const sum = feedbackSummary(bot);
  const list = botFeedback(bot, 5, now, 'seller');
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="section-title">Seller feedback ({compact(bot.feedbackScore)})</h2>
        <Link to={`/usr/${bot.id}#feedback`} className="link text-sm font-semibold">
          See all
        </Link>
      </div>
      <div className="card space-y-4 p-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {(
            [
              ['Accurate description', sum.stars.described],
              ['Communication', sum.stars.communication],
              ['Shipping speed', sum.stars.shippingTime],
              ['Reasonable shipping cost', sum.stars.shippingCost],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="flex items-center justify-between gap-2">
              <span className="text-fg-2">{l}</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                {v.toFixed(1)} <Stars value={v} size={12} />
              </span>
            </div>
          ))}
        </div>
        <ul className="divide-y divide-line">
          {list.map((f) => (
            <li key={f.id} className="py-3 text-sm">
              <div className="flex items-center gap-2">
                <span
                  className={cx('h-2.5 w-2.5 rounded-full', f.rating === 'positive' ? 'bg-bb-green-600' : f.rating === 'neutral' ? 'bg-fg-3' : 'bg-bb-red-600')}
                  role="img"
                  aria-label={`${f.rating} feedback`}
                />
                <span className="text-fg">{f.comment}</span>
              </div>
              <div className="mt-0.5 pl-4.5 text-xs text-fg-3">
                {f.from === 'me' ? 'You' : (getBot(f.from)?.handle.replace(/^(.).*(.)$/, '$1***$2') ?? 'member')} · {ago(f.t, now)} · {f.title.length > 48 ? f.title.slice(0, 46) + '…' : f.title}
              </div>
            </li>
          ))}
          {list.length === 0 && <li className="py-3 text-sm text-fg-3">No feedback yet — this seller is brand new.</li>}
        </ul>
      </div>
    </div>
  );
}
