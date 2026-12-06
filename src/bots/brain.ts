import { getItem, CONDITION_RANK } from '../catalog';
import type { Condition } from '../catalog/types';
import { getBots, getBot, type Bot } from './botGen';
import { Rng, hashInts, hashStr, WORLD_SEED, clamp } from '../lib/rng';
import { MIN, DAY, round2 } from '../pricing/market';
import { valueListing, willingnessToPay, type Valuation } from '../pricing/engine';
import { useGame, simNow, addLedger, notify, money, gameSalt } from '../store/game';
import type { Sale, BotOffer, Place } from '../store/types';
import type { UserListing, AuctionBid } from '../sim/types';
import { replay, ME, minNextBid } from '../sim/auction';
import { world, mySellerView } from '../sim/market';
import { sellerFees } from '../economy/economy';
import { recordSales } from '../store/live';
import { botQuestion, botOfferMessage, offerResponseText, feedbackComment, botReplyToAnswer } from './templates';
import { botMessage } from '../sim/actions';
import { shipSale, buyerPaidMessage } from '../sell/sell';
import { openSellerCase } from '../returns/cases';
import { SLOT_COUNT } from '../sim/world';

/*
 * The bot brain for the PLAYER's listings: views, watchers, questions, offers, bids and
 * purchases; and the buyer side of the player's sales (delivery inspection, feedback,
 * not-as-described claims when the player overstated the condition).
 */

const STEP = 15_000; // evaluate listings every 15 sim-seconds
const MAX_CATCHUP = 2 * DAY;

/* ───────────────────────── helpers ───────────────────────── */

