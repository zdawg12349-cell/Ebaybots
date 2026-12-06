import { getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import type { Listing } from '../sim/types';
import { fairValue } from './market';

export interface Deal {
  /** fraction off, 0–1 */
  off: number;
  /** what the discount is measured against */
  was: number;
  /** 'sale': the seller marked it down; 'market': simply priced well under recent sold prices */
  kind: 'sale' | 'market';
}

const TRUSTED = new Set(['honest', 'premium', 'flipper']);

/**
 * Whether a listing qualifies for Daily Deals, and how big the deal is. Deals are curated:
 * fixed-price listings from sellers with a clean record, either on a seller-run sale that
 * also undercuts the market, or simply priced at least 15% under recent sold prices.
 */
export function dealOf(L: Listing, now: number): Deal | null {
  if (L.format !== 'bin' || L.kind !== 'bot' || L.truth.scam || L.price < 10) return null;
  if (!TRUSTED.has(getBot(L.sellerId)?.personality ?? '')) return null;
  const fair = fairValue(getItem(L.itemId), L.condition, now);
  if (L.wasPrice > L.price && L.price < fair * 0.97) return { off: 1 - L.price / L.wasPrice, was: L.wasPrice, kind: 'sale' };
  if (L.price < fair * 0.85) return { off: 1 - L.price / fair, was: fair, kind: 'market' };
  return null;
}
