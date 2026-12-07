import { getBot } from '../bots/botGen';
import { Rng, hashInts, hashStr, WORLD_SEED, clamp } from '../lib/rng';
import { MIN, HOUR, round2 } from '../pricing/market';
import { useGame, simNow, notify, money, toast, gameSalt } from '../store/game';
import type { SecondChanceOffer } from '../store/types';
import { getListing, isUserListing } from './market';
import { addToCart, botMessage } from './actions';
import { ME } from './auction';
import type { Listing } from './types';

/*
 * Second Chance Offers: when an auction ends and the player didn't win (outbid at the end, or
 * the reserve wasn't met), the seller sometimes offers them the item at their own highest bid,
 * because they have another one or the winner didn't pay. Like the real thing, it's offered at
 * exactly the bidder's max, and only to a bid close to what the auction ended at.
 */

/** How long the player has to take a Second Chance Offer. */
export const SCO_VALID = 24 * HOUR;

const CHANCE: Record<string, number> = { honest: 0.24, flipper: 0.3, premium: 0.14, collector: 0.18, impatient: 0.2, bargain: 0.2, lowballer: 0.16 };

export interface AuctionEnd {
  price: number;
  highBidder: string | null;
  reserveMet: boolean;
  myMax: number;
}

/**
 * The offer the seller of a bot auction the player just lost would send, or null. Pure and
 * deterministic for a given game, so it can be checked without side effects.
 */
export function secondChanceFor(L: Listing, end: AuctionEnd, salt = gameSalt()): Omit<SecondChanceOffer, 'id' | 'status'> | null {
  if (isUserListing(L) || L.format !== 'auction' || L.truth.scam) return null;
  const b = getBot(L.sellerId);
  if (!b || b.personality === 'scammer' || b.personality === 'sketchy') return null;
  const myMax = round2(end.myMax);
  if (!(myMax >= 1)) return null;
  let reason: SecondChanceOffer['reason'];
  let chance = CHANCE[b.personality] ?? 0.15;
  if (end.highBidder === ME && !end.reserveMet) {
    // the player was top bidder but under the reserve: a seller may settle for a bid that came close
    if (myMax < L.reserve * 0.85) return null;
    reason = 'reserve';
    chance = Math.min(0.6, chance * 1.8);
  } else if (end.highBidder && end.highBidder !== ME) {
    // a runner-up bid: only one close to where the bidding ended is worth offering to
    if (myMax < end.price * 0.9 || myMax >= end.price) return null;
    reason = 'outbid';
  } else return null;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(L.id), salt, 0x5c0));
  if (!r.chance(chance)) return null;
  const sentAt = Math.floor(L.end + clamp(r.logNormal(25 * MIN, 0.8), 3 * MIN, 6 * HOUR));
  return { listingId: L.id, sellerId: L.sellerId, price: myMax, sentAt, expiresAt: sentAt + SCO_VALID, reason };
}

/** Called once when the player loses a bot auction: maybe schedule the seller's offer. */
export function scheduleSecondChance(L: Listing, end: AuctionEnd): void {
  const o = secondChanceFor(L, end);
  if (!o) return;
  useGame.setState((s) => {
    if (s.secondChance.some((x) => x.listingId === L.id)) return;
    s.counters.id += 1;
    s.secondChance.unshift({ ...o, id: `sco${s.counters.id}`, status: 'scheduled' });
    if (s.secondChance.length > 100) s.secondChance.length = 100;
  });
}

/** Deliver offers whose time has come, and expire the ones that ran out. */
export function processSecondChance(now: number): void {
  for (const o of useGame.getState().secondChance) {
    if (o.status === 'scheduled' && now >= o.sentAt) {
      const L = getListing(o.listingId);
      const expired = now >= o.expiresAt;
      useGame.setState((s) => {
        const x = s.secondChance.find((y) => y.id === o.id);
        if (x) x.status = expired ? 'expired' : 'open';
      });
      if (expired || !L) continue;
      const b = getBot(o.sellerId);
      const why = o.reason === 'reserve' ? 'The auction didn’t reach my reserve, but your bid was close enough.' : 'I have another one of these, so I can offer it to you at your highest bid.';
      if (b) botMessage(b.id, `Hi! ${why} If you still want it, it’s yours for ${money(o.price)}. The offer is good for 24 hours.`, L.id, `Second Chance Offer: ${L.title}`, { notify: false });
      notify('offer', `🎯 Second Chance Offer: ${money(o.price)}`, `${L.title}: the seller offers it to you at your highest bid. Expires in 24 hours.`, `/itm/${L.id}`);
    } else if (o.status === 'open' && now >= o.expiresAt) {
      useGame.setState((s) => {
        const x = s.secondChance.find((y) => y.id === o.id);
        if (x) x.status = 'expired';
      });
    }
  }
}

export function openSecondChance(listingId: string): SecondChanceOffer | undefined {
  return useGame.getState().secondChance.find((o) => o.listingId === listingId && o.status === 'open');
}

export function acceptSecondChance(id: string): { ok: boolean; error?: string } {
  const now = simNow();
  const o = useGame.getState().secondChance.find((x) => x.id === id);
  if (!o || o.status !== 'open') return { ok: false, error: 'This offer is no longer available.' };
  if (now >= o.expiresAt) {
    useGame.setState((s) => {
      s.secondChance.find((x) => x.id === id)!.status = 'expired';
    });
    return { ok: false, error: 'This offer has expired.' };
  }
  const L = getListing(o.listingId);
  if (!L) return { ok: false, error: 'This item is no longer available.' };
  const r = addToCart(L, { price: o.price, reason: 'offer' });
  if (!r.ok) return r;
  useGame.setState((s) => {
    s.secondChance.find((x) => x.id === id)!.status = 'accepted';
  });
  toast('Second Chance Offer accepted', `${money(o.price)}: it’s waiting in your cart. Pay within 2 days.`, 'success', '/cart');
  return { ok: true };
}

export function declineSecondChance(id: string): void {
  useGame.setState((s) => {
    const x = s.secondChance.find((y) => y.id === id);
    if (x && (x.status === 'open' || x.status === 'scheduled')) x.status = 'declined';
  });
}