let compCache: { at: number; map: Map<number, number> } | null = null;
function competition(itemId: number, now: number): number {
  if (!compCache || now - compCache.at > MIN) {
    const map = new Map<number, number>();
    const w = world();
    for (let s = 0; s < SLOT_COUNT; s++) {
      const L = w.current[s];
      if (!w.isActive(L, now)) continue;
      map.set(L.itemId, (map.get(L.itemId) ?? 0) + 1);
    }
    compCache = { at: now, map };
  }
  return compCache.map.get(itemId) ?? 0;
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
  return valueListing({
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

export function createSale(listingId: string, buyerId: string, price: number, via: Sale['via'], t: number): string | null {
  const st = useGame.getState();
  const L = st.listings.find((l) => l.id === listingId);
  if (!L || L.status !== 'active') return null;
  const buyer = getBot(buyerId)!;
  const fees = sellerFees(price, L.shipping, L.promoted ? L.promoRate : 0);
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
  addLedger('fee_fvf', -fees.fvf, `Final value fee (13%) · ${L.title}`, saleId);
  if (fees.promo > 0) addLedger('fee_promo', -fees.promo, `Promoted listing fee (${L.promoRate}%) · ${L.title}`, saleId);
  recordSales([{ itemId: L.itemId, ev: { t, price: sale.price, cond: L.condition, src: 'me' } }]);
  notify('sold', `💰 You sold it! ${money(price)}`, `${L.title} sold to ${buyer.handle}. Ship it within ${L.handlingMin + 6} minutes.`, `/sale/${saleId}`);
  if (useGame.getState().settings.autoShip) shipSale(saleId);
  else buyerPaidMessage(buyerId, L.title, hashStr(saleId));
  return saleId;
}

/* ───────────────────────── my listings ───────────────────────── */

export function processMyListings(now: number): void {
  const st = useGame.getState();
  if (!st.listings.length) return;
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
    notify(
      'sold',
      'Your auction ended without a sale',
      `${L.title}${stt.highBidder && !stt.reserveMet ? ' — the reserve price wasn’t met.' : ' — no bids.'} Try relisting with a lower starting price.`,
      '/sh/unsold',
    );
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
  notify('sold', 'Listing ended unsold', L.title, '/sh/unsold', { toast: t > simNow() - MIN });
}

function advanceListing(L: UserListing, from: number, to: number): void {
  const item = getItem(L.itemId);
  const v = valuationFor(L, from);
  const dtMin = (to - from) / MIN;
  const r = rngFor(L, from, 1);
  const promo = L.promoted ? 1 + L.promoRate * 0.12 : 1;
  const priceNow = L.format === 'bin' ? L.price : replay(L, L.bids, from).price;
  const ratio = (priceNow + L.shipping) / Math.max(1, v.value + L.shipping * 0.9);
  const appeal = clamp(Math.exp(-(ratio - 0.85) * 3.2), 0.05, 4);
  const fresh = from - L.start < 10 * MIN ? 1.4 : 1;

  // views & watchers
  const viewRate = (0.5 + item.demand * 7) * promo * fresh * clamp(0.6 + appeal * 0.4, 0.4, 1.8);
  const newViews = r.poisson(viewRate * dtMin);
  const watchAdds: string[] = [];
  if (newViews) {
    const pool = buyersFor(item.topId);
    const nWatch = r.poisson(newViews * 0.05 * clamp(appeal, 0.3, 2));
    for (let i = 0; i < nWatch; i++) {
      const b = pool[Math.floor(r.next() * pool.length)];
      if (!L.watcherIds.includes(b.id) && !watchAdds.includes(b.id)) watchAdds.push(b.id);
    }
  }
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
  // answered questions nudge the asker toward buying
  for (const q of qs) {
    if (!q.answeredAt || q.threadId === 'followed' || q.answeredAt > to) continue;
    useGame.setState((s) => {
      const x = s.questions.find((y) => y.id === q.id);
      if (x) x.threadId = 'followed';
    });
    const b = getBot(q.botId)!;
    const rr = new Rng(hashInts(WORLD_SEED, hashStr(q.id), gameSalt(), 0xf0));
    botMessage(b.id, botReplyToAnswer(b, hashStr(q.id)), undefined, `Re: ${L.title}`, { notify: false });
    const wtp = willingnessToPay(b, v, rr, true) * 1.05;
    if (L.format === 'bin' && wtp >= L.price && rr.chance(0.55)) {
      createSale(L.id, b.id, L.price, 'bin', to);
      return;
    }
  }

  if (L.format === 'bin') advanceBin(L, v, from, to, appeal, promo, r);
  else advanceAuction(L, v, from, to, promo, r);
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

  // straight Buy It Now purchase
  const buyRate = (0.03 + item.demand * 0.25) * promo * appeal * appeal;
  const tBuy = from + expDelay(r, buyRate);
  // offers
  const offerRate = L.acceptsOffers ? (0.03 + item.demand * 0.12) * promo * clamp(appeal + 0.4, 0.3, 2.5) : 0;
  const tOffer = from + expDelay(r, offerRate);
  if (tBuy <= to && tBuy <= tOffer) {
    for (let k = 0; k < 4; k++) {
      const b = pool[Math.floor(r.next() * pool.length)];
      const wtp = willingnessToPay(b, v, r, b.interests.includes(item.topId));
      if (wtp >= L.price + L.shipping * 0.5) {
        createSale(L.id, b.id, L.price, 'bin', tBuy);
        return;
      }
    }
  }
  if (tOffer <= to) {
    const st = useGame.getState();
    const active = st.botOffers.filter((o) => o.listingId === L.id && (o.status === 'pending' || o.status === 'countered'));
    if (active.length >= 3) return;
    const b = pool[Math.floor(r.next() * pool.length)];
    if (active.some((o) => o.botId === b.id)) return;
    const wtp = willingnessToPay(b, v, r, b.interests.includes(item.topId));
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
    if (amount < L.price * 0.3) return;
    if (L.autoDecline && amount < L.autoDecline) {
      notify('offer', `Offer auto-declined: ${money(amount)}`, `${b.handle} on ${L.title} (below your ${money(L.autoDecline)} minimum).`, '/sh/offers', { toast: false });
      return;
    }
    if (L.autoAccept && amount >= L.autoAccept) {
      notify('offer', `Offer auto-accepted: ${money(amount)}`, `${b.handle} on ${L.title}.`, '/sh/orders', { toast: false });
      createSale(L.id, b.id, amount, 'offer', tOffer);
      return;
    }
    const offer: BotOffer = {
      id: `bo${Math.floor(tOffer).toString(36)}${b.idx}`,
      listingId: L.id,
      botId: b.id,
      amount,
      status: 'pending',
      createdAt: tOffer,
      expiresAt: tOffer + 30 * MIN,
      round: 1,
      message: botOfferMessage(b, hashStr(L.id) + b.idx),
      wtp: Math.max(amount, round2(wtp)),
    };
    useGame.setState((s) => {
      s.botOffers.unshift(offer);
      if (s.botOffers.length > 300) s.botOffers.length = 300;
    });
    notify('offer', `New offer: ${money(amount)}`, `${b.handle} made an offer on ${L.title} (${Math.round((amount / L.price) * 100)}% of your price).`, '/sh/offers');
  }
}

function insertBid(L: UserListing, bid: AuctionBid): void {
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === L.id)!;
    x.bids.push(bid);
    x.bids.sort((a, b) => a.t - b.t);
  });
}

