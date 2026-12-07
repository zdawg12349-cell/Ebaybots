import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { getItem, AUTH_THRESHOLD } from '../catalog';
import { getBots } from '../bots/botGen';
import { MIN, round2, fairValue } from '../pricing/market';
import { isSaleEvent } from '../pricing/deals';
import { pickListings } from '../search/query';
import { isActive } from './market';
import { addToCart } from './actions';
import { stepAll } from './engine';
import { computeTotals, placeOrder } from '../checkout/checkout';
import { combinePolicy, combineBlocker, combineShipping } from '../shipping/combined';
import { createListing, validateSellForm, autoRelist, stopAutoRelist } from '../sell/sell';
import { bulkCandidates, bulkForm, listInBulk, BULK_DEFAULTS } from '../sell/bulk';
import { sellFormFromInventory } from '../inventory/inventory';
import { sellingLimits } from '../economy/economy';
import type { Address, InventoryItem } from '../store/types';
import type { Listing, UserListing } from './types';

const ADDRESS: Address = { first: 'Test', last: 'Buyer', email: 'test@example.com', street: '1 Test Street', city: 'Austin', region: 'TX', zip: '78701', country: 'United States' };

beforeAll(() => {
  useGame.setState((s) => {
    s.wallet = 250_000;
  });
});

let seq = 0;
/** Put an item in the player's inventory (a genuine one unless told otherwise). */
function addInventory(over: Partial<InventoryItem> = {}): InventoryItem {
  const L = pickListings((x) => x.format === 'bin' && x.price > 30 && x.price < 300, 1, 900 + seq)[0];
  const inv: InventoryItem = {
    id: `f2-inv-${++seq}`,
    itemId: L.itemId,
    condition: L.condition,
    missing: [],
    scam: null,
    wrongItemId: null,
    broken: false,
    costBasis: 20,
    acquiredAt: simNow(),
    source: 'purchase',
    title: getItem(L.itemId).name,
    ...over,
  };
  useGame.setState((s) => {
    s.inventory.push(inv);
  });
  return inv;
}

/** Active bot BIN listings with paid shipping that combine, from one seller (at least `n` of them). */
function combinableFromOneSeller(n = 2, skip = 0): Listing[] {
  const pool = pickListings((L) => L.format === 'bin' && L.shipping > 0 && L.price < 400 && !combineBlocker(L, L.price), 6000);
  const by = new Map<string, Listing[]>();
  for (const L of pool) by.set(L.sellerId, [...(by.get(L.sellerId) ?? []), L]);
  const groups = [...by.values()].filter((g) => g.length >= n && new Set(g.map((x) => x.shipping)).size > 1);
  expect(groups.length).toBeGreaterThan(skip);
  return groups[skip].slice(0, n);
}

/* ───────────────────────── combined shipping ───────────────────────── */

