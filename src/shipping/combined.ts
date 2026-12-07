import { getBot } from '../bots/botGen';
import type { Personality } from '../bots/botGen';
import { AUTH_THRESHOLD, getItem } from '../catalog';
import { isSaleEvent } from '../pricing/deals';
import { round2 } from '../pricing/market';
import { rand01, WORLD_SEED } from '../lib/rng';
import { getListing } from '../sim/market';
import type { Listing } from '../sim/types';

/*
 * Combined shipping, the way marketplace sellers set it up: buy two or more items from the same
 * seller in one checkout and they go out in one package. The item with the highest shipping
 * pays its full shipping and every other item ships for the seller's discount (25–60% less).
 *
 * Not everything combines:
 * - items on a seller-run sale (Daily Deals) are priced to the bone already, and combining them
 *   would let two units come in under the deal price buyers compare against;
 * - items that go through the authentication center ship from there on their own;
 * - free-shipping items have nothing to take off (they still don't make the others free).
 * The discount only ever lowers what the player pays for shipping, so refunds (which pay back
 * what was paid) can't return more than went out.
 */

export interface CombinePolicy {
  /** share taken off each additional item's shipping */
  pct: number;
}

/** How likely each kind of seller is to offer combined shipping at all. */
const OFFERS: Record<Personality, number> = {
  honest: 0.85,
  premium: 0.8,
  collector: 0.75,
  flipper: 0.7,
  impatient: 0.55,
  bargain: 0.5,
  lowballer: 0.4,
  sketchy: 0.15,
  scammer: 0,
};
const PCTS = [0.25, 0.4, 0.5, 0.6];

/** The seller's combined shipping rule, or null if they don't combine. The player's own listings never do. */
export function combinePolicy(sellerId: string): CombinePolicy | null {
  const b = getBot(sellerId);
  if (!b) return null;
  if (rand01(WORLD_SEED, b.idx, 0xc0b5) >= OFFERS[b.personality]) return null;
  return { pct: PCTS[Math.floor(rand01(WORLD_SEED, b.idx, 0xc0b6) * PCTS.length)] };
}

/** Why a line can't ship combined (null if it can). */
export function combineBlocker(L: Listing, price: number): string | null {
  if (isSaleEvent(L)) return 'sale items ship on their own';
  if (getItem(L.itemId).authEligible && price >= AUTH_THRESHOLD) return 'ships through the authentication center';
  if (!combinePolicy(L.sellerId)) return 'seller doesn’t combine shipping';
  return null;
}

export interface ShipLine {
  listingId: string;
  price: number;
  shipping: number;
}

export interface CombinedResult<T extends ShipLine> {
  /** the same lines, with each line's shipping after the discount */
  lines: T[];
  /** what combining took off, in total */
  saved: number;
  /** per seller: who shipped together and what it saved */
  groups: { sellerId: string; listingIds: string[]; pct: number; saved: number }[];
}

/** Apply each seller's combined shipping to a set of checkout lines (pure: the input isn't changed). */
export function combineShipping<T extends ShipLine>(lines: T[]): CombinedResult<T> {
  const out = lines.map((l) => ({ ...l }));
  const bySeller = new Map<string, number[]>();
  out.forEach((l, i) => {
    const L = getListing(l.listingId);
    if (!L || l.shipping <= 0 || combineBlocker(L, l.price)) return;
    bySeller.set(L.sellerId, [...(bySeller.get(L.sellerId) ?? []), i]);
  });
  const groups: CombinedResult<T>['groups'] = [];
  let saved = 0;
  for (const [sellerId, idx] of bySeller) {
    if (idx.length < 2) continue;
    const pct = combinePolicy(sellerId)!.pct;
    // the most expensive shipping pays in full (ties: the first in the cart)
    const full = idx.reduce((a, i) => (out[i].shipping > out[a].shipping ? i : a), idx[0]);
    let g = 0;
    for (const i of idx) {
      if (i === full) continue;
      const after = round2(out[i].shipping * (1 - pct));
      g = round2(g + out[i].shipping - after);
      out[i].shipping = after;
    }
    saved = round2(saved + g);
    groups.push({ sellerId, listingIds: idx.map((i) => out[i].listingId), pct, saved: g });
  }
  return { lines: out, saved, groups };
}
