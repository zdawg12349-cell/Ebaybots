import { hashInts, Rng, WORLD_SEED } from '../lib/rng';
import type { Condition, ItemType } from '../catalog/types';
import { DAY, conditionMult, marketValue, round2 } from './market';

export interface SaleEvent {
  t: number;
  price: number;
  cond: Condition;
  /** 'market' = background bot trade, 'listing' = a visible bot listing sold, 'me' = player sale/purchase */
  src: 'market' | 'listing' | 'me';
}

const COND_ORDER: Condition[] = ['NEW_IN_BOX', 'NEW_OTHER', 'LIKE_NEW', 'USED', 'FAIR', 'PARTS'];

function condWeights(item: ItemType): number[] {
  const f = item.recipe.family;
  if (f === 'cardslab' || f === 'coin' || f === 'setbox') return [55, 10, 22, 10, 2, 1];
  if (['garment', 'sneaker', 'bag'].includes(f)) return [28, 18, 22, 24, 6, 2];
  if (item.year < 1990) return [4, 3, 18, 45, 22, 8];
  return [22, 8, 22, 32, 10, 6];
}

/** Background bot-to-bot trades for one item on one absolute day index. Deterministic. */
export function salesOnDay(item: ItemType, dayIdx: number): SaleEvent[] {
  const r = new Rng(hashInts(WORLD_SEED, item.id, dayIdx, 0x5a1e));
  const weekday = (dayIdx + 4) % 7; // 0 = Sunday
  const weekendBoost = weekday === 0 || weekday === 6 ? 1.25 : 1;
  const rate = (0.25 + item.demand * 2.6) * weekendBoost;
  const n = r.poisson(rate);
  const out: SaleEvent[] = [];
  const w = condWeights(item);
  for (let i = 0; i < n; i++) {
    const t = dayIdx * DAY + Math.floor(r.next() * DAY);
    const cond = r.weighted(COND_ORDER, w);
    const price = marketValue(item, t) * conditionMult(item, cond) * Math.exp(r.normal(0, 0.09));
    out.push({ t, price: round2(Math.max(0.99, price)), cond, src: 'market' });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

const cache = new Map<string, SaleEvent[]>();

/** All background sales for [from, to], with to clamped to now (future trades don't exist yet). */
export function marketHistory(item: ItemType, from: number, to: number, now: number): SaleEvent[] {
  const end = Math.min(to, now);
  const d0 = Math.floor(from / DAY);
  const d1 = Math.floor(end / DAY);
  const out: SaleEvent[] = [];
  for (let d = d0; d <= d1; d++) {
    const key = `${item.id}:${d}`;
    let day = cache.get(key);
    if (!day) {
      day = salesOnDay(item, d);
      if (cache.size > 60000) cache.clear();
      cache.set(key, day);
    }
    for (const s of day) if (s.t >= from && s.t <= end) out.push(s);
  }
  return out;
}

export interface CompStats {
  count: number;
  avg: number;
  median: number;
  low: number;
  high: number;
}

export function compStats(sales: SaleEvent[]): CompStats {
  if (!sales.length) return { count: 0, avg: 0, median: 0, low: 0, high: 0 };
  const prices = sales.map((s) => s.price).sort((a, b) => a - b);
  const sum = prices.reduce((a, b) => a + b, 0);
  return {
    count: prices.length,
    avg: round2(sum / prices.length),
    median: prices[Math.floor(prices.length / 2)],
    low: prices[0],
    high: prices[prices.length - 1],
  };
}

export function conditionGroup(c: Condition): 'new' | 'used' | 'parts' {
  if (c === 'NEW_IN_BOX' || c === 'NEW_OTHER') return 'new';
  if (c === 'PARTS') return 'parts';
  return 'used';
}