function advanceAuction(L: UserListing, v: Valuation, from: number, to: number, promo: number, r: Rng): void {
  const item = getItem(L.itemId);
  const startRatio = L.price / Math.max(1, v.value);
  const dur = Math.max(MIN, L.end - L.start);
  // more bidders show up for short auctions, cheap starts, demand and promotion
  const expectedBidders = (1.2 + item.demand * 9) * clamp(1.5 - startRatio, 0.15, 1.6) * promo;
  const perMin = expectedBidders / (dur / MIN);
  let t = from;
  const pool = buyersFor(item.topId);
  for (let guard = 0; guard < 12; guard++) {
    t += expDelay(r, perMin);
    if (t > to) break;
    const b = pool[Math.floor(r.next() * pool.length)];
    const cur = useGame.getState().listings.find((l) => l.id === L.id)!;
    if (cur.bids.some((x) => x.bidder === b.id && x.t <= t + 60_000)) continue;
    const st = replay(cur, cur.bids, t);
    const wtp = willingnessToPay(b, v, r, b.interests.includes(item.topId));
    if (wtp < minNextBid(st, cur)) continue;
    const sniper = (b.personality === 'collector' || b.personality === 'flipper') && r.chance(0.5);
    if (sniper && L.end - t > 40_000) {
      insertBid(cur, { t: L.end - r.float(2, 25) * 1000, bidder: b.id, max: wtp });
    } else {
      const stepFirst = r.chance(0.4) && wtp > minNextBid(st, cur) * 1.2;
      if (stepFirst) {
        insertBid(cur, { t, bidder: b.id, max: round2(minNextBid(st, cur)) });
        insertBid(cur, { t: Math.min(L.end - 1000, t + r.float(0.2, 0.6) * (L.end - t)), bidder: b.id, max: wtp });
      } else insertBid(cur, { t, bidder: b.id, max: wtp });
      const after = replay(useGame.getState().listings.find((l) => l.id === L.id)!, useGame.getState().listings.find((l) => l.id === L.id)!.bids, t + 1);
      if (to > simNow() - MIN) notify('offer', `New bid: ${money(after.price)}`, `${after.bidCount} bid${after.bidCount === 1 ? '' : 's'} on ${L.title}`, `/itm/${L.id}`, { toast: false });
    }
  }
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
  const gap = CONDITION_RANK[sale.claimedCondition] - CONDITION_RANK[L.truth.condition];
  if (L.truth.scam && L.truth.scam !== 'downgrade' && !(L.truth.scam === 'knockoff' && /replica|knock ?off|fake|inspired/i.test(text))) return { kind: 'scam', gap };
  if (L.truth.broken && sale.claimedCondition !== 'PARTS' && !/(not working|for parts|broken|doesn'?t work|as[- ]is)/i.test(text)) return { kind: 'broken', gap };
  if (gap >= 1) return { kind: 'condition', gap };
  if (L.truth.missing.length && !L.truth.missing.some((m) => text.toLowerCase().includes(m.toLowerCase().split(' ').pop()!)) && !PART_WORDS.test(text)) return { kind: 'missing', gap };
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
    }
  }
}

function inspectDelivery(sale: Sale, r: Rng, now: number): void {
  const buyer = getBot(sale.buyerId)!;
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
  // happy buyer: feedback
  const rating: 'positive' | 'neutral' = sale.late || prob.kind ? (r.chance(0.5) ? 'neutral' : 'positive') : 'positive';
  const stars = {
    described: prob.kind ? 3 : r.chance(0.85) ? 5 : 4,
    communication: r.chance(0.8) ? 5 : 4,
    shippingTime: sale.late ? 2 : r.chance(0.8) ? 5 : 4,
    shippingCost: sale.shipping === 0 ? 5 : r.chance(0.6) ? 5 : 4,
  };
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === sale.id)!;
    x.status = 'completed';
    x.feedbackFromBuyer = rating;
    s.feedback.unshift({
      id: `fb${sale.id}`,
      t: now,
      from: buyer.id,
      to: ME,
      role: 'seller',
      rating,
      stars,
      comment: feedbackComment(rating, 'seller', hashStr(sale.id), buyer.tone),
      title: sale.title,
      price: sale.price,
    });
  });
  notify('feedback', rating === 'positive' ? `⭐ Positive feedback from ${buyer.handle}` : `Neutral feedback from ${buyer.handle}`, sale.title, '/my/feedback');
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
    s.feedback.unshift({
      id: `fb${saleId}`,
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
  notify('sold', 'Order cancelled', `${why} ${buyer ? buyer.handle : 'The buyer'} was refunded and left negative feedback.`, '/sh/orders');
}

export function conditionGap(a: Condition, b: Condition): number {
  return CONDITION_RANK[a] - CONDITION_RANK[b];
}
