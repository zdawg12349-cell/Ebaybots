import { getBot } from '../bots/botGen';
import type { Personality } from '../bots/botGen';
import { AUTH_THRESHOLD, getItem } from '../catalog';
import { rand01, WORLD_SEED } from '../lib/rng';
import { isSaleEvent } from './deals';
import type { Listing } from '../sim/types';

/*
 * Volume discounts ("Buy 2, save 5% · Buy 3+, save 10%"), like the multi-buy promotions sellers
 * run on real marketplaces. Some bot sellers have one on their Buy It Now items: buy two or more of
 * them in one checkout and every one of those items is cheaper.
 *
 * Kept honest:
 * - only Buy It Now items at their listed price count and get the discount; items on a seller-run
 *   sale (Daily Deals) are already marked down and don't stack, and won auctions, accepted offers
 *   and Second Chance Offers keep the price that was agreed;
 * - the discount is on the item price only, never on shipping, and is capped at 12%;
 * - items that go through authentication don't take part.
 *
 * The player can run one on their own listings too (Seller Hub › Marketing): a bot who buys one
 * of their items may then add another to the same order, if it's worth it to them at the discount.
 */

export interface VolumePolicy {
  /** off each item when buying 2 */
  two: number;
  /** off each item when buying 3 or more */
  three: number;
}

const OFFERS: Record<Personality, number> = {
  flipper: 0.4,
  impatient: 0.35,
  bargain: 0.3,
  honest: 0.25,
  premium: 0.2,
  lowballer: 0.2,
  collector: 0.15,
  sketchy: 0.1,
  scammer: 0,
};
const TIERS: VolumePolicy[] = [
  { two: 0.05, three: 0.1 },
  { two: 0.04, three: 0.08 },
  { two: 0.08, three: 0.12 },
];

/** Player's order discount choices (Buy 2+, save N%). */
export const ORDER_DISCOUNTS = [0, 5, 10, 15];

/** A bot seller's multi-buy discount, or null if they don't run one. */
export function volumePolicy(sellerId: string): VolumePolicy | null {
  const b = getBot(sellerId);
  if (!b) return null;
  if (rand01(WORLD_SEED, b.idx, 0x701a) >= OFFERS[b.personality]) return null;
  return TIERS[Math.floor(rand01(WORLD_SEED, b.idx, 0x701b) * TIERS.length)];
}

/** Does this listing count toward (and get) its seller's volume discount? */
export function volumeEligible(L: Listing): boolean {
  if (L.kind === 'user' || L.format !== 'bin' || isSaleEvent(L)) return false;
  // items that go through authentication keep their own price (and their trip to the center)
  if (getItem(L.itemId).authEligible && L.price >= AUTH_THRESHOLD) return false;
  return !!volumePolicy(L.sellerId);
}

/** The discount for buying `n` eligible items from one seller. */
export function volumeRate(p: VolumePolicy, n: number): number {
  return n >= 3 ? p.three : n === 2 ? p.two : 0;
}
