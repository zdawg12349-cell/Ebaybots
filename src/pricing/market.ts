import { fbm1D, hashInts, Rng, WORLD_SEED, clamp } from '../lib/rng';
import { getCatalog } from '../catalog';
import type { Condition, ItemType } from '../catalog/types';
import { CONDITION_MULT } from '../catalog/types';

export const DAY = 86400000;
export const HOUR = 3600000;
export const MIN = 60000;
/** Fixed anchor date: an item's baseValue is its market value (before noise) at this moment. */
export const MARKET_ANCHOR = Date.UTC(2026, 11, 1);

function driftRate(item: ItemType): number {
  const spec = getCatalog().leafSpec.get(item.categoryId)!;
  const v = spec.value ?? [0.75, 0.9];
  if (v[1] <= 1.1) return 0.14; // depreciating goods: older dates were worth more
  if (v[0] >= 1) return -0.09; // collectibles appreciate: past values lower
  return 0.03;
}

/** Fair market value of a NEW unit of the item at time t. Smooth, deterministic. */
export function marketValue(item: ItemType, t: number): number {
  const day = t / DAY;
  const seed = hashInts(WORLD_SEED, item.id, 0x77);
  const slow = fbm1D(seed, day / 24, 3);
  const fast = fbm1D(seed + 9, day / 3.5, 2);
  // sectors move together a little (category-level sentiment)
  const sector = fbm1D(hashInts(WORLD_SEED, item.topId.length * 31 + item.topId.charCodeAt(0)), day / 40, 2);
  const years = (MARKET_ANCHOR - t) / (365 * DAY);
  const drift = clamp(1 + driftRate(item) * years, 0.45, 2.2);
  return item.baseValue * Math.exp(0.085 * slow + 0.03 * fast + 0.05 * sector) * drift;
}

/** Category-aware condition multiplier (graded/sealed collectibles barely care about "used"). */
export function conditionMult(item: ItemType, c: Condition): number {
  const fam = item.recipe.family;
  if (fam === 'cardslab' || fam === 'coin') {
    const m: Record<Condition, number> = { NEW_IN_BOX: 1, NEW_OTHER: 0.96, LIKE_NEW: 0.93, USED: 0.82, FAIR: 0.62, PARTS: 0.3 };
    return m[c];
  }
  if (fam === 'setbox' && item.categoryId === 'sealed-tcg') {
    const m: Record<Condition, number> = { NEW_IN_BOX: 1, NEW_OTHER: 0.7, LIKE_NEW: 0.55, USED: 0.4, FAIR: 0.3, PARTS: 0.15 };
    return m[c];
  }
  return CONDITION_MULT[c];
}

export function fairValue(item: ItemType, c: Condition, t: number): number {
  return marketValue(item, t) * conditionMult(item, c);
}

export function bidIncrement(price: number): number {
  if (price < 1) return 0.05;
  if (price < 5) return 0.25;
  if (price < 25) return 0.5;
  if (price < 100) return 1;
  if (price < 250) return 2.5;
  if (price < 500) return 5;
  if (price < 1000) return 10;
  if (price < 2500) return 25;
  if (price < 5000) return 50;
  return 100;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Psychological price endings like real sellers use. */
export function sellerPrice(v: number, r: Rng): number {
  if (v < 10) return round2(Math.max(0.99, Math.floor(v) + r.pick([0.99, 0.95, 0.5, 0])));
  if (v < 100) return Math.floor(v) + r.pick([0.99, 0.99, 0.95, 0, 0.5]);
  if (v < 1000) return Math.round(v / 5) * 5 - r.pick([0.01, 0.01, 0, 0, 5]);
  return Math.round(v / 10) * 10 - r.pick([0.01, 0, 0, 10]);
}

export function newRngFor(...xs: number[]): Rng {
  return new Rng(hashInts(WORLD_SEED, ...xs));
}
