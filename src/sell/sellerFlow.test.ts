import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { getCatalog, getItem } from '../catalog';
import { fairValue, MIN, HOUR, DAY } from '../pricing/market';
import { stepAll } from '../sim/engine';
import { replay } from '../sim/auction';
import { sellFormFromInventory } from '../inventory/inventory';
import { playerWasAway } from '../bots/brain';
import { createListing } from './sell';
import { buyPromotion, activePromo, promoBlocker } from './promote';
import type { InventoryItem } from '../store/types';
import type { UserListing } from '../sim/types';

let seq = 0;
/** A wanted item worth `lo`–`hi`. */
function pickItem(lo: number, hi: number, minDemand = 0.6, skip = 0): number {
  const now = simNow();
  const c = getCatalog();
  let n = 0;
  for (const it of c.items) {
    const f = fairValue(it, 'USED', now);
    if (it.demand >= minDemand && f >= lo && f <= hi && n++ >= skip) return it.id;
  }
  throw new Error('no item');
}

function listIt(itemId: number, opts: { format: 'bin' | 'auction'; priceX: number; durationMin?: number }): UserListing {
  const inv: InventoryItem = {
    id: `t-inv-${++seq}`,
    itemId,
    condition: 'USED',
    missing: [],
    scam: null,
    wrongItemId: null,
    broken: false,
    costBasis: 0,
    acquiredAt: simNow(),
    source: 'closet',
    title: getItem(itemId).name,
  };
  useGame.setState((s) => {
    s.inventory.push(inv);
  });
  const f = sellFormFromInventory(inv);
  const fair = fairValue(getItem(itemId), 'USED', simNow());
  f.format = opts.format;
  f.description = 'Used, works great and fully tested. Light wear from normal use, see the photos. Packed carefully and shipped fast.';
  if (opts.format === 'bin') f.price = String(Math.round(fair * opts.priceX));
  else {
    f.startPrice = String(Math.max(1, Math.round(fair * opts.priceX)));
    f.durationMin = opts.durationMin ?? 180;
  }
  const r = createListing(f);
  expect(r.errors ?? {}).toEqual({});
  return useGame.getState().listings.find((l) => l.id === r.id)!;
}

const get = (id: string) => useGame.getState().listings.find((l) => l.id === id)!;

describe('the player’s own auctions', { timeout: 30_000 }, () => {
  it('get bids over real time, not all at once, and sell to the high bidder', () => {
    const L = listIt(pickItem(60, 250), { format: 'auction', priceX: 0.3, durationMin: 180 });
    for (let i = 0; i < 40 && get(L.id).status === 'active'; i++) {
      warp(5 * MIN);
      stepAll();
    }
    const x = get(L.id);
    expect(x.bids.length).toBeGreaterThanOrEqual(2);
    const ts = x.bids.map((b) => b.t);
    expect(Math.max(...ts) - Math.min(...ts)).toBeGreaterThan(20 * MIN);
    // bids are in time order (the replay depends on it)
    expect(ts.every((t, i) => i === 0 || t >= ts[i - 1])).toBe(true);
    const end = replay(x, x.bids, x.end);
    if (end.highBidder) {
      expect(x.status).toBe('sold');
      const sale = useGame.getState().sales.find((s) => s.listingId === L.id)!;
      expect(sale.price).toBe(end.price);
      expect(sale.buyerId).toBe(end.highBidder);
    }
  });
});

describe('while the player is offline', { timeout: 30_000 }, () => {
  it('nothing sells, but bots view and watch; watchers come back to decide once the player returns', () => {
    const L = listIt(pickItem(40, 200, 0.7, 3), { format: 'bin', priceX: 0.8 });
    const end0 = L.end;
    const from = simNow();
    warp(2 * HOUR);
    const now = simNow();
    const seen = playerWasAway(from, now);
    const x = get(L.id);
    expect(x.status).toBe('active');
    expect(useGame.getState().sales.some((s) => s.listingId === L.id)).toBe(false);
    expect(seen.views).toBeGreaterThan(0);
    expect(x.views).toBeGreaterThanOrEqual(seen.views);
    expect(x.end).toBe(end0 + (now - from));
    expect(x.lastBotCheck).toBe(now);
    expect(x.pendingBuyers?.length ?? 0).toBeGreaterThan(0);
    expect(x.pendingBuyers!.every((p) => p.at > now)).toBe(true);
    // back online: a fairly priced item usually sells soon, and never at a time while away
    for (let i = 0; i < 24 && get(L.id).status === 'active'; i++) {
      warp(5 * MIN);
      stepAll();
    }
    const sale = useGame.getState().sales.find((s) => s.listingId === L.id);
    expect(sale).toBeTruthy();
    expect(sale!.soldAt).toBeGreaterThanOrEqual(now);
  });

  it('watchers don’t buy an overpriced item just because they came back', () => {
    const L = listIt(pickItem(40, 200, 0.7, 9), { format: 'bin', priceX: 3 });
    const from = simNow();
    warp(2 * HOUR);
    playerWasAway(from, simNow());
    for (let i = 0; i < 12; i++) {
      warp(5 * MIN);
      stepAll();
    }
    expect(get(L.id).status).toBe('active');
  });
});

describe('promotion packages', { timeout: 30_000 }, () => {
  it('are paid from the balance, can be upgraded but not downgraded, and run out', () => {
    const L = listIt(pickItem(40, 200, 0.3, 20), { format: 'bin', priceX: 4 });
    const w0 = useGame.getState().wallet;
    expect(buyPromotion(L.id, 'spotlight', '4242').ok).toBe(true);
    expect(useGame.getState().wallet).toBeCloseTo(w0 - 10, 2);
    const led = useGame.getState().ledger[0];
    expect(led.type).toBe('fee_promo');
    expect(led.amount).toBe(-10);
    expect(activePromo(get(L.id))?.id).toBe('spotlight');
    expect(get(L.id).promoted).toBe(true);
    expect(promoBlocker(get(L.id), 'boost')).toBeTruthy();
    expect(buyPromotion(L.id, 'boost', '4242').ok).toBe(false);
    expect(buyPromotion(L.id, 'premium', '4242').ok).toBe(true);
    expect(useGame.getState().wallet).toBeCloseTo(w0 - 30, 2);
    expect(activePromo(get(L.id))?.id).toBe('premium');
    warp(8 * DAY);
    stepAll();
    expect(activePromo(get(L.id))).toBeNull();
    expect(get(L.id).promoted).toBe(false);
  });

  it('can’t be bought without the money', () => {
    const L = listIt(pickItem(40, 200, 0.3, 30), { format: 'bin', priceX: 4 });
    const w0 = useGame.getState().wallet;
    useGame.setState({ wallet: 3 });
    const r = buyPromotion(L.id, 'boost', '4242');
    expect(r.ok).toBe(false);
    expect(useGame.getState().wallet).toBe(3);
    useGame.setState({ wallet: w0 });
  });

  it('bring more buyers to look, the bigger the package', () => {
    const id = pickItem(40, 200, 0.5, 40);
    const plain = listIt(id, { format: 'bin', priceX: 5 });
    const boosted = listIt(id, { format: 'bin', priceX: 5 });
    buyPromotion(boosted.id, 'premium', '4242');
    for (let i = 0; i < 12; i++) {
      warp(5 * MIN);
      stepAll();
    }
    expect(get(boosted.id).views).toBeGreaterThan(get(plain.id).views * 1.5);
  });
});
