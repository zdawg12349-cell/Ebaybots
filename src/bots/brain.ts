import { getItem, CONDITION_RANK } from '../catalog';
import type { Condition } from '../catalog/types';
import { getBots, getBot, type Bot } from './botGen';
import { Rng, hashInts, hashStr, WORLD_SEED, clamp } from '../lib/rng';
import { MIN, DAY, round2, fairValue } from '../pricing/market';
import { conditionGroup } from '../pricing/history';
import { dealPull, isSaleEvent, DEAL_ECHO } from '../pricing/deals';
import { valueListing, willingnessToPay, type Valuation } from '../pricing/engine';
import { useGame, simNow, addLedger, notify, money, gameSalt } from '../store/game';
import type { Sale, BotOffer, Place, Question, QuestionReaction } from '../store/types';
import type { Listing, UserListing } from '../sim/types';
import { replay, ME, looksFor } from '../sim/auction';
import { promoReach, expirePromotions } from '../sell/promote';
import { stepAuction, newSimState, type SimEnv, type SimState } from '../sim/auctionSim';
import { world, mySellerView, getListing, isUserListing, isTopRatedPlus } from '../sim/market';
import { sellerFees, fvfDiscountFor } from '../economy/economy';
import { recordSales } from '../store/live';
import { botQuestion, botOfferMessage, offerResponseText, feedbackComment } from './templates';
import { ANSWER_MOOD, answerClaims, answerReply, followUpText, type FollowUp } from './answers';
import { botMessage } from '../sim/actions';
import { shipSale, buyerPaidMessage, autoRelist } from '../sell/sell';
import { openSellerCase, openTransitDamageCase, creditFeeForRefund } from '../returns/cases';
import { charityBoost, charityById, charitySplit, reverseDonation } from '../sell/charity';
import { offerThresholds } from '../sell/offerRules';
import { couponAtSale, settleCouponAfterSale, settleEndedCoupons } from '../sell/coupons';
import { buyerPrice, couponVisible } from '../pricing/coupons';
import { LOST_AFTER } from '../shipping/tracker';
import { gradeMult, gradeTag } from '../pricing/grades';
import { maybeFollow } from '../sell/store';
import { SLOT_COUNT } from '../sim/world';

/*
 * The bot brain for the PLAYER's listings: views, watchers, questions, offers, bids and
 * purchases; and the buyer side of the player's sales (delivery inspection, feedback,
 * not-as-described claims when the player overstated the condition).
 */

const STEP = 15_000; // evaluate listings every 15 sim-seconds
const MAX_CATCHUP = 2 * DAY;

/* ───────────────────────── helpers ───────────────────────── */

let compCache: { at: number; map: Map<number, number>; pull: Map<string, number> } | null = null;
function scanMarket(now: number) {
  if (!compCache || now - compCache.at > MIN || now < compCache.at) {
    const map = new Map<number, number>();
    const pull = new Map<string, number>();
    const low = (L: Listing, r: number | null) => {
      if (r === null) return;
      const k = `${L.itemId}:${conditionGroup(L.condition)}`;
      if (r < (pull.get(k) ?? Infinity)) pull.set(k, r);
    };
    const w = world();
    for (let s = 0; s < SLOT_COUNT; s++) {
      const L = w.current[s];
      if (w.isActive(L, now)) {
        map.set(L.itemId, (map.get(L.itemId) ?? 0) + 1);
        // a live Daily Deal sets the going rate for that item while it lasts
        if (L.format === 'bin' && L.kind === 'bot' && !L.truth.scam) low(L, dealPull(L, now, true));
      } else if (L.wasPrice > L.price && now >= L.start && isSaleEvent(L)) low(L, dealPull(L, now, false));
    }
    // sales the player bought from: they may have bought the last unit, or the listing has rolled over
    const st = useGame.getState();
    const placed = new Map(st.orders.map((o) => [o.id, o.createdAt]));
    for (const p of st.purchases) {
      const t = placed.get(p.orderId) ?? 0;
      if (now - t > DEAL_ECHO + 14 * DAY) continue;
      const L = getListing(p.listingId);
      if (!L || isUserListing(L) || !isSaleEvent(L)) continue;
      const live = w.isActive(L, now);
      low(L, dealPull(L, now, live, w.removed.has(L.id) ? Math.min(t, L.soldAt ?? L.end) : undefined));
    }
    compCache = { at: now, map, pull };
  }
  return compCache;
}

function competition(itemId: number, now: number): number {
  return scanMarket(now).map.get(itemId) ?? 0;
}

/**
 * The lowest going rate a Daily Deal sets for this item and condition right now, as
 * (price + shipping) / fair value, or null. Buyers compare: while the same item is on Daily
 * Deals (and for a while after) they won't pay much more than that for anyone else's.
 */
export function dealPullFor(itemId: number, condition: Condition, now: number): number | null {
  return scanMarket(now).pull.get(`${itemId}:${conditionGroup(condition)}`) ?? null;
}

const interestCache = new Map<string, Bot[]>();
function buyersFor(topId: string): Bot[] {
  let arr = interestCache.get(topId);
  if (!arr) {
    arr = getBots().filter((b) => b.interests.includes(topId) && b.personality !== 'scammer');
    if (arr.length < 50) arr = getBots().filter((b) => b.personality !== 'scammer');
    interestCache.set(topId, arr);
  }
  return arr;
}

export function valuationFor(L: UserListing, now: number): Valuation {
  const me = mySellerView();
  const item = getItem(L.itemId);
  const v = valueListing({
    item,
    condition: L.condition,
    title: L.title,
    description: L.description,
    // listings without uploaded photos show BotBay catalog renders
    photos: L.photoIds.length || 2,
    stockPhoto: L.photoIds.length === 0,
    sellerFeedback: Math.max(0, me.feedbackScore),
    sellerPct: me.positivePct,
    sellerAgeDays: Math.floor((now - useGame.getState().profile.joined) / DAY),
    shipping: L.shipping,
    returns: L.returns,
    now,
    competition: competition(L.itemId, now),
    listedAt: L.start,
  });
  if (isTopRatedPlus(L)) {
    v.factors.push({ label: 'Top Rated Plus', mult: 1.02 });
    v.value = round2(v.value * 1.02);
  }
  if (L.grade) {
    // a graded item: buyers know exactly what they're getting, and a high grade is worth more
    const m = gradeMult(L.grade.score, L.truth.condition);
    v.factors.push({ label: `Graded ${gradeTag(L.grade.score)}`, mult: round2(m) });
    v.value = round2(v.value * m);
  }
  const boost = L.charity && charityById(L.charity.id) ? charityBoost(L.charity.pct) : 0;
  if (boost > 0) {
    v.factors.push({ label: 'Charity listing', mult: round2(1 + boost) });
    v.value = round2(v.value * (1 + boost));
  }
  // shoppers read the public Q&A: clear answers reassure them, rude or contradictory ones put them off
  const qa = useGame.getState().questions.filter((q) => q.listingId === L.id && q.reaction && (q.answeredAt ?? Infinity) <= now);
  if (qa.length) {
    const good = qa.reduce((a, q) => a + (q.reaction!.kind === 'helpful' ? 0.015 : q.reaction!.kind === 'ok' ? 0.0075 : 0), 0);
    const bad = qa.reduce((a, q) => a + (q.reaction!.kind === 'rude' ? 0.06 : q.reaction!.kind === 'confusing' ? 0.03 : 0), 0);
    if (good > 0) {
      const m = 1 + Math.min(0.03, good);
      v.factors.push({ label: 'Helpful answers to buyer questions', mult: round2(m) });
      v.value = round2(v.value * m);
    }
    if (bad > 0) {
      const m = Math.max(0.85, 1 - bad);
      v.factors.push({ label: 'Rude or contradictory answers in the Q&A', mult: round2(m) });
      v.value = round2(v.value * m);
    }
  }
  const pull = dealPullFor(L.itemId, L.condition, now);
  if (pull !== null) {
    // the same item is on Daily Deals: what shoppers would pay for it all-in, less this listing's shipping
    const cap = round2(Math.max(0.5, pull * fairValue(item, L.condition, now) - L.shipping));
    v.cap = cap;
    if (v.value > cap) {
      v.factors.push({ label: 'same item on Daily Deals for less', mult: round2(cap / v.value) });
      v.value = cap;
    }
  }
  return v;
}

