import { getItem } from '../catalog';
import { fairValue, round2 } from './market';
import type { Listing } from '../sim/types';

/*
 * "Low price!" — like the price labels real marketplaces show: a Buy It Now listing whose total
 * (price + shipping) is well under what that item usually sells for in that condition.
 *
 * It only looks at the price, as the real label does. It doesn't know whether the seller can be
 * trusted, and a price far below the going rate is also what a lot of scams look like, so the
 * label says so and the player still has to read the listing and check the seller.
 * Auctions don't get it: an early bid is low by nature.
 */

/** At or under this share of the usual price, a listing is a low price. */
export const LOW_PRICE_RATIO = 0.85;

export interface LowPrice {
  /** how far under the usual price, in whole percent */
  pct: number;
  /** what it usually sells for, all in */
  usual: number;
}

export function lowPriceOf(L: Listing, now: number): LowPrice | null {
  if (L.format !== 'bin') return null;
  const usual = fairValue(getItem(L.itemId), L.condition, now);
  if (!(usual > 0)) return null;
  const total = L.price + L.shipping;
  if (total > usual * LOW_PRICE_RATIO) return null;
  return { pct: Math.round((1 - total / usual) * 100), usual: round2(usual) };
}
