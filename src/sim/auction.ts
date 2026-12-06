import { hashInts, WORLD_SEED, clamp } from '../lib/rng';
import { getItem } from '../catalog';
import { getBots, getBot, type Bot } from '../bots/botGen';
import { bidIncrement, fairValue, round2, MIN } from '../pricing/market';
import type { AuctionBid, AuctionState, BidHistoryRow, Listing } from './types';
import { ProxyBook, simulateAuction, ME, type SimEnv } from './auctionSim';

export { ME };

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

/**
 * How many serious buyers look at an auction over its whole run: more for wanted items, a
 * bit more for longer auctions (with diminishing returns) and for promoted ones.
 */
export function looksFor(demand: number, durationMs: number, promo = 1): number {
  const durF = clamp(0.55 + 0.18 * Math.log(Math.max(1, durationMs) / (10 * MIN)), 0.5, 1.6);
  return (0.8 + demand * 7) * durF * promo;
}

/** Bot auction: what buyers see in it and who might bid. */
export function worldEnv(L: Listing): SimEnv {
  const item = getItem(L.itemId);
  const fair = fairValue(item, L.condition, L.start);
  const seller = getBot(L.sellerId);
  let trust = 1;
  if (L.photos === 0) trust *= 0.78;
  else if (L.stockPhoto) trust *= 0.93;
  if (L.returns === '30d') trust *= 1.03;
  if (seller && seller.feedbackScore < 10) trust *= 0.9;
  if (seller && seller.positivePct < 97) trust *= 0.92;
  const value = Math.max(0.5, fair * trust - L.shipping * 0.8);
  const topId = item.topId;
  return {
    start: L.start,
    end: L.end,
    price: L.price,
    reserve: L.reserve,
    seed: hashInts(WORLD_SEED, L.bidSeed, 0xb1d),
    sellerId: L.sellerId,
    value,
    looks: looksFor(item.demand, L.end - L.start, L.promoted ? 1.25 : 1) * clamp(trust, 0.6, 1.05),
    demand: item.demand,
    pool: biddersFor(topId),
    lookup: getBot,
    valuation: (b, r) => {
      let v = value * b.budget * Math.exp(r.normal(0, 0.12));
      if (b.personality === 'collector' && b.interests.includes(topId)) v *= 1.06;
      return v;
    },
  };
}

const baseCache = new Map<string, AuctionBid[]>();
const userCache = new Map<string, AuctionBid[]>();

/** Every bot bid in this auction when the player stays out of it (some in the future). */
export function botBidEvents(L: Listing): AuctionBid[] {
  const hit = baseCache.get(L.id);
  if (hit) return hit;
  const events = simulateAuction(worldEnv(L));
  if (baseCache.size > 20000) baseCache.clear();
  baseCache.set(L.id, events);
  return events;
}

/** All bids with the player's in the mix: bots see them and react in their own time. */
function eventsWithPlayer(L: Listing, userBids: AuctionBid[]): AuctionBid[] {
  const last = userBids[userBids.length - 1];
  const key = `${L.id}|${userBids.length}|${last.t}|${last.max}`;
  const hit = userCache.get(key);
  if (hit) return hit;
  const mine = userBids.map((b) => ({ ...b, bidder: ME })).sort((a, b) => a.t - b.t);
  const events = simulateAuction(worldEnv(L), mine);
  if (userCache.size > 400) userCache.clear();
  userCache.set(key, events);
  return events;
}

/** Replay proxy bidding up to time `upTo`. Events must be in time order. */
export function replay(L: Listing, events: AuctionBid[], upTo: number): AuctionState {
  const book = new ProxyBook(L.price, L.reserve);
  let myMax = 0;
  for (const e of events) {
    if (e.t > upTo || e.t > L.end) break;
    if (e.bidder === ME) myMax = Math.max(myMax, e.max);
    book.bid(e.t, e.bidder, e.max);
  }
  const ended = upTo >= L.end;
  const reserveMet = L.reserve <= 0 || (book.high !== null && book.highMax >= L.reserve);
  let myStatus: AuctionState['myStatus'] = 'none';
  if (myMax > 0) {
    if (book.high === ME) myStatus = ended ? (reserveMet ? 'won' : 'lost') : 'winning';
    else myStatus = ended ? 'lost' : 'outbid';
  }
  // collapse consecutive duplicate rows for a tidy bid history
  const tidy: BidHistoryRow[] = [];
  for (const h of book.rows) {
    const prev = tidy[tidy.length - 1];
    if (prev && prev.bidder === h.bidder && Math.abs(prev.amount - h.amount) < 0.001) continue;
    tidy.push(h);
  }
  return {
    price: round2(book.price),
    highBidder: book.high,
    highMax: book.highMax,
    bidCount: tidy.length,
    bidders: book.bidders.size,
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
  const sec = Math.floor(Math.min(now, L.end) / 1000);
  const key = userBids.length ? `${L.id}|${userBids.length}|${userBids[userBids.length - 1].max}` : L.id;
  const hit = stateCache.get(key);
  if (hit && hit.at === sec) return hit.s;
  const events = userBids.length ? eventsWithPlayer(L, userBids) : botBidEvents(L);
  const s = replay(L, events, now);
  if (stateCache.size > 30000) stateCache.clear();
  stateCache.set(key, { at: sec, s });
  return s;
}

/** Minimum the next bid must be. */
export function minNextBid(s: AuctionState, L: Listing): number {
  if (!s.highBidder) return L.price;
  return round2(s.price + bidIncrement(s.price));
}
