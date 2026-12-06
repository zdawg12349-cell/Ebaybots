import { create } from 'zustand';
import { persistStore } from '../lib/persist';
import type { SaleEvent } from '../pricing/history';
import { DAY } from '../pricing/market';

/**
 * Live sales observed in the running world (visible bot listings that sold, and the
 * player's own trades). Kept apart from the main game state because it changes every
 * second; persisted with a slower throttle.
 */
export interface LiveState {
  sales: Record<number, SaleEvent[]>;
  version: number;
}

export const useLive = create<LiveState>(() => ({ sales: {}, version: 0 }));

const live = persistStore('live', useLive, (s) => ({ sales: s.sales, version: s.version }), undefined, 4000);
export const hydrateLive = live.hydrate;

const MAX_PER_ITEM = 40;
const MAX_ITEMS = 2500;

export function recordSales(events: { itemId: number; ev: SaleEvent }[]): void {
  if (!events.length) return;
  useLive.setState((s) => {
    const sales = { ...s.sales };
    for (const { itemId, ev } of events) {
      const arr = sales[itemId] ? sales[itemId].slice() : [];
      arr.push(ev);
      if (arr.length > MAX_PER_ITEM) arr.splice(0, arr.length - MAX_PER_ITEM);
      sales[itemId] = arr;
    }
    const keys = Object.keys(sales);
    if (keys.length > MAX_ITEMS) {
      // drop the items whose latest sale is oldest
      keys.sort((a, b) => (sales[+a].at(-1)?.t ?? 0) - (sales[+b].at(-1)?.t ?? 0));
      for (const k of keys.slice(0, keys.length - MAX_ITEMS)) delete sales[+k];
    }
    return { sales, version: s.version + 1 };
  });
}

/** Live sales for an item inside [from, to]. */
export function liveSalesFor(itemId: number, from: number, to: number): SaleEvent[] {
  const arr = useLive.getState().sales[itemId];
  if (!arr) return [];
  return arr.filter((e) => e.t >= from && e.t <= to);
}

export function pruneLive(now: number): void {
  const cutoff = now - 400 * DAY;
  const s = useLive.getState().sales;
  let changed = false;
  const out: Record<number, SaleEvent[]> = {};
  for (const [k, arr] of Object.entries(s)) {
    const f = arr.filter((e) => e.t >= cutoff);
    if (f.length !== arr.length) changed = true;
    if (f.length) out[+k] = f;
  }
  if (changed) useLive.setState({ sales: out });
}