function rngFor(L: UserListing, t: number, salt: number): Rng {
  return new Rng(hashInts(WORLD_SEED, hashStr(L.id), Math.floor(t / 1000), salt));
}

/** Time until the first event of a Poisson process with `perMin` rate, in ms. */
function expDelay(r: Rng, perMin: number): number {
  if (perMin <= 0) return Infinity;
  return (-Math.log(1 - r.next()) / perMin) * MIN;
}

/* ───────────────────────── sales ───────────────────────── */

export function createSale(listingId: string, buyerId: string, price: number, via: Sale['via'], t: number, volume?: Sale['volume']): string | null {
  const st = useGame.getState();
  const L = st.listings.find((l) => l.id === listingId);
  if (!L || L.status !== 'active') return null;
  const buyer = getBot(buyerId)!;
  // a coupon in the title: a Buy It Now buyer pays the lower price (the coupon money covers it)
  const atSale = couponAtSale(L, price, via);
  price = atSale.price;
  const fees = sellerFees(price, L.shipping, 0, fvfDiscountFor(isTopRatedPlus(L)));
  // a charity listing gives its share of the price away, and the fee is credited on that part
  const charity = L.charity && L.charity.pct > 0 && charityById(L.charity.id) ? L.charity : null;
  const split = charity ? charitySplit(round2(price), L.shipping, fees.fvf, charity.pct) : null;
  if (split) {
    fees.net = round2(fees.net + fees.fvf - split.fvf - split.donation);
    fees.fvf = split.fvf;
  }
  const inv = L.invId ? st.inventory.find((i) => i.id === L.invId) : null;
  const to: Place = {
    lat: buyer.city.lat,
    lon: buyer.city.lon,
    label: `${buyer.city.name}${buyer.city.region ? ', ' + buyer.city.region : ''}${buyer.city.cc !== 'US' ? ', ' + buyer.city.country : ''}`,
  };
  const saleId = `s${L.id}`;
  const sale: Sale = {
    id: saleId,
    listingId: L.id,
    itemId: L.itemId,
    title: L.title,
    buyerId,
    price: round2(price),
    shipping: L.shipping,
    fvf: fees.fvf,
    promoFee: fees.promo,
    label: 0,
    net: fees.net,
    soldAt: t,
    status: 'awaiting_shipment',
    shipBy: t + (L.handlingMin + 6) * MIN,
    claimedCondition: L.condition,
    trueCondition: L.truth.condition,
    invId: L.invId,
    costBasis: inv?.costBasis ?? 0,
    notified: [],
    from: st.profile.home,
    to,
    carrier: '',
    tracking: '',
    via,
    promoted: L.promoted,
    ...(volume ? { volume } : {}),
    ...(atSale.used ? { coupon: atSale.used } : {}),
    ...(charity && split ? { donation: { charity: charity.id, pct: charity.pct, amount: split.donation } } : {}),
  };
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId)!;
    x.status = 'sold';
    x.soldTo = buyerId;
    x.soldAt = t;
    x.soldPrice = sale.price;
    x.end = Math.min(x.end, t);
    s.sales.unshift(sale);
    for (const o of s.botOffers) if (o.listingId === listingId && (o.status === 'pending' || o.status === 'countered')) o.status = o.botId === buyerId ? 'accepted' : 'expired';
    if (x.invId) {
      const i = s.inventory.find((y) => y.id === x.invId);
      if (i) i.soldAt = t;
    }
  });
  addLedger('sale', round2(price + L.shipping), `Sold: ${L.title} → ${buyer.handle}`, saleId);
  addLedger('fee_fvf', -fees.fvf, `Final value fee (13%${split ? ', credited on the donated part' : ''}) · ${L.title}`, saleId);
  if (charity && split && split.donation > 0) addLedger('donation', -split.donation, `Donation to ${charityById(charity.id)!.name} (${Math.round(charity.pct * 100)}%) · ${L.title}`, saleId);
  settleCouponAfterSale(L.id, atSale.used, buyer.handle);
  maybeFollow(buyer.id, saleId);
  recordSales([{ itemId: L.itemId, ev: { t, price: sale.price, cond: L.condition, src: 'me' } }]);
  notify('sold', `💰 You sold it! ${money(price)}`, `${L.title} sold to ${buyer.handle}. Ship it within ${L.handlingMin + 6} minutes.`, `/sale/${saleId}`);
  // auto-ship: the label is bought the moment the bot pays (at the sale's own time, even in a time skip)
  if (useGame.getState().settings.autoShip) shipSale(saleId, { at: t });
  else buyerPaidMessage(buyerId, L.title, hashStr(saleId));
  return saleId;
}

/* ───────────────────────── my listings ───────────────────────── */

export function processMyListings(now: number): void {
  if (!useGame.getState().listings.length) return;
  expirePromotions(now);
  const st = useGame.getState();
  const vacation = st.settings.vacation;
  for (const L0 of st.listings) {
    if (L0.status !== 'active') continue;
    let from = Math.max(L0.lastBotCheck, now - MAX_CATCHUP);
    const end = Math.min(now, L0.end);
    while (from < end) {
      const to = Math.min(end, from + (end - from > 10 * MIN ? 10 * MIN : STEP));
      const L = useGame.getState().listings.find((l) => l.id === L0.id)!;
      if (L.status !== 'active') break;
      if (!vacation) advanceListing(L, from, to);
      from = to;
    }
    const L = useGame.getState().listings.find((l) => l.id === L0.id)!;
    if (L.status === 'active') {
      useGame.setState((s) => {
        const x = s.listings.find((l) => l.id === L0.id)!;
        x.lastBotCheck = now;
      });
      if (now >= L.end) endMyListing(L.id, L.end);
    }
  }
  answersOnClosedListings(now);
  settleEndedCoupons();
}

