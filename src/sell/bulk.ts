import { getItem } from '../catalog';
import type { ItemType } from '../catalog/types';
import { suggestPrice } from '../pricing/engine';
import { round2 } from '../pricing/market';
import { postageCost } from '../shipping/shipping';
import { useGame, simNow } from '../store/game';
import type { InventoryItem, SellForm } from '../store/types';
import { sellFormFromInventory } from '../inventory/inventory';
import { gradeFactor, scaleRange } from '../pricing/grades';
import { createListing, listableBlocker, writeDescription } from './sell';

/*
 * Bulk listing, like the seller tools on real marketplaces: pick items from the inventory and
 * list them all at once as Buy It Now listings, each with an honest description written from its
 * true condition, a price that starts at the recommended price from recent sales, and one set of
 * shipping, returns and relist settings for all of them.
 *
 * It's a shortcut, not a loophole: every listing goes through the same checks as the Sell form
 * (selling limits, the item still being the player's, etc.), and items with something odd about
 * them (a wrong item, a fake, a box of bricks) have to be listed one at a time, where the
 * player chooses how to describe them.
 */

export interface BulkRow {
  inv: InventoryItem;
  item: ItemType;
  range: { quick: number; low: number; mid: number; high: number };
  /** why it can't go in a bulk listing (null if it can) */
  blocker: string | null;
}

export interface BulkOptions {
  acceptOffers: boolean;
  freeShipping: boolean;
  returns: '30d' | 'none';
  handlingMin: number;
  autoRelist: number;
  relistDrop: number;
}

export const BULK_DEFAULTS: BulkOptions = { acceptOffers: true, freeShipping: true, returns: '30d', handlingMin: 2, autoRelist: 0, relistDrop: 0 };

/** Inventory items that could be listed now, each with its price range and anything that keeps it out of a bulk listing. */
export function bulkCandidates(now = simNow()): BulkRow[] {
  const st = useGame.getState();
  const out: BulkRow[] = [];
  for (const inv of st.inventory) {
    if (inv.soldAt) continue;
    const blocked = listableBlocker(inv.id);
    // already listed or sold: not something to list again
    if (blocked === 'This item is already listed.' || blocked === 'You’ve already sold this item.') continue;
    const item = getItem(inv.wrongItemId ?? inv.itemId);
    const odd = inv.scam || inv.wrongItemId ? 'List this one on its own, so you can describe it properly.' : null;
    out.push({ inv, item, range: scaleRange(suggestPrice(item, inv.condition, now), gradeFactor(inv)), blocker: blocked ?? odd });
  }
  return out;
}

/** What buyers would pay to ship it if the seller doesn't offer free shipping (the label estimate). */
export function bulkShipping(item: ItemType): number {
  return round2(postageCost(item, 1500));
}

/** The Sell form a bulk listing fills in for one item. */
export function bulkForm(inv: InventoryItem, price: number, opts: BulkOptions, photoIds: string[] = []): SellForm {
  const f = sellFormFromInventory(inv);
  f.format = 'bin';
  f.price = String(round2(price));
  f.acceptOffers = opts.acceptOffers;
  f.freeShipping = opts.freeShipping;
  f.shippingCost = opts.freeShipping ? '' : String(bulkShipping(getItem(f.itemId!)));
  f.returns = opts.returns;
  f.handlingMin = opts.handlingMin;
  f.autoRelist = opts.autoRelist;
  f.relistDrop = opts.autoRelist ? opts.relistDrop : 0;
  f.relistFloor = '';
  f.photoIds = [...photoIds];
  f.description = writeDescription(f, inv);
  return f;
}

export interface BulkResult {
  listed: { invId: string; id: string }[];
  failed: { invId: string; title: string; error: string }[];
}

/** List the chosen items one after another; whatever fails (selling limits, say) is reported, the rest go up. */
export function listInBulk(entries: { invId: string; price: number; photoIds?: string[] }[], opts: BulkOptions): BulkResult {
  const out: BulkResult = { listed: [], failed: [] };
  for (const e of entries) {
    const inv = useGame.getState().inventory.find((i) => i.id === e.invId);
    if (!inv) {
      out.failed.push({ invId: e.invId, title: 'Unknown item', error: 'That item is no longer in your inventory.' });
      continue;
    }
    if (inv.scam || inv.wrongItemId) {
      out.failed.push({ invId: inv.id, title: inv.title, error: 'List this one on its own, so you can describe it properly.' });
      continue;
    }
    const r = createListing(bulkForm(inv, e.price, opts, e.photoIds));
    if (r.ok && r.id) out.listed.push({ invId: inv.id, id: r.id });
    else out.failed.push({ invId: inv.id, title: inv.title, error: Object.values(r.errors ?? {})[0] ?? 'Couldn’t list it.' });
  }
  return out;
}
