import { hashInts, Rng, WORLD_SEED, clamp } from '../lib/rng';
import { getItem } from '../catalog';
import { getBots, type Bot } from '../bots/botGen';
import { bidIncrement, fairValue, round2 } from '../pricing/market';
import type { AuctionBid, AuctionState, BidHistoryRow, Listing } from './types';

export const ME = 'me';

let interestCache: Map<string, Bot[]> | null = null;
function biddersFor(topId: string): Bot[] {
  if (!interestCache) {
    interestCache = new Map();
    for (const b of getBots()) {
      if (b.personality === 'scammer') continue;
      for (const t of b.interests) {
        const arr = interestCache.get(t);
        if (arr) arr.push(b);
        else interestCache.set(t, [b]);
      }
    }
  }
  return interestCache.get(topId) ?? getBots();
}

const eventCache = new Map<string, AuctionBid[]>();

/** Deterministic bot bidding plan for an auction (bids may be in the future). */
export function botBidEvents(L: Listing): AuctionBid[] {
  const hit = eventCache.get(L.id);
  if (hit) return hit;
  const item = getItem(L.itemId);
  const r = new Rng(hashInts(WORLD_SEED, L.bidSeed, 0xb1d));
  const fair = fairValue(item, L.condition, L.start);
  // perceived value: listings with risk signals attract less
  let appeal = 1;
  if (L.photos === 0) appeal *= 0.75;
  if (L.returns === '30d') appeal *= 1.04;
  if (L.shipping > 0) appeal *= clamp(1 - L.shipping / Math.max(20, fair), 0.7, 1);
  const startRatio = L.price / Math.max(1, fair);
  const lambda = (0.6 + item.demand * 5.5) * clamp(1.4 - startRatio, 0.25, 1.4) * (L.promoted ? 1.2 : 1);
  const n = Math.min(16, r.poisson(lambda));
  const pool = biddersFor(item.topId);
  const dur = L.end - L.start;
  const events: AuctionBid[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const b = pool[Math.floor(r.next() * pool.length)];
    if (used.has(b.id) || b.id === L.sellerId) continue;
    used.add(b.id);
    const trueMax = round2(fair * appeal * b.budget * Math.exp(r.normal(0, 0.11)));
    if (trueMax < L.price) continue;
    const sniper = b.personality === 'collector' || b.personality === 'flipper' ? r.chance(0.45) : r.chance(0.18);
    if (sniper) {
      const lead = r.float(1.5, Math.min(28, dur / 6000));
      events.push({ t: L.end - lead * 1000, bidder: b.id, max: trueMax });
    } else {
      const steps = r.int(1, 3);
      let t = L.start + r.float(0.02, 0.75) * dur;
      for (let s = 0; s < steps; s++) {
        const frac = steps === 1 ? 1 : [0.62, 0.84, 1][s + (3 - steps)];
        events.push({ t, bidder: b.id, max: round2(Math.max(L.price, trueMax * frac)) });
        t = t + r.float(0.04, 0.25) * (L.end - t);
        if (t >= L.end - 1000) break;
      }
    }
  }
  events.sort((a, b) => a.t - b.t);
  if (eventCache.size > 20000) eventCache.clear();
  eventCache.set(L.id, events);
  return events;
}

/**
 * When the player outbids a bot, some bots fight back: they raise their max once, either a
 * little later or with a last-second snipe. Deterministic given the player's bid times.
 */
export function reactionEvents(L: Listing, botEvents: AuctionBid[], userBids: AuctionBid[]): AuctionBid[] {
  if (!userBids.length) return [];
  const item = getItem(L.itemId);
  const fair = fairValue(item, L.condition, L.start);
  const lastMax = new Map<string, number>();
  for (const e of botEvents) lastMax.set(e.bidder, Math.max(lastMax.get(e.bidder) ?? 0, e.max));
  const out: AuctionBid[] = [];
  const bots = getBots();
  userBids.forEach((ub, ui) => {
    for (const [bidder, max] of lastMax) {
      if (max >= ub.max) continue;
      const bot = bots[Number(bidder.slice(1))];
      if (!bot) continue;
      const r = new Rng(hashInts(WORLD_SEED, L.bidSeed, ui, bot.idx, 0xfee));
      const p = bot.personality === 'collector' ? 0.55 : bot.personality === 'impatient' ? 0.45 : bot.personality === 'flipper' ? 0.15 : 0.25;
      if (!r.chance(p)) continue;
      const cap = fair * Math.max(1.05, bot.budget * 1.22);
      const newMax = round2(Math.min(cap, Math.max(max * r.float(1.06, 1.3), ub.max + bidIncrement(ub.max) * r.int(1, 4))));
      if (newMax <= max) continue;
      const snipe = r.chance(0.5);
      const t = snipe ? L.end - r.float(1.5, 12) * 1000 : Math.min(L.end - 2000, ub.t + r.float(8, 120) * 1000);
      if (t <= ub.t) continue;
      out.push({ t, bidder, max: newMax });
      lastMax.set(bidder, newMax);
    }
  });
  return out;
}