function endMyListing(id: string, t: number): void {
  const L = useGame.getState().listings.find((l) => l.id === id)!;
  if (L.format === 'auction') {
    const stt = replay(L, L.bids, L.end);
    if (stt.highBidder && stt.highBidder !== ME && stt.reserveMet) {
      createSale(L.id, stt.highBidder, stt.price, 'auction', L.end);
      return;
    }
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === id)!;
      x.status = 'unsold';
      if (x.invId) {
        const i = s.inventory.find((y) => y.id === x.invId);
        if (i) i.listingId = undefined;
      }
    });
    const why = stt.highBidder && !stt.reserveMet ? 'the reserve price wasn’t met' : 'no bids';
    if (relistedNotice(id, t, why)) return;
    notify('sold', 'Your auction ended without a sale', `${L.title} — ${why}. Try relisting with a lower starting price.`, '/sh/unsold');
    return;
  }
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id)!;
    x.status = 'unsold';
    if (x.invId) {
      const i = s.inventory.find((y) => y.id === x.invId);
      if (i) i.listingId = undefined;
    }
  });
  if (relistedNotice(id, t, 'it didn’t sell')) return;
  notify('sold', 'Listing ended unsold', L.title, '/sh/unsold', { toast: t > simNow() - MIN });
}

/** Automatic relist, if the player set it up; tells them either way. True if a notice went out. */
function relistedNotice(id: string, t: number, why: string): boolean {
  const L = useGame.getState().listings.find((l) => l.id === id)!;
  if (!L.relist || L.relist.left <= 0) return false;
  const r = autoRelist(id, t);
  const toast = { toast: t > simNow() - MIN };
  if (!r.id) {
    notify('sold', 'Couldn’t relist automatically', `${L.title} (${why}). ${r.reason ?? ''} Relist it from Unsold & ended when you can.`, '/sh/unsold', toast);
    return true;
  }
  const N = useGame.getState().listings.find((l) => l.id === r.id)!;
  const left = N.relist!.left;
  notify(
    'sold',
    'Relisted automatically',
    `${L.title} (${why}) is back up${N.price < L.price ? ` at ${money(N.price)} (was ${money(L.price)})` : ` at ${money(N.price)}`}. ${left ? `${left} automatic relist${left === 1 ? '' : 's'} left.` : 'That was the last automatic relist.'}`,
    `/itm/${N.id}`,
    toast,
  );
  return true;
}

/** How attractive the price is next to what buyers think it's worth (about 1 at a fair price). */
function appealOf(L: UserListing, v: Valuation, t: number): number {
  const priceNow = L.format === 'bin' ? L.price : replay(L, L.bids, t).price;
  const ratio = (priceNow + L.shipping) / Math.max(1, v.value + L.shipping * 0.9);
  return clamp(Math.exp(-(ratio - 0.85) * 3.2), 0.05, 4);
}

/** Who views the listing over `dtMin` minutes, and which of them add it to their watchlist. */
function lookers(L: UserListing, appeal: number, boost: number, dtMin: number, r: Rng, maxWatch = Infinity): { views: number; watchers: string[] } {
  const item = getItem(L.itemId);
  const viewRate = (0.5 + item.demand * 7) * boost * clamp(0.6 + appeal * 0.4, 0.4, 1.8);
  const views = r.poisson(viewRate * dtMin);
  const watchers: string[] = [];
  if (views) {
    const pool = buyersFor(item.topId);
    const nWatch = Math.min(maxWatch, r.poisson(views * 0.05 * clamp(appeal, 0.3, 2)));
    for (let i = 0; i < nWatch * 2 && watchers.length < nWatch; i++) {
      const b = pool[Math.floor(r.next() * pool.length)];
      if (!L.watcherIds.includes(b.id) && !watchers.includes(b.id)) watchers.push(b.id);
    }
  }
  return { views, watchers };
}

/* ───────────────────────── while the player is away ───────────────────────── */

/**
 * The player was away (app closed, computer asleep) from `from` until `now`. Nothing of
 * theirs can sell meanwhile, so their listings' clocks stop: end times, open offers and
 * planned bids all move back by the time away. Bots still find the listings, look and add
 * them to their watchlists; once the player is back, those watchers return over the next
 * minutes (sooner for wanted, well-priced items) and decide by the usual rules: buy, offer,
 * bid, or just keep watching. Nothing is guaranteed.
 */
export function playerWasAway(from: number, now: number): { views: number; watchers: number } {
  const gap = now - from;
  const out = { views: 0, watchers: 0 };
  if (gap <= 0) return out;
  const st = useGame.getState();
  if (st.settings.vacation) return out;
  for (const L of st.listings) {
    if (L.status !== 'active') continue;
    const a = Math.max(L.lastBotCheck, L.start, now - MAX_CATCHUP);
    const dtMin = Math.max(0, now - a) / MIN;
    const item = getItem(L.itemId);
    const v = valuationFor(L, a);
    const appeal = appealOf(L, v, a);
    const r = rngFor(L, now, 0x0ff);
    const seen = lookers(L, appeal, promoReach(L, a), dtMin, r, 25);
    // those keen enough come back to decide once the player is online again
    const median = clamp(30 / (0.4 + item.demand * 2.5), 3, 60) * (appeal < 0.6 ? 1.6 : 1) * MIN;
    const pending = seen.watchers.slice(0, 12).map((id) => ({ id, at: now + clamp(r.logNormal(median, 0.6), MIN, 4 * 60 * MIN) }));
    out.views += seen.views;
    out.watchers += seen.watchers.length;
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      x.views += seen.views;
      x.watcherIds.push(...seen.watchers);
      x.watchers = x.watcherIds.length;
      x.pendingBuyers = [...(x.pendingBuyers ?? []).map((p) => ({ ...p, at: p.at + gap })), ...pending];
      x.end += gap;
      x.lastBotCheck = now;
      if (x.watcherOffer && !x.watcherOffer.decided) {
        x.watcherOffer.sentAt += gap;
        x.watcherOffer.expiresAt += gap;
      }
      if (x.promo && x.promo.until > a) x.promo.until += gap;
      for (const o of s.botOffers) {
        if (o.listingId !== L.id) continue;
        if (o.status === 'pending') o.expiresAt += gap;
        if (o.status === 'countered' && o.respondAt && o.respondAt > a) o.respondAt += gap;
      }
    });
  }
  return out;
}

