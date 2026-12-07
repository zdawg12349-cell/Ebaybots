import { getItem } from '../catalog';
import { getBot, type Bot } from '../bots/botGen';
import { distanceKm, type City } from '../bots/locations';
import { useGame, simNow } from '../store/game';
import { auctionState } from './auction';
import { World, finalOutcome } from './world';
import type { Listing, UserListing, AuctionState } from './types';
import type { FeedbackEntry } from '../store/types';
import { ME } from './auction';

/** Shared access to the live marketplace (bot world + the player's own listings). */

let _world: World | null = null;
export function world(): World {
  if (!_world) {
    _world = new World();
    _world.init(simNow());
    for (const id of useGame.getState().taken) _world.removed.add(id);
  }
  return _world;
}

export function worldReady(): boolean {
  return _world !== null;
}

export function getListing(id: string): Listing | null {
  if (id.startsWith('u')) return useGame.getState().listings.find((l) => l.id === id) ?? null;
  return world().get(id);
}

export function isUserListing(L: Listing): L is UserListing {
  return L.kind === 'user';
}

export function isActive(L: Listing, now = simNow()): boolean {
  if (isUserListing(L)) return L.status === 'active' && now < L.end;
  return world().isActive(L, now);
}

/** An auction's Buy It Now price while it's still open (no bids yet), else null. */
export function buyNowPrice(L: Listing, now = simNow()): number | null {
  if (L.format !== 'auction' || !(L.buyNow && L.buyNow > 0) || !isActive(L, now)) return null;
  if (isUserListing(L)) return L.bids.length ? null : L.buyNow;
  return auctionFor(L, now).bidCount > 0 ? null : L.buyNow;
}

export function myBidsFor(listingId: string) {
  return useGame.getState().auctions.find((a) => a.listingId === listingId)?.bids ?? [];
}

export function auctionFor(L: Listing, now = simNow()): AuctionState {
  const auctions = useGame.getState().auctions;
  const mine = auctions.length && !isUserListing(L) ? myBidsFor(L.id) : [];
  return auctionState(L, now, mine);
}

/** Price shown on cards: BIN price, or current bid for auctions. */
export function currentPrice(L: Listing, now = simNow()): number {
  if (L.format === 'bin') return L.price;
  return auctionFor(L, now).price;
}

export interface SellerView {
  id: string;
  handle: string;
  feedbackScore: number;
  positivePct: number;
  level: 'new' | 'below' | 'above' | 'top';
  city: { name: string; region: string; country: string; cc: string; lat: number; lon: number };
  joinDate: number;
  isMe: boolean;
  bot?: Bot;
}

export function sellerOf(L: Listing): SellerView {
  if (L.sellerId === ME) return mySellerView();
  const b = getBot(L.sellerId)!;
  return {
    id: b.id,
    handle: b.handle,
    feedbackScore: b.feedbackScore,
    positivePct: b.positivePct,
    level: b.sellerLevel,
    city: b.city,
    joinDate: b.joinDate,
    isMe: false,
    bot: b,
  };
}

/**
 * Feedback score the way the big marketplaces count it: each transaction gets its own
 * rating, but one member moves your score by at most 1 per week (their ratings that week net
 * out to +1, 0 or −1). Percent positive uses the same counted ratings.
 */
export function feedbackTally(list: FeedbackEntry[]): { score: number; pct: number; positive: number; neutral: number; negative: number } {
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const groups = new Map<string, number>();
  let positive = 0;
  let neutral = 0;
  let negative = 0;
  for (const f of list) {
    if (f.rating === 'positive') positive++;
    else if (f.rating === 'negative') negative++;
    else neutral++;
    const k = `${f.from}|${Math.floor(f.t / WEEK)}`;
    groups.set(k, (groups.get(k) ?? 0) + (f.rating === 'positive' ? 1 : f.rating === 'negative' ? -1 : 0));
  }
  let sp = 0;
  let sn = 0;
  for (const v of groups.values()) {
    if (v > 0) sp++;
    else if (v < 0) sn++;
  }
  return { score: sp - sn, pct: sp + sn ? Math.round((sp / (sp + sn)) * 1000) / 10 : 0, positive, neutral, negative };
}