describe('Combined shipping', { timeout: 30_000 }, () => {
  it('most honest sellers combine shipping, scammers never do, and the discount is 25–60%', () => {
    const bots = getBots().slice(0, 3000);
    const share = (p: string) => {
      const g = bots.filter((b) => b.personality === p);
      return g.filter((b) => combinePolicy(b.id)).length / g.length;
    };
    expect(share('honest')).toBeGreaterThan(0.7);
    expect(share('scammer')).toBe(0);
    expect(share('sketchy')).toBeLessThan(0.3);
    for (const b of bots) {
      const p = combinePolicy(b.id);
      if (p) expect([0.25, 0.4, 0.5, 0.6]).toContain(p.pct);
    }
    expect(combinePolicy('me')).toBeNull();
  });

  it('the highest shipping pays in full, the others ship at the seller’s discount', () => {
    const [a, b, c] = combinableFromOneSeller(3);
    const lines = [a, b, c].map((L) => ({ listingId: L.id, price: L.price, shipping: L.shipping }));
    const r = combineShipping(lines);
    const pct = combinePolicy(a.sellerId)!.pct;
    const top = Math.max(a.shipping, b.shipping, c.shipping);
    const before = round2(a.shipping + b.shipping + c.shipping);
    const after = round2(r.lines.reduce((x, l) => x + l.shipping, 0));
    expect(r.groups).toHaveLength(1);
    expect(round2(before - after)).toBeCloseTo(r.saved, 2);
    expect(r.saved).toBeCloseTo(round2((before - top) * pct), 1);
    // no line ever pays more than its own shipping, and the package costs at least the dearest item's shipping
    r.lines.forEach((l, i) => expect(l.shipping).toBeLessThanOrEqual(lines[i].shipping));
    expect(after).toBeGreaterThanOrEqual(top);
    // the input isn't changed
    expect(lines[0].shipping).toBe(a.shipping);
    // a single item is just its own shipping
    expect(combineShipping([lines[0]]).saved).toBe(0);
  });

  it('checkout charges the combined price, ships it as one package, and records what each item really paid', () => {
    const [a, b] = combinableFromOneSeller(2, 1);
    expect(addToCart(a).ok).toBe(true);
    expect(addToCart(b).ok).toBe(true);
    const lines = [a, b].map((L) => ({ listingId: L.id, price: L.price, shipping: L.shipping }));
    const t = computeTotals(lines, false);
    expect(t.combinedSaved).toBeGreaterThan(0);
    expect(t.total).toBeCloseTo(round2(a.price + b.price + a.shipping + b.shipping - t.combinedSaved), 2);
    const w0 = useGame.getState().wallet;
    const r = placeOrder(lines, ADDRESS, '4242', false);
    expect(r.ok).toBe(true);
    expect(round2(w0 - useGame.getState().wallet)).toBeCloseTo(t.total, 2);
    const st = useGame.getState();
    const order = st.orders.find((o) => o.id === r.orderId)!;
    expect(order.combinedSaved).toBeCloseTo(t.combinedSaved, 2);
    const ps = st.purchases.filter((p) => p.orderId === r.orderId);
    expect(ps).toHaveLength(2);
    // what was paid adds up (a refund pays back exactly this, never the undiscounted shipping)
    expect(round2(ps.reduce((x, p) => x + p.price + p.shipping, 0))).toBeCloseTo(t.total, 2);
    expect(ps.every((p) => p.combined?.with === 2)).toBe(true);
    expect(ps[0].tracking).toBe(ps[1].tracking);
    expect(ps[0].timeline.delivered).toBe(ps[1].timeline.delivered);
  });

  it('sale items, authenticated items and different sellers don’t combine', () => {
    const sale = pickListings((L) => isSaleEvent(L) && L.shipping > 0 && !!combinePolicy(L.sellerId), 1)[0];
    expect(sale).toBeTruthy();
    expect(combineBlocker(sale, sale.price)).toMatch(/sale items/);
    const other = pickListings((L) => L.sellerId === sale.sellerId && L.id !== sale.id && L.format === 'bin' && L.shipping > 0 && !combineBlocker(L, L.price), 1)[0];
    if (other) {
      const r = combineShipping([sale, other].map((L) => ({ listingId: L.id, price: L.price, shipping: L.shipping })));
      expect(r.saved).toBe(0);
    }
    const auth = pickListings((L) => getItem(L.itemId).authEligible && L.price >= AUTH_THRESHOLD && !isSaleEvent(L) && !!combinePolicy(L.sellerId), 1)[0];
    if (auth) expect(combineBlocker(auth, auth.price)).toMatch(/authentication/);
    const [x] = combinableFromOneSeller(2, 2);
    const y = pickListings((L) => L.sellerId !== x.sellerId && L.format === 'bin' && L.shipping > 0 && !combineBlocker(L, L.price), 1)[0];
    expect(combineShipping([x, y].map((L) => ({ listingId: L.id, price: L.price, shipping: L.shipping }))).saved).toBe(0);
  });
});

/* ───────────────────────── automatic relist ───────────────────────── */

/** A short auction of the player's, priced far above what anyone pays so it ends unsold. */
function unsellableAuction(over: Record<string, unknown>): UserListing {
  const inv = addInventory();
  const f = sellFormFromInventory(inv);
  const fair = fairValue(getItem(inv.itemId), inv.condition, simNow());
  f.format = 'auction';
  f.startPrice = String(Math.round(fair * 6));
  f.durationMin = 3;
  f.description = 'Works perfectly and fully tested. See all the photos for the condition.';
  Object.assign(f, over);
  const r = createListing(f);
  expect(r.errors ?? {}).toEqual({});
  return useGame.getState().listings.find((l) => l.id === r.id)!;
}