function advanceListing(L: UserListing, from: number, to: number): void {
  const item = getItem(L.itemId);
  const v = valuationFor(L, from);
  const dtMin = (to - from) / MIN;
  const r = rngFor(L, from, 1);
  const promo = promoReach(L, from);
  const appeal = appealOf(L, v, from);
  const fresh = from - L.start < 10 * MIN ? 1.4 : 1;
  // charity listings get a little extra attention, and so does a coupon in the title
  const giving = (L.charity && L.charity.pct > 0 ? 1.15 : 1) * (couponVisible(L) ? 1.12 : 1);

  // views & watchers
  const { views: newViews, watchers: watchAdds } = lookers(L, appeal, promo * fresh * giving, dtMin, r);
  if (newViews || watchAdds.length) {
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      x.views += newViews;
      x.watcherIds.push(...watchAdds);
      x.watchers = x.watcherIds.length;
    });
  }

  // questions
  const st = useGame.getState();
  const qs = st.questions.filter((q) => q.listingId === L.id);
  const qRate = (0.01 + item.demand * 0.05) * fresh * (L.description.length < 60 ? 1.8 : 1) * (L.photoIds.length < 2 ? 1.5 : 1);
  if (qs.length < 4 && r.chance(1 - Math.exp(-qRate * dtMin))) {
    const pool = buyersFor(item.topId);
    const b = pool[Math.floor(r.next() * pool.length)];
    if (!qs.some((q) => q.botId === b.id)) {
      const text = botQuestion(b, item, qs.length + Math.floor(from / 1000), L.price);
      useGame.setState((s) => {
        s.counters.id += 1;
        s.questions.unshift({ id: `q${s.counters.id}`, listingId: L.id, botId: b.id, text, t: to });
      });
      notify('question', `Question from ${b.handle}`, `“${text}” — ${L.title}`, '/sh/questions');
    }
  }
  // bots who asked a question reply to the answer, then decide
  if (followUpAnswers(L, v, from, to)) return;

  if (L.format === 'bin') advanceBin(L, v, from, to, appeal, promo * (couponVisible(L) ? 1.12 : 1), r);
  else advanceAuction(L, v, from, to, promo);
}

/* ───────────────────────── answers to buyer questions ───────────────────────── */

/**
 * How the player's answer left the bot who asked: a multiplier on what it would pay for this
 * listing (1 if it never asked, or hasn't read the answer yet; 0 if the answer was rude).
 */
export function askerMood(listingId: string, botId: string): number {
  const q = useGame.getState().questions.find((x) => x.listingId === listingId && x.botId === botId && x.reaction?.replied);
  if (!q) return 1;
  const re = q.reaction!;
  return ANSWER_MOOD[re.kind] * (re.quick && re.kind !== 'rude' ? 1.02 : 1);
}

function setReaction(qid: string, patch: Partial<QuestionReaction>, threadId?: string): void {
  useGame.setState((s) => {
    const x = s.questions.find((y) => y.id === qid);
    if (!x?.reaction) return;
    Object.assign(x.reaction, patch);
    if (threadId) x.threadId = threadId;
  });
}

/** The bot tells the player what it decided (in the listing's message thread). */
function sayFollowUp(q: Question, L: UserListing, what: FollowUp, outcome: QuestionReaction['outcome'], amount?: number, extra: Partial<QuestionReaction> = {}): void {
  const b = getBot(q.botId)!;
  const text = followUpText(b, what, hashStr(q.id), amount !== undefined ? money(amount) : undefined);
  const threadId = botMessage(b.id, text, L.id, `Re: ${L.title}`, { notify: false });
  setReaction(q.id, { outcome, ...extra }, threadId);
  // a sale or an offer brings its own notification
  if (outcome !== 'bought' && outcome !== 'offer') notify('question', `${b.handle}: ${text.length > 80 ? text.slice(0, 78) + '…' : text}`, L.title, `/my/messages/${threadId}`, { toast: false });
}

/** Make an offer and say so; 'sold' if the player's auto-accept took it, 'none' if it didn't go through. */
function offerAfterAnswer(q: Question, L: UserListing, b: Bot, wtp: number, t: number, r: Rng, fixed?: number): 'sold' | 'offer' | 'none' {
  const sold = botOffer(L, b, wtp, t, r, fixed !== undefined ? { amount: fixed, message: 'Like you said in your answer.' } : undefined);
  const made = useGame.getState().botOffers.find((o) => o.listingId === L.id && o.botId === b.id && o.createdAt === t && o.status === 'pending');
  if (sold) {
    sayFollowUp(q, L, 'offer', 'bought', fixed);
    return 'sold';
  }
  if (made) {
    sayFollowUp(q, L, 'offer', 'offer', made.amount);
    return 'offer';
  }
  return 'none';
}

/**
 * Bots who asked about this listing: once the player answers they reply ("looking into it"),
 * then decide. True if the listing sold.
 */
function followUpAnswers(L: UserListing, v: Valuation, from: number, to: number): boolean {
  const qs = useGame.getState().questions.filter((q) => q.listingId === L.id && q.reaction);
  for (const q of qs) {
    const re = q.reaction!;
    const b = getBot(q.botId);
    if (!b) continue;
    if (!re.replied) {
      if (re.replyAt > to) continue;
      const text = answerReply(b, re.kind, hashStr(q.id), L.format === 'auction');
      const threadId = botMessage(b.id, text, L.id, `Re: ${L.title}`, { notify: false });
      const done = re.kind === 'rude' || re.kind === 'confusing';
      setReaction(q.id, { replied: true, reply: text, ...(done ? { outcome: 'passed' as const } : {}) }, threadId);
      notify('question', `💬 ${b.handle} replied to your answer`, text.length > 90 ? text.slice(0, 88) + '…' : text, `/my/messages/${threadId}`);
      if (done) {
        // put off for good: they stop watching
        useGame.setState((s) => {
          const x = s.listings.find((l) => l.id === L.id)!;
          x.watcherIds = x.watcherIds.filter((id) => id !== b.id);
          x.watchers = x.watcherIds.length;
          if (x.pendingBuyers) x.pendingBuyers = x.pendingBuyers.filter((p) => p.id !== b.id);
        });
      }
      continue;
    }
    if (!re.outcome && re.decideAt <= to) {
      if (decideAfterAnswer(L, v, q, b, Math.max(from, re.decideAt))) return true;
      continue;
    }
    // "drop it to $X and I'll buy it": the player did
    if (re.outcome === 'watching' && re.wantsAt !== undefined && (re.wantsUntil ?? 0) >= from && L.format === 'bin' && buyerPrice(L) <= re.wantsAt) {
      sayFollowUp(q, L, 'bought', 'bought', undefined, { wantsAt: undefined });
      createSale(L.id, b.id, L.price, 'bin', from);
      return true;
    }
  }
  return false;
}

