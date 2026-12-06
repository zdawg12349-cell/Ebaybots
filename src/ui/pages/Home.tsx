import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Timer, Flame, Sparkles, Eye, Heart, ShieldCheck, TrendingUp, Tag, Search, Bot, PackageOpen, ArrowRight, BadgePercent, RefreshCcw, Gem, Compass } from 'lucide-react';
import { AUTH_THRESHOLD, getCategory, getItem } from '../../catalog';
import { TOP_CATEGORIES } from '../../catalog/taxonomy';
import { getBot } from '../../bots/botGen';
import { useGame, simNow } from '../../store/game';
import { useClock } from '../../store/clock';
import { pickListings, endingSoon, listingMatches } from '../../search/query';
import { getListing, isActive } from '../../sim/market';
import { dealOf } from '../../pricing/deals';
import { activePromo } from '../../sell/promote';
import type { Listing } from '../../sim/types';
import { Rail } from '../components/Rail';
import { HeroCarousel, type HeroSlide } from '../components/HeroCarousel';
import { CategoryIcon } from '../components/CategoryIcon';
import { useTitle } from '../hooks';
import { searchHref } from '../searchUrl';
import { money, compact } from '../format';
import { computeStats } from '../../economy/economy';

function useHomeRails() {
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 600000));
  useEffect(() => {
    const t = setInterval(() => setSeed(Math.floor(Date.now() / 600000)), 60000);
    return () => clearInterval(t);
  }, []);
  const viewed = useGame((s) => s.viewed);
  const watch = useGame((s) => s.watchlist);
  const saved = useGame((s) => s.savedSearches);
  return useMemo(() => {
    const now = simNow();
    const used = new Set<string>();
    const take = (arr: Listing[], n: number) => {
      const out: Listing[] = [];
      for (const L of arr) {
        if (used.has(L.id)) continue;
        used.add(L.id);
        out.push(L);
        if (out.length >= n) break;
      }
      return out;
    };
    const honest = (L: Listing) => {
      const p = getBot(L.sellerId)?.personality;
      return p === 'honest' || p === 'premium' || p === 'flipper';
    };
    const ending = take(endingSoon(40), 16);
    const deals = take(
      pickListings((L) => L.photos >= 2 && !!dealOf(L, now), 40, seed),
      16,
    );
    const trending = take(
      pickListings((L) => getItem(L.itemId).demand > 0.7 && L.photos >= 3, 40, seed + 1),
      16,
    );
    const fresh = take(
      pickListings((L) => now - L.start < 20 * 60000 && L.photos > 0, 60, seed + 2).sort((a, b) => b.start - a.start),
      16,
    );
    // the player's Featured / Premium listings lead the sponsored row
    const mine = useGame
      .getState()
      .listings.filter((L) => isActive(L, now) && activePromo(L, now)?.home)
      .sort((a, b) => (activePromo(b, now)?.rank ?? 0) - (activePromo(a, now)?.rank ?? 0));
    const sponsored = take([...mine, ...pickListings((L) => L.promoted && L.photos >= 2, 40, seed + 3)], 12);
    const auth = take(
      pickListings((L) => getItem(L.itemId).authEligible && L.price >= AUTH_THRESHOLD && honest(L), 40, seed + 4),
      14,
    );
    const refurb = take(
      pickListings((L) => L.refurbished && L.photos >= 2, 40, seed + 8),
      16,
    );
    const collect = take(
      pickListings((L) => getItem(L.itemId).topId === 'collectibles' && L.photos >= 2 && honest(L), 40, seed + 9),
      16,
    );
    const recentIds = viewed.map((v) => v.listingId);
    const recent = recentIds
      .map((id) => getListing(id))
      .filter((L): L is Listing => !!L)
      .slice(0, 16);
    const watching = watch
      .map((w) => getListing(w.listingId))
      .filter((L): L is Listing => !!L && isActive(L, now))
      .slice(0, 16);
    // inspired by recent views: same leaf categories
    const cats = new Set(viewed.slice(0, 6).map((v) => getItem(v.itemId).categoryId));
    const inspired = cats.size
      ? take(
          pickListings((L) => cats.has(getItem(L.itemId).categoryId) && !recentIds.includes(L.id), 40, seed + 5),
          16,
        )
      : [];
    // based on your watchlist: other listings of the same item types, then the same categories
    const watchedIds = new Set(watch.map((w) => w.listingId));
    const watchedListings = watch
      .slice(0, 12)
      .map((w) => getListing(w.listingId))
      .filter((L): L is Listing => !!L);
    const watchedItems = new Set(watchedListings.map((L) => L.itemId));
    const watchedCats = new Set(watchedListings.map((L) => getItem(L.itemId).categoryId));
    const basedOnWatch = watch.length
      ? take(
          [
            ...pickListings((L) => watchedItems.has(L.itemId) && !watchedIds.has(L.id), 30, seed + 10),
            ...pickListings((L) => watchedCats.has(getItem(L.itemId).categoryId) && !watchedIds.has(L.id), 30, seed + 11),
          ],
          16,
        )
      : [];
    const savedHits = saved.length
      ? take(
          pickListings((L) => saved.some((s) => listingMatches(L, s.filters)), 30, seed + 6),
          16,
        )
      : [];
    // a featured category of the day
    const topPick = TOP_CATEGORIES[seed % TOP_CATEGORIES.length];
    const featured = take(
      pickListings((L) => getItem(L.itemId).topId === topPick.id && L.photos >= 3, 30, seed + 7),
      16,
    );
    return { ending, deals, trending, fresh, sponsored, auth, refurb, collect, recent, watching, basedOnWatch, inspired, savedHits, featured, topPick };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, viewed.length, watch.length, saved.length]);
}