export function mySellerView(): SellerView {
  const s = useGame.getState();
  const { score, pct } = feedbackTally(s.feedback.filter((f) => f.to === ME));
  return {
    id: ME,
    handle: s.profile.username,
    feedbackScore: score,
    positivePct: pct,
    level: mySellerLevel(),
    city: { name: s.profile.home.label.split(',')[0], region: s.profile.home.label.split(',')[1]?.trim() ?? '', country: 'United States', cc: 'US', lat: s.profile.home.lat, lon: s.profile.home.lon },
    joinDate: s.profile.joined,
    isMe: true,
  };
}

export function mySellerLevel(): 'new' | 'below' | 'above' | 'top' {
  const s = useGame.getState();
  const completed = s.sales.filter((x) => x.status === 'completed' || x.status === 'delivered').length;
  const fb = s.feedback.filter((f) => f.to === ME && f.role === 'seller');
  const neg = fb.filter((f) => f.rating === 'negative').length;
  const defects = s.stats.lateShipments + s.stats.claimsAgainstMe;
  const total = Math.max(1, s.sales.length);
  if (completed < 3) return 'new';
  if (defects / total > 0.25 || neg / Math.max(1, fb.length) > 0.15) return 'below';
  const gross = s.sales.reduce((a, x) => a + (x.status === 'cancelled' || x.status === 'returned' ? 0 : x.price), 0);
  if (completed >= 10 && gross >= 1000 && defects / total <= 0.05 && neg === 0) return 'top';
  return 'above';
}

/** Top Rated Plus: handling at most this many (sim) minutes. */
export const TRP_HANDLING = 2;

/**
 * Top Rated Plus: a listing from a Top Rated seller that offers 30-day returns and ships fast.
 * It gets a badge, a little more buyer trust and, for the player, 10% off the final value fee.
 */
export function isTopRatedPlus(L: Pick<Listing, 'kind' | 'sellerId' | 'returns' | 'handlingMin'>): boolean {
  if (L.returns !== '30d' || L.handlingMin > TRP_HANDLING) return false;
  if (L.kind === 'user') return mySellerLevel() === 'top';
  return getBot(L.sellerId)?.sellerLevel === 'top';
}

export function distanceFromHome(c: Pick<City, 'lat' | 'lon'>): number {
  return distanceKm(useGame.getState().profile.home, c);
}

export function watcherCount(L: Listing, now = simNow()): number {
  if (isUserListing(L)) return L.watchers;
  const prog = Math.min(1, Math.max(0, (now - L.start) / Math.max(1, L.end - L.start)));
  const mine = useGame.getState().watchlist.some((w) => w.listingId === L.id) ? 1 : 0;
  return Math.round(L.watchersBase * (0.25 + 0.75 * Math.sqrt(prog))) + mine;
}

export function viewCount(L: Listing, now = simNow()): number {
  if (isUserListing(L)) return L.views;
  const prog = Math.min(1, Math.max(0, (now - L.start) / Math.max(1, L.end - L.start)));
  return Math.round(L.viewsBase * (0.2 + 0.8 * prog)) + 1;
}

export function listingOutcome(L: Listing, now = simNow()): { sold: boolean; price: number; toMe: boolean } {
  const s = useGame.getState();
  const mine = s.purchases.find((p) => p.listingId === L.id);
  if (mine) return { sold: true, price: mine.price, toMe: true };
  if (isUserListing(L)) {
    const sale = s.sales.find((x) => x.listingId === L.id);
    return sale ? { sold: true, price: sale.price, toMe: false } : { sold: false, price: L.price, toMe: false };
  }
  const o = finalOutcome(L, now);
  return { ...o, toMe: false };
}

export function itemOf(L: Listing) {
  return getItem(L.itemId);
}

/** Estimated delivery window in sim-minutes from seller to the player's home. */
export function shippingEstimateMin(L: Listing): { min: number; max: number } {
  const seller = sellerOf(L);
  const item = getItem(L.itemId);
  const km = distanceKm(seller.city, useGame.getState().profile.home);
  const base = L.handlingMin + 2 + Math.min(8, km / 900) + (item.weight > 15 ? 2 : item.weight > 4 ? 1 : 0);
  const speedF = L.speed === 'expedited' ? 0.65 : 1;
  const min = Math.max(2, Math.round(base * speedF));
  const max = Math.min(15, Math.max(min + 1, Math.round((base + 3) * speedF)));
  return { min: Math.min(min, 14), max };
}