/** What the asker does a few minutes after reading the answer. True if the listing sold. */
function decideAfterAnswer(L: UserListing, v: Valuation, q: Question, b: Bot, t: number): boolean {
  const re = q.reaction!;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(q.id), gameSalt(), 0xf1));
  const wtp = willingnessToPay(b, v, r, true) * askerMood(L.id, b.id);
  const watch = () =>
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      if (!x.watcherIds.includes(b.id)) x.watcherIds.push(b.id);
      x.watchers = x.watcherIds.length;
    });

  if (L.format === 'auction') {
    // they come to the auction as a bidder (if the price is still within reach when they look)
    if (re.kind !== 'vague' || r.chance(0.35)) {
      useGame.setState((s) => {
        const x = s.listings.find((l) => l.id === L.id)!;
        x.pendingBuyers = [...(x.pendingBuyers ?? []).filter((p) => p.id !== b.id), { id: b.id, at: t }];
      });
      watch();
      sayFollowUp(q, L, 'bidding', 'bidding');
    } else sayFollowUp(q, L, 'passed', 'passed');
    return false;
  }

  // a price named in the answer: the seller's own, or a yes to the bot's lowball
  if (re.price !== undefined && re.price < L.price) {
    if (wtp < re.price + L.shipping * 0.5) {
      sayFollowUp(q, L, 'price_high', 'passed');
      return false;
    }
    if (L.acceptsOffers) {
      const res = offerAfterAnswer(q, L, b, wtp, t, r, re.price);
      if (res !== 'none') return res === 'sold';
    } else {
      watch();
      sayFollowUp(q, L, 'wants_price', 'watching', re.price, { wantsAt: re.price, wantsUntil: t + 60 * MIN });
      return false;
    }
  }
  if (re.invitesOffer && L.acceptsOffers && wtp >= L.price * 0.6) {
    const res = offerAfterAnswer(q, L, b, wtp, t, r);
    if (res !== 'none') return res === 'sold';
  }
  const buyP = re.kind === 'helpful' ? 0.8 : re.kind === 'ok' ? 0.6 : 0.3;
  if (wtp >= buyerPrice(L) + L.shipping * 0.5 && r.chance(buyP)) {
    sayFollowUp(q, L, 'bought', 'bought');
    createSale(L.id, b.id, L.price, 'bin', t);
    return true;
  }
  if (L.acceptsOffers && !re.firm && wtp >= L.price * 0.65 && r.chance(0.5)) {
    const res = offerAfterAnswer(q, L, b, wtp, t, r);
    if (res !== 'none') return res === 'sold';
  }
  if (re.kind !== 'vague' && r.chance(0.55)) {
    watch();
    sayFollowUp(q, L, 'watching', 'watching');
  } else sayFollowUp(q, L, 'passed', 'passed');
  return false;
}

/** Answers on listings that sold or ended before the bot got round to them. */
function answersOnClosedListings(now: number): void {
  const st = useGame.getState();
  for (const q of st.questions) {
    const re = q.reaction;
    if (!re || re.outcome) continue;
    const L = st.listings.find((l) => l.id === q.listingId);
    if (L && L.status === 'active') continue;
    const b = getBot(q.botId);
    if (!b) continue;
    if (!re.replied && re.replyAt <= now) {
      const text = followUpText(b, 'gone', hashStr(q.id));
      const threadId = botMessage(b.id, text, q.listingId, `Re: ${L?.title ?? 'your listing'}`, { notify: false });
      setReaction(q.id, { replied: true, reply: text, outcome: 'gone' }, threadId);
    } else if (re.replied && re.decideAt <= now) setReaction(q.id, { outcome: 'gone' });
  }
}

function advanceBin(L: UserListing, v: Valuation, from: number, to: number, appeal: number, promo: number, r: Rng): void {
  const item = getItem(L.itemId);
  const pool = buyersFor(item.topId);

  // seller's offer to watchers
  const wo = L.watcherOffer;
  if (wo && !wo.decided && from >= wo.sentAt + 20_000) {
    let buyer: string | null = null;
    for (const id of L.watcherIds) {
      const b = getBot(id)!;
      const rr = new Rng(hashInts(WORLD_SEED, b.idx, hashStr(L.id), gameSalt(), 0x3a7));
      if (willingnessToPay(b, v, rr, true) >= wo.price + L.shipping * 0.3 && rr.chance(0.75)) {
        buyer = id;
        break;
      }
    }
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      if (x.watcherOffer) x.watcherOffer.decided = true;
    });
    if (buyer) {
      createSale(L.id, buyer, wo.price, 'watchers', to);
      return;
    }
    notify('offer', 'No watchers accepted your offer', `${L.title} — try a slightly better discount.`, '/sh/active', { toast: true });
  }

  // people who watched it while the player was away come back to decide, by the same rules
  // as anyone: buy if it's worth it to them, maybe make an offer, or keep watching
  const due = (L.pendingBuyers ?? []).filter((p) => p.at <= to);
  if (due.length) {
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      x.pendingBuyers = (x.pendingBuyers ?? []).filter((p) => p.at > to);
    });
    for (const p of due.sort((a, b) => a.at - b.at)) {
      const b = getBot(p.id);
      if (!b) continue;
      const rr = new Rng(hashInts(WORLD_SEED, b.idx, hashStr(L.id), gameSalt(), 0xbac));
      // they liked it enough to watch it, so they lean a little keener than a passer-by
      const wtp = willingnessToPay(b, v, rr, true) * rr.float(1, 1.06) * askerMood(L.id, b.id);
      if (wtp >= buyerPrice(L) + L.shipping * 0.5 && rr.chance(0.8)) {
        createSale(L.id, b.id, L.price, 'bin', Math.max(from, p.at));
        return;
      }
      if (L.acceptsOffers && wtp >= L.price * 0.6 && rr.chance(0.55) && botOffer(L, b, wtp, Math.max(from, p.at), rr)) return;
    }
  }

  // straight Buy It Now purchase
  const buyRate = (0.03 + item.demand * 0.25) * promo * appeal * appeal;
  const tBuy = from + expDelay(r, buyRate);
  // offers
  const offerRate = L.acceptsOffers ? (0.03 + item.demand * 0.12) * promo * clamp(appeal + 0.4, 0.3, 2.5) : 0;
  const tOffer = from + expDelay(r, offerRate);
  if (tBuy <= to && tBuy <= tOffer) {
    for (let k = 0; k < 4; k++) {
      const b = pool[Math.floor(r.next() * pool.length)];
      const wtp = willingnessToPay(b, v, r, b.interests.includes(item.topId)) * askerMood(L.id, b.id);
      if (wtp >= buyerPrice(L) + L.shipping * 0.5) {
        if (!multiBuy(L, b, tBuy, r)) createSale(L.id, b.id, L.price, 'bin', tBuy);
        return;
      }
    }
  }
  if (tOffer <= to) {
    const b = pool[Math.floor(r.next() * pool.length)];
    const mood = askerMood(L.id, b.id);
    if (mood > 0) botOffer(L, b, willingnessToPay(b, v, r, b.interests.includes(item.topId)) * mood, tOffer, r);
  }
}

/**
 * The player's order discount ("Buy 2+, save N%"): a bot that's buying one of their Buy It Now
 * items looks at their other ones, and if a second is worth it to them at the discount they buy
 * both in one order, each at the discounted price. True if it did.
 */
export function multiBuy(L: UserListing, b: Bot, t: number, r: Rng): boolean {
  const pct = useGame.getState().settings.orderDiscount ?? 0;
  if (!(pct > 0) || L.format !== 'bin') return false;
  const rate = pct / 100;
  const topId = getItem(L.itemId).topId;
  const others = useGame
    .getState()
    .listings.filter((x) => x.id !== L.id && x.status === 'active' && x.format === 'bin' && !x.closet && t >= x.start && getItem(x.itemId).topId === topId)
    .slice(0, 12);
  for (const M of others) {
    const vm = valuationFor(M, t);
    const wtp = willingnessToPay(b, vm, r, b.interests.includes(topId));
    if (wtp >= M.price * (1 - rate) + M.shipping * 0.5 && r.chance(0.7)) {
      const a = createSale(L.id, b.id, round2(L.price * (1 - rate)), 'bin', t, { rate, with: `s${M.id}` });
      if (!a) return false;
      createSale(M.id, b.id, round2(M.price * (1 - rate)), 'bin', t, { rate, with: a });
      notify('sold', `🛍️ ${b.handle} bought 2 items with your ${pct}% order discount`, `${L.title} + ${M.title}`, '/sh/orders');
      return true;
    }
  }
  return false;
}