export default function Home() {
  useTitle('');
  const r = useHomeRails();
  const active = useClock((s) => s.activeCount);
  const username = useGame((s) => s.profile.username);
  const st = computeStats();
  const light = 'btn bg-white text-bb-ink hover:bg-white/90';
  const outline = 'btn border-2 border-white/70 text-white hover:bg-white/10';
  const slides: HeroSlide[] = [
    {
      id: 'welcome',
      label: 'Welcome',
      eyebrow: `Welcome back, ${username}`,
      title: 'Turn $1,000 of fake money into a flipping empire.',
      body: `${compact(active || 30000)} live listings from 2,400 bots. Snipe auctions, lowball offers, unbox in 3D — and dodge the scammers.`,
      tone: 'bg-gradient-to-br from-bb-teal-600 to-bb-teal-700 text-white',
      art: <Bot className="h-72 w-72" />,
      actions: (
        <>
          <Link to="/search?sort=ending&fmt=auction" className={light}>
            <Timer size={16} aria-hidden /> Auctions ending soon
          </Link>
          <Link to="/sell" className={outline}>
            Sell something <ArrowRight size={16} aria-hidden />
          </Link>
        </>
      ),
      picks: r.ending,
    },
    {
      id: 'deals',
      label: 'Daily Deals',
      eyebrow: 'Daily Deals',
      title: 'Prices well under what they usually sell for.',
      body: 'Every deal is checked against the last 90 days of sold prices, and only comes from sellers with a clean record.',
      tone: 'bg-gradient-to-br from-orange-700 to-red-800 text-white',
      art: <BadgePercent className="h-72 w-72" />,
      actions: (
        <Link to="/deals" className={light}>
          <Tag size={16} aria-hidden /> Shop Daily Deals
        </Link>
      ),
      picks: r.deals,
    },
    {
      id: 'refurb',
      label: 'Certified refurbished',
      eyebrow: 'Certified refurbished',
      title: 'Like new. Tested. Warrantied.',
      body: 'Phones, laptops and consoles inspected, cleaned and tested by pro sellers, with a 90-day seller warranty, for a lot less than new.',
      tone: 'bg-gradient-to-br from-sky-700 to-indigo-800 text-white',
      art: <RefreshCcw className="h-72 w-72" />,
      actions: (
        <Link to={searchHref({ refurb: true })} className={light}>
          <RefreshCcw size={16} aria-hidden /> Shop refurbished
        </Link>
      ),
      picks: r.refurb,
    },
    {
      id: 'collectibles',
      label: 'Collectibles & Authenticity Guarantee',
      eyebrow: 'Collectibles · Authenticity Guarantee',
      title: 'Graded cards, grails and watches, verified.',
      body: `Items over ${money(AUTH_THRESHOLD, { cents: false })} in eligible categories are checked by independent authenticators before they ship to you.`,
      tone: 'bg-gradient-to-br from-bb-ink to-[#2c2160] text-white',
      art: <Gem className="h-72 w-72" />,
      actions: (
        <>
          <Link to={searchHref({ cat: 'collectibles' })} className={light}>
            <Gem size={16} aria-hidden /> Shop collectibles
          </Link>
          <Link to="/auth-center" className={outline}>
            How it works
          </Link>
        </>
      ),
      picks: r.collect,
    },
    {
      id: 'pick',
      label: `Today's pick: ${r.topPick.name}`,
      eyebrow: "Today's pick",
      title: r.topPick.name,
      body: 'Fresh listings from bots all over the country, picked out for today. Tomorrow it’s something else.',
      tone: 'bg-gradient-to-br from-bb-violet-600 to-fuchsia-800 text-white',
      art: <Compass className="h-72 w-72" />,
      actions: (
        <Link to={searchHref({ cat: r.topPick.id })} className={light}>
          <Compass size={16} aria-hidden /> Explore {r.topPick.name}
        </Link>
      ),
      picks: r.featured,
    },
  ];
  return (
    <div className="space-y-12">
      <h1 className="sr-only">BotBay: buy, sell and flip in a marketplace run by bots</h1>
      {/* hero */}
      <section className="grid gap-4 lg:grid-cols-3" aria-label="Highlights">
        <HeroCarousel slides={slides} />
        <div className="grid gap-4">
          <Link to="/my/stats" className="card group flex items-center justify-between p-5 hover:border-bb-teal">
            <div>
              <div className="text-xs font-semibold text-fg-3">Your net worth</div>
              <div className="text-3xl font-black">{money(st.netWorth)}</div>
              <div className={st.pl >= 0 ? 'text-sm font-semibold text-bb-green' : 'text-sm font-semibold text-bb-red'}>
                {st.pl >= 0 ? '+' : ''}
                {money(st.pl)} since you started
              </div>
            </div>
            <TrendingUp className="text-bb-teal transition group-hover:scale-110" size={36} aria-hidden />
          </Link>
          <Link to="/auth-center" className="card group flex items-center gap-4 bg-bb-ink p-5 text-white hover:brightness-110 dark:bg-surface-3">
            <ShieldCheck size={36} className="shrink-0 text-bb-teal" aria-hidden />
            <div>
              <div className="font-bold">Authenticity Guarantee</div>
              <div className="text-sm text-white/75">Items over $150 in eligible categories are inspected by experts before they reach you.</div>
            </div>
          </Link>
          <Link to="/help/safety" className="card group flex items-center gap-4 p-5 hover:border-bb-orange">
            <PackageOpen size={36} className="shrink-0 text-bb-orange" aria-hidden />
            <div>
              <div className="font-bold">Spot the scam</div>
              <div className="text-sm text-fg-2">Stock photos, vague titles, brand-new accounts… learn the warning signs.</div>
            </div>
          </Link>
        </div>
      </section>

      {/* categories */}
      <section aria-labelledby="cat-h">
        <h2 id="cat-h" className="section-title mb-4">
          Shop by category
        </h2>
        <div className="scrollbar-none -mx-1 flex gap-3 overflow-x-auto px-1 pb-1 lg:grid lg:grid-cols-10 lg:overflow-visible">
          {TOP_CATEGORIES.slice(0, 19).map((t) => (
            <Link key={t.id} to={searchHref({ cat: t.id })} className="group flex w-24 shrink-0 flex-col items-center gap-2 text-center lg:w-auto">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-surface-2 text-fg-2 transition group-hover:bg-bb-teal-50 group-hover:text-bb-teal dark:group-hover:bg-bb-teal/15">
                <CategoryIcon name={t.icon} size={26} />
              </span>
              <span className="text-xs leading-tight font-medium text-fg-2 group-hover:text-fg">{getCategory(t.id)?.name}</span>
            </Link>
          ))}
          <Link to="/deals" className="group flex w-24 shrink-0 flex-col items-center gap-2 text-center lg:w-auto">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-bb-orange-50 text-bb-orange transition group-hover:scale-105 dark:bg-bb-orange/15">
              <BadgePercent size={26} aria-hidden />
            </span>
            <span className="text-xs leading-tight font-semibold text-bb-orange">Daily Deals</span>
          </Link>
        </div>
      </section>

      {r.recent.length > 0 && <Rail title="Recently viewed" icon={<Eye size={20} className="text-fg-3" />} listings={r.recent} to="/my/recent" />}
      {r.watching.length > 0 && <Rail title="Your Watchlist" icon={<Heart size={20} className="text-bb-red" />} listings={r.watching} to="/my/watchlist" />}
      {r.basedOnWatch.length > 0 && (
        <Rail title="Based on your watchlist" subtitle="More of what you’re keeping an eye on" icon={<Sparkles size={20} className="text-bb-red" />} listings={r.basedOnWatch} />
      )}
      <Rail
        title="Ending soon"
        subtitle="Hot auctions closing in the next few minutes"
        icon={<Timer size={20} className="text-bb-orange" />}
        listings={r.ending}
        to="/search?fmt=auction&sort=ending"
      />
      {r.savedHits.length > 0 && <Rail title="New for your saved searches" icon={<Search size={20} className="text-fg-3" />} listings={r.savedHits} to="/my/saved" toLabel="Manage" />}
      {r.inspired.length > 0 && <Rail title="Inspired by your browsing" icon={<Sparkles size={20} className="text-bb-violet" />} listings={r.inspired} />}
      <Rail title="Daily Deals" subtitle="Priced well under recent sold prices" icon={<Tag size={20} className="text-bb-green" />} listings={r.deals} to="/deals" />
      <Rail title="Trending now" icon={<Flame size={20} className="text-bb-red" />} listings={r.trending} to="/search?sort=best" />
      <Rail title="Sponsored items" sponsored listings={r.sponsored} />
      <Rail title={`Today's pick: ${r.topPick.name}`} listings={r.featured} to={searchHref({ cat: r.topPick.id })} />
      <Rail
        title="Certified refurbished"
        subtitle="Inspected, tested and warrantied by pro sellers"
        icon={<RefreshCcw size={20} className="text-sky-600" />}
        listings={r.refurb}
        to={searchHref({ refurb: true })}
      />
      <Rail title="Collectibles & trading cards" icon={<Gem size={20} className="text-bb-violet" />} listings={r.collect} to={searchHref({ cat: 'collectibles' })} />
      <Rail
        title="Authenticity Guarantee picks"
        subtitle="Sneakers, watches and collectibles verified before they reach you"
        icon={<ShieldCheck size={20} className="text-bb-teal" />}
        listings={r.auth}
        to="/search?auth=1"
      />
      <Rail title="Just listed" listings={r.fresh} to="/search?sort=newest" />
    </div>
  );
}