function endAndStep(L: UserListing): void {
  warp(L.end - simNow() + MIN);
  stepAll();
}

describe('Automatic relist', { timeout: 60_000 }, () => {
  it('relists an unsold item with the price drop, up to the chosen number of times, then stops', () => {
    const L0 = unsellableAuction({ autoRelist: 2, relistDrop: 10 });
    expect(L0.relist).toEqual({ left: 2, dropPct: 10, floor: 0.99, done: 0 });
    endAndStep(L0);
    let st = useGame.getState();
    const old = st.listings.find((l) => l.id === L0.id)!;
    expect(old.status).toBe('unsold');
    expect(old.relistedAs).toBeTruthy();
    const L1 = st.listings.find((l) => l.id === old.relistedAs)!;
    expect(L1.status).toBe('active');
    expect(L1.price).toBeCloseTo(round2(L0.price * 0.9), 2);
    expect(L1.relist).toMatchObject({ left: 1, done: 1 });
    expect(L1.bids).toHaveLength(0);
    expect(L1.views).toBe(0);
    expect(L1.title).toBe(L0.title);
    expect(st.inventory.find((i) => i.id === L0.invId)!.listingId).toBe(L1.id);
    expect(st.notifications.some((n) => n.title === 'Relisted automatically' && n.body.includes(L0.title))).toBe(true);

    endAndStep(L1);
    st = useGame.getState();
    const L2 = st.listings.find((l) => l.id === st.listings.find((x) => x.id === L1.id)!.relistedAs)!;
    expect(L2.price).toBeCloseTo(round2(L1.price * 0.9), 2);
    expect(L2.relist!.left).toBe(0);

    endAndStep(L2);
    st = useGame.getState();
    const last = st.listings.find((l) => l.id === L2.id)!;
    expect(last.status).toBe('unsold');
    expect(last.relistedAs).toBeUndefined();
    expect(st.listings.filter((l) => l.invId === L0.invId && l.status === 'active')).toHaveLength(0);
  });

  it('never goes below the lowest price', () => {
    const L0 = unsellableAuction({ autoRelist: 3, relistDrop: 15 });
    const floor = round2(L0.price * 0.9);
    useGame.setState((s) => {
      s.listings.find((l) => l.id === L0.id)!.relist!.floor = floor;
    });
    endAndStep(L0);
    const L1 = useGame.getState().listings.find((l) => l.id === useGame.getState().listings.find((x) => x.id === L0.id)!.relistedAs)!;
    expect(L1.price).toBe(floor);
    endAndStep(L1);
    const L2 = useGame.getState().listings.find((l) => l.id === useGame.getState().listings.find((x) => x.id === L1.id)!.relistedAs)!;
    expect(L2.price).toBe(floor);
    stopAutoRelist(L2.id);
    endAndStep(L2);
    expect(useGame.getState().listings.find((l) => l.id === L2.id)!.relistedAs).toBeUndefined();
  });

  it('respects the selling limits, and says so', () => {
    const L0 = unsellableAuction({ autoRelist: 1 });
    // fill the remaining room with placeholder listings
    const lim = sellingLimits();
    // (the listing itself makes room when it ends, so fill one more than is left)
    const room = lim.items - useGame.getState().listings.filter((l) => l.status === 'active').length + 1;
    const fillers: string[] = [];
    useGame.setState((s) => {
      for (let i = 0; i < room; i++) {
        const id = `filler-${i}`;
        fillers.push(id);
        s.listings.push({ ...JSON.parse(JSON.stringify(L0)), id, invId: null, price: 1, end: L0.end + 3600 * 1000 * 24, relist: undefined });
      }
    });
    endAndStep(L0);
    const st = useGame.getState();
    expect(st.listings.find((l) => l.id === L0.id)!.relistedAs).toBeUndefined();
    expect(st.notifications.some((n) => n.title === 'Couldn’t relist automatically')).toBe(true);
    expect(autoRelist(L0.id, simNow()).reason).toMatch(/selling limits/);
    useGame.setState((s) => {
      s.listings = s.listings.filter((l) => !fillers.includes(l.id));
    });
  });

  it('the form checks the settings', () => {
    const inv = addInventory();
    const f = sellFormFromInventory(inv);
    f.description = 'Works perfectly and fully tested.';
    f.price = '50';
    f.autoRelist = 4;
    expect(validateSellForm(f).autoRelist).toBeTruthy();
    f.autoRelist = 3;
    f.relistDrop = 10;
    f.relistFloor = '60';
    expect(validateSellForm(f).relistFloor).toMatch(/below your price/);
    f.relistFloor = '35';
    expect(validateSellForm(f).relistFloor).toBeUndefined();
  });
});