/** A bot makes an offer on the player's fixed-price listing. True if it ended in a sale. */
export function botOffer(L: UserListing, b: Bot, wtp: number, t: number, r: Rng, fixed?: { amount: number; message: string }): boolean {
  const st = useGame.getState();
  const active = st.botOffers.filter((o) => o.listingId === L.id && (o.status === 'pending' || o.status === 'countered'));
  if (active.length >= 3 || active.some((o) => o.botId === b.id)) return false;
  const pct =
    b.personality === 'lowballer'
      ? r.float(0.45, 0.65)
      : b.personality === 'flipper'
        ? r.float(0.6, 0.78)
        : b.personality === 'bargain'
          ? r.float(0.68, 0.85)
          : b.personality === 'collector'
            ? r.float(0.8, 0.95)
            : r.float(0.72, 0.92);
  let amount = round2(Math.min(L.price * pct, wtp));
  amount = Math.max(1, Math.floor(amount));
  if (amount >= L.price) amount = Math.floor(L.price * 0.95);
  // a price the seller named in a public answer
  if (fixed) amount = round2(Math.min(fixed.amount, L.price));
  if (amount < L.price * 0.3) return false;
  const rules = offerThresholds(L);
  if (rules.decline && amount < rules.decline) {
    notify('offer', `Offer auto-declined: ${money(amount)}`, `${b.handle} on ${L.title} (below your ${money(rules.decline)} minimum).`, '/sh/offers', { toast: false });
    return false;
  }
  if (rules.accept && amount >= rules.accept) {
    notify('offer', `Offer auto-accepted: ${money(amount)}`, `${b.handle} on ${L.title}.`, '/sh/orders', { toast: false });
    createSale(L.id, b.id, amount, 'offer', t);
    return true;
  }
  const offer: BotOffer = {
    id: `bo${Math.floor(t).toString(36)}${b.idx}`,
    listingId: L.id,
    botId: b.id,
    amount,
    status: 'pending',
    createdAt: t,
    expiresAt: t + 30 * MIN,
    round: 1,
    message: fixed?.message ?? botOfferMessage(b, hashStr(L.id) + b.idx),
    wtp: Math.max(amount, round2(wtp)),
  };
  useGame.setState((s) => {
    s.botOffers.unshift(offer);
    if (s.botOffers.length > 300) s.botOffers.length = 300;
  });
  notify('offer', `New offer: ${money(amount)}`, `${b.handle} made an offer on ${L.title} (${Math.round((amount / L.price) * 100)}% of your price).`, '/sh/offers');
  return false;
}

/** The player's auction as the bidding engine sees it. */
export function userAuctionEnv(L: UserListing, v: Valuation, promo: number): SimEnv {
  const item = getItem(L.itemId);
  const trust = clamp(1 - v.risk * 0.8, 0.3, 1);
  const topId = item.topId;
  // time away pushes the end back, so the auction's own start is its end less its length
  const length = Math.max(MIN, L.durationMin * MIN);
  return {
    start: L.end - length,
    end: L.end,
    price: L.price,
    reserve: L.reserve,
    seed: hashInts(WORLD_SEED, hashStr(L.id), gameSalt(), 0xa11),
    sellerId: ME,
    value: Math.max(0.5, v.value - L.shipping * 0.5),
    looks: looksFor(item.demand, length, promo) * trust,
    demand: item.demand,
    pool: buyersFor(topId),
    lookup: getBot,
    valuation: (b, r) => willingnessToPay(b, v, r, b.interests.includes(topId)) * askerMood(L.id, b.id) - L.shipping * 0.5,
  };
}

function advanceAuction(L: UserListing, v: Valuation, from: number, to: number, promo: number): void {
  // Buy It Now on an auction: until the first bid, a keen buyer can simply take it at that price
  if (L.buyNow && L.buyNow > 0 && L.bids.length === 0) {
    const item = getItem(L.itemId);
    const pool = buyersFor(item.topId);
    const r = rngFor(L, from, 0xb17);
    const t = from + expDelay(r, (0.02 + item.demand * 0.2) * promo);
    if (t <= to) {
      for (let k = 0; k < 4; k++) {
        const b = pool[Math.floor(r.next() * pool.length)];
        if (willingnessToPay(b, v, r, b.interests.includes(item.topId)) >= L.buyNow + L.shipping * 0.5) {
          createSale(L.id, b.id, L.buyNow, 'bin', t);
          return;
        }
      }
    }
  }
  const st: SimState = L.sim ? structuredClone(L.sim) : newSimState(from);
  // time the auction wasn't being played (old saves, vacation) is skipped, not crammed in
  if (st.seg < from) {
    const gap = from - st.seg;
    for (const e of st.q) e.t += gap;
    st.seg = from;
  }
  // people who were watching while the player was away come to bid
  const due = (L.pendingBuyers ?? []).filter((p) => p.at <= to);
  const fresh = stepAuction(
    userAuctionEnv(L, v, promo),
    st,
    L.bids,
    to,
    due.map((p) => ({ id: p.id, t: p.at })),
  );
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === L.id)!;
    x.sim = st;
    if (fresh.length) x.bids.push(...fresh);
    if (due.length) x.pendingBuyers = (x.pendingBuyers ?? []).filter((p) => p.at > to);
  });
  if (!fresh.length) return;
  const cur = useGame.getState().listings.find((l) => l.id === L.id)!;
  const after = replay(cur, cur.bids, to);
  if (to > simNow() - MIN) notify('offer', `New bid: ${money(after.price)}`, `${after.bidCount} bid${after.bidCount === 1 ? '' : 's'} on ${L.title}`, `/itm/${L.id}`, { toast: false });
}

/* ───────────────────────── bot offers: counteroffers & expiry ───────────────────────── */