/** Replay proxy bidding up to time `upTo`. */
export function replay(L: Listing, events: AuctionBid[], upTo: number): AuctionState {
  let price = L.price;
  let highBidder: string | null = null;
  let highMax = 0;
  const history: BidHistoryRow[] = [];
  const bidders = new Set<string>();
  let myMax = 0;
  for (const e of events) {
    if (e.t > upTo || e.t > L.end) break;
    if (e.bidder === ME) myMax = Math.max(myMax, e.max);
    if (!highBidder) {
      if (e.max < L.price) continue;
      highBidder = e.bidder;
      highMax = e.max;
      price = L.price;
      history.push({ t: e.t, bidder: e.bidder, amount: price });
      bidders.add(e.bidder);
    } else if (e.bidder === highBidder) {
      if (e.max > highMax) highMax = e.max;
      continue;
    } else {
      const minNext = price + bidIncrement(price);
      if (e.max < minNext) continue;
      bidders.add(e.bidder);
      if (e.max > highMax) {
        const newPrice = Math.min(e.max, highMax + bidIncrement(highMax));
        history.push({ t: e.t, bidder: highBidder, amount: highMax });
        price = round2(newPrice);
        highBidder = e.bidder;
        highMax = e.max;
        history.push({ t: e.t + 1, bidder: e.bidder, amount: price });
      } else {
        history.push({ t: e.t, bidder: e.bidder, amount: e.max });
        price = round2(Math.min(highMax, e.max + bidIncrement(e.max)));
        history.push({ t: e.t + 1, bidder: highBidder, amount: price });
      }
    }
    if (L.reserve > 0 && highMax >= L.reserve && price < L.reserve) price = L.reserve;
  }
  const ended = upTo >= L.end;
  const reserveMet = L.reserve <= 0 || (highBidder !== null && highMax >= L.reserve);
  let myStatus: AuctionState['myStatus'] = 'none';
  if (myMax > 0) {
    if (highBidder === ME) myStatus = ended ? (reserveMet ? 'won' : 'lost') : 'winning';
    else myStatus = ended ? 'lost' : 'outbid';
  }
  // collapse consecutive duplicate rows for a tidy bid history
  const tidy: BidHistoryRow[] = [];
  for (const h of history) {
    const prev = tidy[tidy.length - 1];
    if (prev && prev.bidder === h.bidder && Math.abs(prev.amount - h.amount) < 0.001) continue;
    tidy.push(h);
  }
  return {
    price: round2(price),
    highBidder,
    highMax,
    bidCount: tidy.length,
    bidders: bidders.size,
    history: tidy.reverse(),
    reserveMet,
    ended,
    myMax,
    myStatus,
  };
}

const stateCache = new Map<string, { at: number; s: AuctionState }>();

export function auctionState(L: Listing, now: number, userBids: AuctionBid[] = []): AuctionState {
  if (L.kind === 'user') {
    return replay(L, (L as Listing & { bids: AuctionBid[] }).bids ?? [], now);
  }
  const key = L.id;
  const sec = Math.floor(Math.min(now, L.end) / 1000);
  if (!userBids.length) {
    const hit = stateCache.get(key);
    if (hit && hit.at === sec) return hit.s;
  }
  const base = botBidEvents(L);
  let events = base;
  if (userBids.length) {
    events = [...base, ...userBids.map((b) => ({ ...b, bidder: ME })), ...reactionEvents(L, base, userBids)].sort((a, b) => a.t - b.t);
  }
  const s = replay(L, events, now);
  if (!userBids.length) {
    if (stateCache.size > 30000) stateCache.clear();
    stateCache.set(key, { at: sec, s });
  }
  return s;
}

/** Minimum the next bid must be. */
export function minNextBid(s: AuctionState, L: Listing): number {
  if (!s.highBidder) return L.price;
  return round2(s.price + bidIncrement(s.price));
}
