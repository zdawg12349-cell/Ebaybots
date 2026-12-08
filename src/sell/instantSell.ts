import { getItem } from '../catalog';
import { fairValue, round2 } from '../pricing/market';
import { gradeFactor } from '../pricing/grades';
import { useGame, simNow, addLedger, money } from '../store/game';
import type { InventoryItem } from '../store/types';
import { listableBlocker } from './sell';

/*
 * Instant Sell, like the trade-in and instant-offer programs on real marketplaces: BotBay buys an
 * item from your inventory on the spot, no listing and no waiting. The catch is the price: about
 * 35–50% of what it's worth (more for things that sell fast), less if it doesn't work. That's
 * below what anyone sells for on the site, even on sale, so buying to Instant Sell always loses
 * money: it's for when you need cash now. Fakes and empty boxes aren't accepted.
 */

/** Share of the item's value BotBay pays: 35% for slow sellers up to 50% for fast ones. */
export function instantRate(itemId: number): number {
  return round2(0.35 + 0.15 * Math.min(1, Math.max(0, getItem(itemId).demand)));
}

/** Why BotBay won't buy this (null if it will). */
export function instantBlocker(inv: InventoryItem | undefined): string | null {
  if (!inv) return 'That item is no longer in your inventory.';
  if (inv.scam === 'bricks' || inv.scam === 'empty' || inv.scam === 'printout') return 'There’s nothing to buy.';
  if (inv.scam === 'knockoff' || (inv.grade && !inv.grade.authentic)) return 'Instant Sell doesn’t buy counterfeits.';
  return listableBlocker(inv.id);
}

/** BotBay's offer for the item right now. */
export function instantOffer(inv: InventoryItem, now = simNow()): number {
  if (instantBlocker(inv) && instantBlocker(inv) !== 'This item is already listed.') return 0;
  const item = getItem(inv.wrongItemId ?? inv.itemId);
  let v = fairValue(item, inv.condition, now) * gradeFactor(inv) * instantRate(item.id);
  if (inv.broken) v *= 0.5;
  if (inv.missing.length) v *= 0.85;
  return Math.max(0.5, Math.floor(v * 100) / 100);
}

export function instantSell(invId: string): { ok: boolean; error?: string; amount?: number } {
  const inv = useGame.getState().inventory.find((i) => i.id === invId);
  const blocked = instantBlocker(inv);
  if (blocked) return { ok: false, error: blocked };
  const amount = instantOffer(inv!);
  const now = simNow();
  useGame.setState((s) => {
    const x = s.inventory.find((i) => i.id === invId)!;
    x.soldAt = now;
    x.instantSold = amount;
  });
  addLedger('instant_sale', amount, `Instant Sell: ${inv!.title} (${money(amount)})`, invId);
  return { ok: true, amount };
}

/** Everything in stock BotBay would buy, and the total it would pay. */
export function instantTotal(): { count: number; amount: number } {
  const now = simNow();
  let count = 0;
  let amount = 0;
  for (const i of useGame.getState().inventory) {
    if (instantBlocker(i)) continue;
    count++;
    amount += instantOffer(i, now);
  }
  return { count, amount: round2(amount) };
}