export function processBotOffers(now: number): void {
  const st = useGame.getState();
  for (const o of st.botOffers) {
    if (o.status === 'pending' && now >= o.expiresAt) {
      useGame.setState((s) => {
        const x = s.botOffers.find((y) => y.id === o.id)!;
        x.status = 'expired';
      });
      continue;
    }
    if (o.status !== 'countered' || !o.respondAt || now < o.respondAt) continue;
    const L = st.listings.find((l) => l.id === o.listingId);
    const b = getBot(o.botId)!;
    if (!L || L.status !== 'active') {
      useGame.setState((s) => {
        s.botOffers.find((y) => y.id === o.id)!.status = 'expired';
      });
      continue;
    }
    const counter = o.counter!;
    const r = new Rng(hashInts(WORLD_SEED, hashStr(o.id), o.round));
    if (counter <= o.wtp || (b.personality === 'impatient' && counter <= o.wtp * 1.08)) {
      useGame.setState((s) => {
        const x = s.botOffers.find((y) => y.id === o.id)!;
        x.status = 'accepted';
        x.amount = counter;
        x.reply = offerResponseText(b, 'accept', counter, o.round);
      });
      notify('offer', `${b.handle} accepted your counteroffer`, `${money(counter)} for ${L.title}`, '/sh/orders');
      createSale(L.id, b.id, counter, 'offer', now);
    } else if (o.round < 3 && b.personality !== 'impatient' && r.chance(0.6)) {
      const back = Math.floor(Math.min(o.wtp, (o.amount + counter) / 2));
      useGame.setState((s) => {
        const x = s.botOffers.find((y) => y.id === o.id)!;
        x.status = 'pending';
        x.amount = Math.max(x.amount + 1, back);
        x.counter = undefined;
        x.round += 1;
        x.respondAt = undefined;
        x.expiresAt = now + 30 * MIN;
        x.reply = offerResponseText(b, 'counter', x.amount, o.round);
        x.message = x.reply;
      });
      notify('offer', `${b.handle} countered: ${money(Math.max(o.amount + 1, back))}`, L.title, '/sh/offers');
    } else {
      useGame.setState((s) => {
        const x = s.botOffers.find((y) => y.id === o.id)!;
        x.status = 'declined';
        x.reply = offerResponseText(b, 'decline', counter, o.round);
      });
      notify('offer', `${b.handle} declined your counteroffer`, L.title, '/sh/offers', { toast: false });
    }
  }
}

/* ───────────────────────── after the sale ───────────────────────── */

const PART_WORDS = /(missing|no |without|not included|parts only|for parts|broken|doesn'?t work|not working|as[- ]is|replica|fake|knock ?off)/i;

/** Did the player's listing honestly describe what's in the box? */
export function saleProblem(sale: Sale): { kind: 'scam' | 'broken' | 'condition' | 'missing' | null; gap: number } {
  const L = useGame.getState().listings.find((l) => l.id === sale.listingId);
  if (!L) return { kind: null, gap: 0 };
  const text = `${L.title} ${L.description}`;
  // public answers to buyer questions are part of the listing: they can disclose a problem, or promise too much
  const answers = useGame
    .getState()
    .questions.filter((q) => q.listingId === L.id && q.answer && (q.answeredAt ?? Infinity) <= sale.soldAt)
    .map((q) => q.answer!)
    .join(' \n ');
  const said = answerClaims(answers);
  const told = `${text} ${answers}`;
  const gap = CONDITION_RANK[sale.claimedCondition] - CONDITION_RANK[L.truth.condition];
  if (L.truth.scam === 'knockoff' && said.includes('authentic')) return { kind: 'scam', gap };
  if (L.truth.scam && L.truth.scam !== 'downgrade' && !(L.truth.scam === 'knockoff' && /replica|knock ?off|fake|inspired/i.test(told))) return { kind: 'scam', gap };
  if (L.truth.broken && said.includes('working')) return { kind: 'broken', gap };
  if (L.truth.broken && sale.claimedCondition !== 'PARTS' && !/(not working|for parts|broken|doesn'?t work|as[- ]is)/i.test(told)) return { kind: 'broken', gap };
  if (gap >= 1) return { kind: 'condition', gap };
  const truthRank = CONDITION_RANK[L.truth.condition];
  if (said.includes('sealed') && L.truth.condition !== 'NEW_IN_BOX') return { kind: 'condition', gap: 1 };
  if (said.includes('new') && truthRank < CONDITION_RANK.NEW_OTHER) return { kind: 'condition', gap: 1 };
  if (said.includes('flawless') && truthRank < CONDITION_RANK.LIKE_NEW) return { kind: 'condition', gap: 1 };
  if (said.includes('complete') && L.truth.missing.length) return { kind: 'missing', gap };
  // claims in the text the item can't back up count as "not as described" too
  const truth = L.truth.condition;
  if (/\b(sealed|unopened|factory[- ]sealed)\b/i.test(text) && truth !== 'NEW_IN_BOX') return { kind: 'condition', gap: Math.max(1, gap) };
  if (/\b(brand[- ]new|never used|unused)\b/i.test(text) && CONDITION_RANK[truth] < CONDITION_RANK.NEW_OTHER) return { kind: 'condition', gap: Math.max(1, gap) };
  if (/\bmint\b/i.test(text) && CONDITION_RANK[truth] < CONDITION_RANK.LIKE_NEW) return { kind: 'condition', gap: Math.max(1, gap) };
  if (L.truth.missing.length && !L.truth.missing.some((m) => told.toLowerCase().includes(m.toLowerCase().split(' ').pop()!)) && !PART_WORDS.test(told)) return { kind: 'missing', gap };
  return { kind: null, gap };
}

export function processSales(now: number, offlineGap = 0): void {
  const st = useGame.getState();
  for (const sale of st.sales) {
    if (sale.status === 'awaiting_shipment') {
      if (offlineGap > 0) {
        // the clock doesn't count against you while the app was closed
        useGame.setState((s) => {
          s.sales.find((y) => y.id === sale.id)!.shipBy += offlineGap;
        });
        continue;
      }
      if (now > sale.shipBy && !sale.notified.includes('late')) {
        useGame.setState((s) => {
          s.sales.find((y) => y.id === sale.id)!.notified.push('late');
        });
        notify('sold', '⏰ Ship your sold item now', `${sale.title} is past its ship-by time. Late shipments hurt your seller level.`, `/sale/${sale.id}`);
      }
      if (now > sale.shipBy + 15 * MIN) cancelSale(sale.id, 'The buyer cancelled because the item wasn’t shipped.');
      continue;
    }
    if (sale.status === 'shipped' && sale.deliverAt && now >= sale.deliverAt) {
      if (sale.transit === 'lost') {
        if (now >= sale.deliverAt + LOST_AFTER) saleLost(sale);
        continue;
      }
      useGame.setState((s) => {
        const x = s.sales.find((y) => y.id === sale.id)!;
        x.status = 'delivered';
        x.deliveredAt = sale.deliverAt;
      });
      notify('shipping', 'Delivered to your buyer', sale.title, '/sh/orders', { toast: false });
      continue;
    }
    if (sale.status === 'delivered' && !sale.notified.includes('inspected')) {
      const r = new Rng(hashInts(WORLD_SEED, hashStr(sale.id), gameSalt(), 0x1e5));
      if (now < (sale.deliveredAt ?? now) + r.float(0.4, 1.6) * MIN) continue;
      useGame.setState((s) => {
        s.sales.find((y) => y.id === sale.id)!.notified.push('inspected');
      });
      inspectDelivery(sale, r, now);
      continue;
    }
    if (sale.status === 'completed' && sale.feedbackDueAt && !sale.feedbackFromBuyer && now >= sale.feedbackDueAt) leaveBuyerFeedbackFor(sale.id, now);
  }
}

/**
 * The buyer of one of the player's sales leaves feedback: exactly once per sale, and only by
 * the bot that actually bought it.
 */
function leaveBuyerFeedbackFor(saleId: string, now: number): void {
  const sale = useGame.getState().sales.find((y) => y.id === saleId);
  if (!sale) return;
  const buyer = getBot(sale.buyerId);
  if (!buyer) return;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(sale.id), gameSalt(), 0xfb1));
  const prob = saleProblem(sale);
  const rating: 'positive' | 'neutral' = sale.late || prob.kind ? (r.chance(0.5) ? 'neutral' : 'positive') : 'positive';
  const stars = {
    described: prob.kind ? 3 : r.chance(0.85) ? 5 : 4,
    communication: r.chance(0.8) ? 5 : 4,
    shippingTime: sale.late ? 2 : r.chance(0.8) ? 5 : 4,
    shippingCost: sale.shipping === 0 ? 5 : r.chance(0.6) ? 5 : 4,
  };
  const id = `fb${sale.id}`;
  let added = false;
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === saleId);
    // never twice for one sale, and never from anyone but its buyer
    if (!x || x.feedbackFromBuyer || x.buyerId !== buyer.id || s.feedback.some((f) => f.id === id)) return;
    x.feedbackFromBuyer = rating;
    x.feedbackDueAt = undefined;
    s.feedback.unshift({
      id,
      t: now,
      from: buyer.id,
      to: ME,
      role: 'seller',
      rating,
      stars,
      comment: feedbackComment(rating, 'seller', hashStr(sale.id), buyer.tone),
      title: sale.title,
      price: sale.price,
      saleId: sale.id,
    });
    added = true;
  });
  if (added) notify('feedback', rating === 'positive' ? `⭐ Positive feedback from ${buyer.handle}` : `Neutral feedback from ${buyer.handle}`, sale.title, '/my/feedback');
}

