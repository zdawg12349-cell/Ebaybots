import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { getItem } from '../catalog';
import { getBots } from '../bots/botGen';
import { Rng } from '../lib/rng';
import { MIN, HOUR, DAY, fairValue } from './market';
import { willingnessToPay } from './engine';
import { dealOf, dealPull, dealStock, isSaleEvent, DEAL_LIMIT, DEAL_ECHO } from './deals';
import { pickListings } from '../search/query';
import { isActive, getListing } from '../sim/market';
import { addToCart, makeOffer, stockOf } from '../sim/actions';
import { placeOrder } from '../checkout/checkout';
import { valuationFor, dealPullFor } from '../bots/brain';
import { stepAll } from '../sim/engine';
import { sellFormFromInventory } from '../inventory/inventory';
import { createListing } from '../sell/sell';
import { FVF_RATE } from '../economy/economy';
import type { Address, InventoryItem } from '../store/types';
import type { Listing, UserListing } from '../sim/types';

const ADDRESS: Address = { first: 'Test', last: 'Buyer', email: 'test@example.com', street: '1 Test Street', city: 'Austin', region: 'TX', zip: '78701', country: 'United States' };

/** A live seller-run sale on Daily Deals with some stock left, priced so the player can list a copy. */
function liveSale(skip = 0, minLeft = 4): Listing {
  const now = simNow();
  const hits = pickListings((L) => isSaleEvent(L) && dealOf(L, now)?.kind === 'sale' && L.price < 900 && dealStock(L, now).left >= minLeft && (L.soldAt ?? L.end) - now > 2 * HOUR, skip + 1);
  expect(hits.length).toBeGreaterThan(skip);
  return hits[skip];
}

function buy(L: Listing) {
  const a = addToCart(L);
  if (!a.ok) return a;
  return placeOrder([{ listingId: L.id, price: L.price, shipping: L.shipping }], ADDRESS, '4242', false);
}

let seq = 0;
/** List the player's own copy of `itemId` at `price` (free shipping, good photos and text). */
function listCopy(L: Listing, price: number): UserListing {
  const inv: InventoryItem = {
    id: `deal-inv-${++seq}`,
    itemId: L.itemId,
    condition: L.condition,
    missing: [],
    scam: null,
    wrongItemId: null,
    broken: false,
    costBasis: L.price + L.shipping,
    acquiredAt: simNow(),
    source: 'purchase',
    title: getItem(L.itemId).name,
  };
  useGame.setState((s) => {
    s.inventory.push(inv);
  });
  const f = sellFormFromInventory(inv);
  f.format = 'bin';
  f.price = String(price);
  f.freeShipping = true;
  f.acceptOffers = true;
  f.description = 'Works perfectly and fully tested. Barely used, no marks, see all the photos. Packed carefully and shipped fast with tracking.';
  const r = createListing(f);
  expect(r.errors ?? {}).toEqual({});
  return useGame.getState().listings.find((l) => l.id === r.id)!;
}

beforeAll(() => {
  useGame.setState((s) => {
    s.wallet = 250_000;
  });
});

describe('Daily Deals: stock and a limit per buyer', { timeout: 30_000 }, () => {
  it('a sale has several units; buying one leaves it up for others, and the limit is 2', () => {
    const L = liveSale(0);
    const s0 = stockOf(L)!;
    expect(s0.qty).toBeGreaterThanOrEqual(2);
    expect(s0.left).toBeGreaterThanOrEqual(4);
    expect(s0.canBuy).toBe(DEAL_LIMIT);

    expect(buy(L).ok).toBe(true);
    expect(isActive(L)).toBe(true);
    expect(stockOf(L)!.mine).toBe(1);
    expect(stockOf(L)!.left).toBe(s0.left - 1);

    expect(buy(L).ok).toBe(true);
    expect(isActive(L)).toBe(true);
    const third = addToCart(L);
    expect(third.ok).toBe(false);
    expect(third.error).toMatch(/Limit 2 per buyer/);
    // the checkout enforces it too, not just the button
    expect(placeOrder([{ listingId: L.id, price: L.price, shipping: L.shipping }], ADDRESS, '4242', false).ok).toBe(false);
    expect(useGame.getState().purchases.filter((p) => p.listingId === L.id)).toHaveLength(2);
  });

  it('no offers on sale items, so a deal can’t be pushed lower still', () => {
    const L = liveSale(1);
    const r = makeOffer({ ...L, acceptsOffers: true }, Math.floor(L.price * 0.8), '');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/on sale/);
  });

  it('other buyers work through the stock until it sells out', () => {
    const L = liveSale(2);
    const end = L.soldAt ?? L.end;
    const mid = dealStock(L, L.start + (end - L.start) / 2);
    const late = dealStock(L, end - 1);
    expect(dealStock(L, L.start).sold).toBe(0);
    expect(late.sold).toBeGreaterThanOrEqual(mid.sold);
    if (L.soldAt !== null) expect(dealStock(L, L.soldAt).left).toBe(0);
  });
});

