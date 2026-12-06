import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { MapPin, CalendarDays, MessageCircle, Heart, Store, Clock } from 'lucide-react';
import { getBot, accountAgeDays, PERSONALITY_LABEL } from '../../bots/botGen';
import { getCategory } from '../../catalog';
import { feedbackSummary, botFeedback } from '../../bots/profile';
import { pickListings } from '../../search/query';
import { useShallow } from 'zustand/react/shallow';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { mySellerView, isActive } from '../../sim/market';
import { ME } from '../../sim/auction';
import type { FeedbackEntry } from '../../store/types';
import { SellerItems, SoldList, type SoldEntry } from './profile/SellerItems';
import { BotAvatar, MyAvatar, userHandle } from '../components/Avatar';
import { Tabs, TopRatedBadge, Stars, EmptyState } from '../components/ui';
import { ContactModal } from '../components/ContactModal';
import { toggleSaveSeller } from '../../sim/actions';
import { useTitle } from '../hooks';
import { cx, compact, memberSince, ago, money } from '../format';

type Tab = 'items' | 'sold' | 'feedback' | 'about';
const TABS: Tab[] = ['items', 'sold', 'feedback', 'about'];

export default function ProfilePage() {
  const { id = '' } = useParams();
  const loc = useLocation();
  const isMe = id === 'me' || id === ME;
  const bot = isMe ? undefined : getBot(id);
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(loc.hash.slice(1) as Tab) ? (loc.hash.slice(1) as Tab) : 'items'));
  useEffect(() => {
    const h = loc.hash.slice(1) as Tab;
    if (TABS.includes(h)) setTab(h);
  }, [loc.hash]);
  const [contact, setContact] = useState(false);
  const now = useNow(30000);
  const saved = useGame((s) => s.savedSellers.includes(id));
  const myListings = useGame((s) => s.listings);
  const mySales = useGame((s) => s.sales);
  const myFeedback = useGame(useShallow((s) => s.feedback.filter((f) => f.to === ME)));
  const me = isMe ? mySellerView() : null;
  const profile = useGame((s) => s.profile);
  useTitle(isMe ? profile.username : (bot?.handle ?? 'Member not found'));

  const items = useMemo(() => {
    if (isMe) return myListings.filter((l) => isActive(l, now));
    return bot ? pickListings((L) => L.sellerId === bot.id, 200) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isMe ? myListings : 0]);

  // recently sold: the player's own sales, or for a bot the sales its buyers left feedback on
  const sold = useMemo<SoldEntry[]>(() => {
    if (isMe)
      return mySales
        .filter((x) => x.status !== 'cancelled')
        .map((x) => ({ id: x.id, title: x.title, price: x.price, t: x.soldAt }))
        .sort((a, b) => b.t - a.t);
    if (!bot || bot.sellerWeight <= 0) return [];
    return botFeedback(bot, 30, now, 'seller').map((f) => ({ id: f.id, title: f.title, price: f.price, t: f.t }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isMe ? mySales : 0, bot ? Math.floor(now / 600000) : 0]);

  if (!isMe && !bot)
    return (
      <EmptyState
        page
        title="Member not found"
        body="This member doesn’t exist."
        action={
          <Link to="/" className="btn-primary">
            Home
          </Link>
        }
      />
    );

  const handle = isMe ? profile.username : bot!.handle;
  const score = isMe ? me!.feedbackScore : bot!.feedbackScore;
  const pct = isMe ? me!.positivePct : bot!.positivePct;
  const level = isMe ? me!.level : bot!.sellerLevel;
  const city = isMe ? profile.home.label : bot!.city.cc === 'US' ? `${bot!.city.name}, ${bot!.city.region}` : `${bot!.city.name}, ${bot!.city.country}`;
  const joined = isMe ? profile.joined : bot!.joinDate;
  const fb: FeedbackEntry[] = isMe ? myFeedback : botFeedback(bot!, 40, now);
  const sum = isMe
    ? {
        positive: myFeedback.filter((f) => f.rating === 'positive').length,
        neutral: myFeedback.filter((f) => f.rating === 'neutral').length,
        negative: myFeedback.filter((f) => f.rating === 'negative').length,
        stars: null,
      }
    : feedbackSummary(bot!);
  const buyerStyle = bot && ['bargain', 'collector', 'impatient', 'lowballer', 'flipper'].includes(bot.personality) ? PERSONALITY_LABEL[bot.personality] : null;

  return (
    <div className="space-y-6">
      <section className="card overflow-hidden">
        <div className="h-28 bg-gradient-to-r from-bb-teal/80 via-bb-teal-700 to-bb-ink sm:h-36" />
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end">
          <div className="-mt-12 rounded-full border-4 border-surface bg-surface">{isMe ? <MyAvatar size={96} /> : <BotAvatar bot={bot} size={96} />}</div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-black tracking-tight">{bot?.storeName ?? handle}</h1>
            <div className="text-sm text-fg-2">
              {bot?.storeName && <span>{handle} · </span>}
              <button className="hover:underline" onClick={() => setTab('feedback')}>
                {compact(score)} feedback
              </button>{' '}
              · {pct}% positive
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-fg-3">
              {level === 'top' && <TopRatedBadge small />}
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} /> {city}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={12} /> Member since {memberSince(joined)}
              </span>
              {bot && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> Usually replies in ~{Math.max(1, Math.round(bot.replyMins * 0.35))} min
                </span>
              )}
              {bot && accountAgeDays(bot, now) < 30 && <span className="font-semibold text-bb-orange">New member</span>}
            </div>
          </div>
          {!isMe && (
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={() => setContact(true)}>
                <MessageCircle size={14} /> Contact
              </button>
              <button className={cx('btn-sm btn border-2', saved ? 'border-bb-red/40 text-bb-red' : 'border-line text-fg-2')} onClick={() => toggleSaveSeller(id)} aria-pressed={saved}>
                <Heart size={14} className={cx(saved && 'fill-bb-red')} /> {saved ? 'Saved' : 'Save seller'}
              </button>
            </div>
          )}
          {isMe && (
            <Link to="/my/settings" className="btn-secondary btn-sm">
              Edit profile
            </Link>
          )}
        </div>
      </section>

      <Tabs<Tab>
        tabs={[
          { id: 'items', label: 'Items for sale', count: items.length },
          { id: 'sold', label: 'Sold', count: sold.length },
          { id: 'feedback', label: 'Feedback', count: sum.positive + sum.neutral + sum.negative },
          { id: 'about', label: 'About' },
        ]}
        value={tab}
        onChange={(t) => {
          setTab(t);
          history.replaceState(null, '', `#${t}`);
        }}
      />

      {tab === 'items' && (
        <SellerItems
          key={id}
          listings={items}
          now={now}
          empty={
            <EmptyState
              icon={<Store size={26} />}
              title="No items for sale right now"
              body={isMe ? 'List something from your inventory or closet.' : 'Save this seller to hear when they list something new.'}
              action={
                isMe ? (
                  <Link to="/sell" className="btn-primary">
                    Sell an item
                  </Link>
                ) : undefined
              }
            />
          }
        />
      )}

      {tab === 'sold' && <SoldList entries={sold} now={now} />}

      {tab === 'feedback' && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="card h-fit space-y-4 p-5">
            <div>
              <div className="text-xs font-semibold text-fg-3">Feedback ratings</div>
              <div className="mt-2 space-y-1.5 text-sm">
                {(
                  [
                    ['Positive', sum.positive, 'bg-bb-green-600'],
                    ['Neutral', sum.neutral, 'bg-fg-3'],
                    ['Negative', sum.negative, 'bg-bb-red-600'],
                  ] as const
                ).map(([l, n, c]) => (
                  <div key={l} className="flex items-center gap-2">
                    <span className={cx('h-2.5 w-2.5 rounded-full', c)} />
                    <span className="flex-1 text-fg-2">{l}</span>
                    <strong>{compact(n)}</strong>
                  </div>
                ))}
              </div>
            </div>
            {sum.stars && (
              <div className="space-y-1.5 border-t border-line pt-4 text-sm">
                <div className="text-xs font-semibold text-fg-3">Detailed seller ratings</div>
                {(
                  [
                    ['Accurate description', sum.stars.described],
                    ['Communication', sum.stars.communication],
                    ['Shipping speed', sum.stars.shippingTime],
                    ['Shipping cost', sum.stars.shippingCost],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l} className="flex items-center justify-between">
                    <span className="text-fg-2">{l}</span>
                    <Stars value={v} size={13} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <ul className="card divide-y divide-line">
            {fb.length === 0 && <li className="p-6 text-center text-sm text-fg-3">No feedback yet.</li>}
            {fb.map((f) => (
              <li key={f.id} className="flex gap-3 p-4 text-sm">
                <span
                  className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', f.rating === 'positive' ? 'bg-bb-green-600' : f.rating === 'neutral' ? 'bg-fg-3' : 'bg-bb-red-600')}
                  role="img"
                  aria-label={`${f.rating} feedback`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-fg">{f.comment}</div>
                  <div className="mt-0.5 text-xs text-fg-3">
                    {f.role === 'seller' ? 'Buyer' : 'Seller'}: {f.from === ME ? 'You' : userHandle(f.from).replace(/^(.).*(.)$/, '$1***$2')} · {f.title} · {money(f.price)}
                  </div>
                </div>
                <span className="shrink-0 text-xs text-fg-3">{ago(f.t, now)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'about' && (
        <div className="card max-w-2xl space-y-4 p-6 text-sm">
          <p className="text-fg-2">{isMe ? profile.bio || 'You haven’t written a bio yet.' : bot!.bio}</p>
          {bot && (
            <>
              <div>
                <div className="label">Sells mostly</div>
                <div className="flex flex-wrap gap-1.5">
                  {bot.storeCats.map((c) => (
                    <span key={c} className="chip">
                      {getCategory(c)?.name}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="label">Likes to buy</div>
                <div className="flex flex-wrap gap-1.5">
                  {bot.interests.map((c) => (
                    <span key={c} className="chip">
                      {getCategory(c)?.name}
                    </span>
                  ))}
                </div>
              </div>
              {buyerStyle && (
                <div>
                  <div className="label">Buying style</div>
                  <p className="text-fg-2">{buyerStyle}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {bot && <ContactModal botId={bot.id} open={contact} onClose={() => setContact(false)} subject={`Question for ${bot.handle}`} />}
    </div>
  );
}