/** The carrier lost one of the player's parcels: insurance covers it, otherwise the buyer is refunded. */
function saleLost(sale: Sale): void {
  const buyer = getBot(sale.buyerId);
  if (sale.insured) {
    useGame.setState((s) => {
      const x = s.sales.find((y) => y.id === sale.id)!;
      x.status = 'completed';
      x.notified.push('lost');
    });
    notify(
      'shipping',
      '📭 Parcel lost — covered by your insurance',
      `${sale.carrier} lost ${sale.title}. The insurer refunded ${buyer ? buyer.handle : 'the buyer'}, so you keep the sale.`,
      `/sale/${sale.id}`,
    );
    return;
  }
  const amt = round2(sale.price + sale.shipping);
  addLedger('refund_out', -amt, `Parcel lost in transit — buyer refunded · ${sale.title}`, sale.id);
  creditFeeForRefund(sale, amt, sale.id);
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === sale.id)!;
    x.status = 'lost';
    x.notified.push('lost');
  });
  notify(
    'shipping',
    '📭 Parcel lost in transit',
    `${sale.carrier} lost ${sale.title}. It wasn’t insured, so ${buyer ? buyer.handle : 'the buyer'} was refunded ${money(amt)} (your fee was credited back). Add shipping insurance at the label to be covered next time.`,
    `/sale/${sale.id}`,
  );
}

function inspectDelivery(sale: Sale, r: Rng, now: number): void {
  const buyer = getBot(sale.buyerId)!;
  if (sale.transit === 'damaged') {
    if (sale.insured) {
      // the insurer pays the buyer back for the damage; the sale stands
      useGame.setState((s) => {
        const x = s.sales.find((y) => y.id === sale.id)!;
        x.status = 'completed';
        x.notified.push('damaged');
      });
      notify('shipping', '📦 Arrived damaged — covered by your insurance', `${sale.title} was damaged on the way. The insurer refunded ${buyer.handle}, so you keep the sale.`, `/sale/${sale.id}`);
      return;
    }
    openTransitDamageCase(sale.id, now);
    return;
  }
  const prob = saleProblem(sale);
  let claimP = 0;
  if (prob.kind === 'scam') claimP = 0.97;
  else if (prob.kind === 'broken') claimP = 0.9;
  else if (prob.kind === 'condition') claimP = prob.gap >= 2 ? 0.88 : 0.5;
  else if (prob.kind === 'missing') claimP = 0.55;
  else claimP = buyer.personality === 'sketchy' ? 0.12 : 0.015;
  if (r.chance(claimP)) {
    const reason =
      prob.kind === 'scam'
        ? useGame.getState().listings.find((l) => l.id === sale.listingId)?.truth.scam === 'knockoff'
          ? 'counterfeit'
          : useGame.getState().listings.find((l) => l.id === sale.listingId)?.truth.scam === 'wrong_model'
            ? 'wrong_item'
            : 'not_as_described'
        : prob.kind === 'broken'
          ? 'doesnt_work'
          : prob.kind === 'missing'
            ? 'missing_parts'
            : prob.kind === 'condition'
              ? 'not_as_described'
              : r.pick(['not_as_described', 'damaged'] as const);
    openSellerCase(sale.id, reason, now);
    return;
  }
  // happy buyer: the sale is complete. Most buyers leave feedback a little later; some never do.
  const leaves = r.chance(buyer.personality === 'impatient' ? 0.6 : buyer.personality === 'collector' || buyer.personality === 'premium' ? 0.9 : 0.8);
  const delay = r.float(2, 25) * MIN;
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === sale.id)!;
    x.status = 'completed';
    if (leaves && !x.feedbackFromBuyer) x.feedbackDueAt = now + delay;
  });
}

export function cancelSale(saleId: string, why: string): void {
  const st = useGame.getState();
  const sale = st.sales.find((x) => x.id === saleId);
  if (!sale || sale.status !== 'awaiting_shipment') return;
  const buyer = getBot(sale.buyerId);
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === saleId)!;
    x.status = 'cancelled';
    s.stats.lateShipments += 1;
    const L = s.listings.find((l) => l.id === sale.listingId);
    if (L) L.status = 'ended';
    if (sale.invId) {
      const i = s.inventory.find((y) => y.id === sale.invId);
      if (i) {
        i.soldAt = undefined;
        i.listingId = undefined;
      }
    }
    if (!s.feedback.some((f) => f.id === `fbx${saleId}`))
      s.feedback.unshift({
        id: `fbx${saleId}`,
        saleId,
        t: simNow(),
        from: sale.buyerId,
        to: ME,
        role: 'seller',
        rating: 'negative',
        comment: 'Seller never shipped. Had to cancel.',
        title: sale.title,
        price: sale.price,
      });
  });
  addLedger('refund_out', -round2(sale.price + sale.shipping), `Cancelled order refunded · ${sale.title}`, saleId);
  addLedger('fee_fvf', round2(sale.fvf + sale.promoFee), `Fee credit for cancelled order · ${sale.title}`, saleId);
  reverseDonation(sale, 1, saleId);
  notify('sold', 'Order cancelled', `${why} ${buyer ? buyer.handle : 'The buyer'} was refunded and left negative feedback.`, '/sh/orders');
}

export function conditionGap(a: Condition, b: Condition): number {
  return CONDITION_RANK[a] - CONDITION_RANK[b];
}