/* ───────────────────────── bulk listing ───────────────────────── */

describe('Bulk listing', { timeout: 30_000 }, () => {
  beforeAll(() => {
    // start from no active listings, so the selling limits are the same every run
    useGame.setState((s) => {
      for (const l of s.listings) if (l.status === 'active') l.status = 'ended';
    });
  });

  it('lists the chosen inventory items at once with honest descriptions and the shared settings', () => {
    const a = addInventory({ missing: ['charger'] });
    const b = addInventory();
    const cands = bulkCandidates();
    expect(cands.find((r) => r.inv.id === a.id)!.blocker).toBeNull();
    const ra = cands.find((r) => r.inv.id === a.id)!;
    expect(ra.range.mid).toBeGreaterThan(0);
    const res = listInBulk(
      [
        { invId: a.id, price: 123.45 },
        { invId: b.id, price: 88 },
      ],
      { ...BULK_DEFAULTS, freeShipping: false, returns: 'none', autoRelist: 2, relistDrop: 5 },
    );
    expect(res.failed).toEqual([]);
    expect(res.listed).toHaveLength(2);
    const st = useGame.getState();
    const La = st.listings.find((l) => l.id === res.listed[0].id)!;
    expect(La.format).toBe('bin');
    expect(La.price).toBe(123.45);
    expect(La.shipping).toBeGreaterThan(0);
    expect(La.returns).toBe('none');
    expect(La.relist).toMatchObject({ left: 2, dropPct: 5 });
    expect(La.description).toMatch(/does not include charger/);
    expect(st.inventory.find((i) => i.id === a.id)!.listingId).toBe(La.id);
    // listed items aren't offered again
    expect(bulkCandidates().some((r) => r.inv.id === a.id || r.inv.id === b.id)).toBe(false);
  });

  it('items with something odd about them must be listed on their own', () => {
    const fake = addInventory({ scam: 'knockoff' });
    expect(bulkCandidates().find((r) => r.inv.id === fake.id)!.blocker).toMatch(/on its own/);
    const res = listInBulk([{ invId: fake.id, price: 50 }], BULK_DEFAULTS);
    expect(res.listed).toHaveLength(0);
    expect(res.failed[0].error).toMatch(/on its own/);
  });

  it('stops at the selling limits and reports what didn’t go up', () => {
    const lim = sellingLimits();
    const room = lim.items - useGame.getState().listings.filter((l) => l.status === 'active').length;
    const items = Array.from({ length: room + 2 }, () => addInventory());
    const res = listInBulk(
      items.map((i) => ({ invId: i.id, price: 5 })),
      BULK_DEFAULTS,
    );
    expect(res.listed).toHaveLength(room);
    expect(res.failed).toHaveLength(2);
    expect(res.failed[0].error).toMatch(/limit/i);
    expect(useGame.getState().listings.filter((l) => l.status === 'active').length).toBe(lim.items);
    // tidy up: end what this test listed
    useGame.setState((s) => {
      for (const l of s.listings) if (res.listed.some((x) => x.id === l.id)) l.status = 'ended';
    });
    expect(isActive(useGame.getState().listings.find((l) => l.id === res.listed[0].id)!)).toBe(false);
  });

  it('builds the same form the Sell page would, at the chosen price', () => {
    const inv = addInventory();
    const f = bulkForm(inv, 42, BULK_DEFAULTS);
    expect(f.format).toBe('bin');
    expect(f.price).toBe('42');
    expect(f.freeShipping).toBe(true);
    expect(validateSellForm(f)).toEqual({});
  });
});