describe('Daily Deals: buying them to resell doesn’t pay', { timeout: 60_000 }, () => {
  it('for the top deals, no bot pays enough for a copy to cover the deal price and fees', () => {
    const now = simNow();
    const deals = pickListings((L) => !!dealOf(L, now) && L.price < 1500, 40, 7);
    expect(deals.length).toBeGreaterThan(20);
    const bots = getBots().filter((b) => b.personality !== 'scammer');
    let checked = 0;
    for (const D of deals) {
      // with its shipping some "deals" cost no less than the going rate all-in: nothing to flip there
      if (D.price + D.shipping >= fairValue(getItem(D.itemId), D.condition, now)) continue;
      const pull = dealPullFor(D.itemId, D.condition, now);
      expect(pull).not.toBeNull();
      // the player's copy, listed with free shipping and every trust signal a seller can have
      const mine = {
        ...D,
        id: `u-check-${D.id}`,
        kind: 'user',
        sellerId: 'me',
        shipping: 0,
        returns: '30d',
        title: getItem(D.itemId).name,
        description: 'Works perfectly and fully tested. Barely used, no marks, see all the photos. Packed carefully and shipped fast with tracking.',
        photoIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        start: now,
      } as unknown as UserListing;
      const v = valuationFor(mine, now);
      expect(v.cap).toBeDefined();
      const paid = D.price + D.shipping;
      const r = new Rng(D.slot);
      let best = 0;
      for (const b of bots.slice(0, 400)) best = Math.max(best, willingnessToPay(b, v, r, true));
      // what the best-paying bot leaves the player after the final value fee
      expect(best * (1 - FVF_RATE)).toBeLessThan(paid);
      checked++;
    }
    expect(checked).toBeGreaterThan(15);
  });

  it('a copy listed above the deal price doesn’t sell while the deal is live', () => {
    const D = liveSale(3);
    expect(buy(D).ok).toBe(true);
    const paid = D.price + D.shipping;
    // enough over the deal to make a profit after fees
    const L = listCopy(D, Math.ceil(paid * 1.2));
    const v = valuationFor(L, simNow());
    expect(v.cap).toBeDefined();
    expect(v.value).toBeLessThanOrEqual(paid + 0.01);
    for (let i = 0; i < 48; i++) {
      warp(5 * MIN);
      stepAll();
    }
    expect(useGame.getState().sales.some((s) => s.listingId === L.id)).toBe(false);
    // offers come in at or under what the deal costs, so taking one would lose money
    for (const o of useGame.getState().botOffers.filter((x) => x.listingId === L.id)) expect(o.amount * (1 - FVF_RATE)).toBeLessThan(paid);
  });
});

describe('Daily Deals: after a sale ends', () => {
  it('its low price weighs on the item for about a week, then the market is back to normal', () => {
    const now = simNow();
    const D = pickListings((L) => isSaleEvent(L) && !!dealOf(L, L.start) && (L.price + L.shipping) / fairValue(getItem(L.itemId), L.condition, now) < 0.9, 1)[0];
    expect(D).toBeTruthy();
    const end = D.soldAt ?? D.end;
    const atEnd = dealPull(D, end, false)!;
    const day1 = dealPull(D, end + DAY, false)!;
    const day4 = dealPull(D, end + 4 * DAY, false)!;
    expect(atEnd).toBeLessThan(0.9);
    expect(day1).toBeGreaterThan(atEnd);
    expect(day4).toBeGreaterThan(day1);
    expect(day4).toBeLessThan(1);
    expect(dealPull(D, end + DEAL_ECHO + HOUR, false)).toBeNull();
  });

  it('bought units count toward the echo even after the listing rolls over', () => {
    const p = useGame.getState().purchases[0];
    const L = getListing(p.listingId)!;
    expect(isSaleEvent(L)).toBe(true);
    expect(dealPullFor(L.itemId, L.condition, simNow())).not.toBeNull();
  });
});
