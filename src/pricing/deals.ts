import { getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import type { Listing } from '../sim/types';
import { WORLD_SEED, rand01, clamp } from '../lib/rng';
import { DAY, fairValue } from './market';

export interface Deal {
  /** fraction off, 0–1 */
  off: number;
  /** what the discount is measured against */
  was: number;
  /** 'sale': the seller marked it down; 'market': simply priced well under recent sold prices */
  kind: 'sale' | 'market';
}

const TRUSTED = new Set(['honest', 'premium', 'flipper']);

/** Most units of one sale a single buyer may buy. */
export const DEAL_LIMIT = 2;
/** How long a deal's low price keeps weighing on what buyers pay for that item after the deal ends. */
export const DEAL_ECHO = 7 * DAY;

function trusted(L: Listing): boolean {
  return TRUSTED.has(getBot(L.sellerId)?.personality ?? '');
}

/**
 * Whether a listing qualifies for Daily Deals, and how big the deal is. Deals are curated:
 * fixed-price listings from sellers with a clean record, either on a seller-run sale that
 * also undercuts the market, or simply priced at least 15% under recent sold prices.
 */
export function dealOf(L: Listing, now: number): Deal | null {
  if (L.format !== 'bin' || L.kind !== 'bot' || L.truth.scam || L.price < 10) return null;
  if (!trusted(L)) return null;
  const fair = fairValue(getItem(L.itemId), L.condition, now);
  if (L.wasPrice > L.price && L.price < fair * 0.97) return { off: 1 - L.price / L.wasPrice, was: L.wasPrice, kind: 'sale' };
  if (L.price < fair * 0.85) return { off: 1 - L.price / fair, was: fair, kind: 'market' };
  return null;
}

/** A seller-run sale: a trusted seller selling several of the same item at a marked-down price. */
export function isSaleEvent(L: Listing): boolean {
  return L.kind === 'bot' && L.format === 'bin' && L.wasPrice > L.price && !L.truth.scam && trusted(L);
}

export interface DealStock {
  /** units the seller put on sale */
  qty: number;
  /** units other buyers have bought so far */
  sold: number;
  /** units still available */
  left: number;
  /** units the player bought */
  mine: number;
  /** how many more the player may buy */
  canBuy: number;
}

/**
 * Stock of a seller-run sale. Other buyers work through it over the sale; it sells out when
 * the listing's bot-to-bot sale time comes (or the sale ends with some left). `mine` is how
 * many the player already bought. Deterministic, and drawn from its own hash so the world
 * itself doesn't change.
 */
export function dealStock(L: Listing, now: number, mine = 0): DealStock {
  const u = rand01(WORLD_SEED, L.slot, L.gen, 0xdea3);
  const p = L.price;
  const [lo, hi] = p < 30 ? [20, 80] : p < 100 ? [10, 40] : p < 400 ? [5, 18] : p < 1500 ? [3, 9] : [2, 5];
  const qty = Math.round(lo + (hi - lo) * u);
  const endT = L.soldAt ?? L.end;
  const prog = clamp((now - L.start) / Math.max(1, endT - L.start), 0, 1);
  let sold: number;
  if (L.soldAt !== null) sold = prog >= 1 ? qty : Math.min(qty - 1, Math.floor(qty * Math.pow(prog, 0.8)));
  else sold = Math.floor(qty * (0.3 + 0.5 * rand01(WORLD_SEED, L.slot, L.gen, 0xdea4)) * prog);
  const left = Math.max(0, qty - sold - mine);
  return { qty, sold, left, mine, canBuy: Math.max(0, Math.min(left, DEAL_LIMIT - mine)) };
}

/**
 * How low this listing pulls the going rate for its item, as (price + shipping) / fair value:
 * while it's a live Daily Deal every buyer can get the item for that, and for DEAL_ECHO after a
 * sale ends (the units it sold are out there, and buyers remember the price) it eases back to
 * normal. Null when it doesn't weigh on the price at all.
 */
export function dealPull(L: Listing, now: number, live: boolean, endedAt?: number): number | null {
  const item = getItem(L.itemId);
  const fairNow = fairValue(item, L.condition, now);
  if (fairNow <= 0) return null;
  const ratio = (L.price + L.shipping) / fairNow;
  if (live) return dealOf(L, now) && ratio < 1 ? ratio : null;
  if (!isSaleEvent(L) || !dealOf(L, L.start)) return null;
  const end = endedAt ?? L.soldAt ?? L.end;
  if (now < end) return ratio < 1 ? ratio : null;
  const k = (now - end) / DEAL_ECHO;
  if (k >= 1) return null;
  const r = ratio + (1 - ratio) * k;
  return r < 1 ? r : null;
}
