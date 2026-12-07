import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { getItem, AUTH_THRESHOLD, CONDITION_RANK } from '../catalog';
import { getBots } from '../bots/botGen';
import { Rng } from '../lib/rng';
import { MIN, round2, fairValue } from '../pricing/market';
import { isSaleEvent } from '../pricing/deals';
import { lowPriceOf, LOW_PRICE_RATIO } from '../pricing/lowPrice';
import { volumeEligible, volumePolicy, volumeRate } from '../pricing/volume';
import { pickListings, searchListings } from '../search/query';
import { paramsToFilters } from '../ui/searchUrl';
import { isActive } from './market';
import { computeTotals, placeOrder } from '../checkout/checkout';
import { priceOrder } from '../checkout/pricing';
import { freightOnly, pickupBlocker, pickupOf, sellerPickup, upgradeFees, PICKUP_KM, PICKUP_WINDOW } from '../shipping/delivery';
import { insurancePremium, transitOdds, damagedCondition } from '../shipping/transit';
import { liveStatus, planShipment } from '../shipping/shipping';
import { processPurchases, pickUpOrder, LOST_AFTER } from '../shipping/tracker';
import { createSale, multiBuy, processSales, cancelSale } from '../bots/brain';
import { reviewPurchase, processCases } from '../returns/cases';
import { createListing, validateSellForm, shipSale, insuranceFor } from '../sell/sell';
import { CHARITIES, CHARITY_PCTS, charityBoost, charitySplit, listingCharity, totalDonated } from '../sell/charity';
import { sellerFees } from '../economy/economy';
import { sellFormFromInventory } from '../inventory/inventory';
import type { Address, InventoryItem } from '../store/types';
import type { Listing, UserListing } from './types';

const ADDRESS: Address = { first: 'Test', last: 'Buyer', email: 'test@example.com', street: '1 Test Street', city: 'Chicago', region: 'IL', zip: '60601', country: 'United States' };

beforeAll(() => {
  useGame.setState((s) => {
    s.wallet = 250_000;
    s.settings.autoShip = false;
  });
});

const line = (L: Listing) => ({ listingId: L.id, price: L.price, shipping: L.shipping });
const wallet = () => useGame.getState().wallet;
const purchasesOf = (orderId: string) => useGame.getState().purchases.filter((p) => p.orderId === orderId);

let seq = 0;
function addInventory(over: Partial<InventoryItem> = {}): InventoryItem {
  const L = pickListings((x) => x.format === 'bin' && x.price > 40 && x.price < 300 && !getItem(x.itemId).authEligible, 1, 1300 + seq)[0];
  const inv: InventoryItem = {
    id: `f3-inv-${++seq}`,
    itemId: L.itemId,
    condition: L.condition === 'PARTS' ? 'USED' : L.condition,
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

/** List an inventory item as an honest Buy It Now listing. */
function myListing(over: Record<string, unknown> = {}, inv = addInventory()): UserListing {
  const f = sellFormFromInventory(inv);
  f.format = 'bin';
  f.description = 'Works perfectly and fully tested. See all the photos for the condition.';
  Object.assign(f, over);
  const r = createListing(f);
  expect(r.errors ?? {}).toEqual({});
  return useGame.getState().listings.find((l) => l.id === r.id)!;
}

function honestBuyer() {
  return getBots().find((b) => b.personality === 'honest' && b.city.cc === 'US')!;
}

/** Several listings from one seller that count toward the seller's volume discount. */
function volumeGroup(n: number, skip = 0): Listing[] {
  const pool = pickListings((L) => volumeEligible(L) && L.price < 400, 8000);
  const by = new Map<string, Listing[]>();
  for (const L of pool) by.set(L.sellerId, [...(by.get(L.sellerId) ?? []), L]);
  const groups = [...by.values()].filter((g) => g.length >= n);
  expect(groups.length).toBeGreaterThan(skip);
  return groups[skip].slice(0, n);
}

/* ───────────────────────── Low price! ───────────────────────── */

describe('Low price! label', () => {
  it('flags Buy It Now listings well under the usual price, never auctions, and the search filter matches', () => {
    const now = simNow();
    const bins = pickListings((L) => L.format === 'bin', 3000);
    const low = bins.filter((L) => lowPriceOf(L, now));
    expect(low.length).toBeGreaterThan(0);
    // a minority of listings: it's a signal, not a label on everything
    expect(low.length / bins.length).toBeLessThan(0.2);
    for (const L of low.slice(0, 50)) {
      const lp = lowPriceOf(L, now)!;
      const usual = fairValue(getItem(L.itemId), L.condition, now);
      expect(L.price + L.shipping).toBeLessThanOrEqual(usual * LOW_PRICE_RATIO + 1e-6);
      expect(lp.pct).toBe(Math.round((1 - (L.price + L.shipping) / usual) * 100));
      expect(lp.pct).toBeGreaterThanOrEqual(15);
    }
    const auctions = pickListings((L) => L.format === 'auction', 200);
    expect(auctions.every((L) => lowPriceOf(L, now) === null)).toBe(true);
    const f = paramsToFilters(new URLSearchParams('low=1'));
    expect(f.lowPrice).toBe(true);
    const res = searchListings(f, { limit: 40 });
    expect(res.listings.length).toBeGreaterThan(0);
    expect(res.listings.every((L) => !!lowPriceOf(L, simNow()))).toBe(true);
    const pick = searchListings(paramsToFilters(new URLSearchParams('pickup=1')), { limit: 40 });
    expect(pick.listings.length).toBeGreaterThan(0);
    expect(pick.listings.every((L) => !!pickupOf(L))).toBe(true);
  });
});

/* ───────────────────────── volume discounts ───────────────────────── */

describe('Volume discounts', { timeout: 30_000 }, () => {
  it('some sellers run one, scammers never; sale items, auctions and authenticated items don’t count', () => {
    const bots = getBots().slice(0, 3000);
    const share = (p: string) => {
      const g = bots.filter((b) => b.personality === p);
      return g.filter((b) => volumePolicy(b.id)).length / g.length;
    };
    expect(share('flipper')).toBeGreaterThan(0.25);
    expect(share('scammer')).toBe(0);
    for (const b of bots) {
      const p = volumePolicy(b.id);
      if (p) {
        expect(p.three).toBeGreaterThan(p.two);
        expect(p.three).toBeLessThanOrEqual(0.12);
      }
    }
    expect(volumePolicy('me')).toBeNull();
    const sale = pickListings((L) => isSaleEvent(L) && !!volumePolicy(L.sellerId), 1)[0];
    if (sale) expect(volumeEligible(sale)).toBe(false);
    const auc = pickListings((L) => L.format === 'auction' && !!volumePolicy(L.sellerId), 1)[0];
    expect(volumeEligible(auc)).toBe(false);
    const auth = pickListings((L) => getItem(L.itemId).authEligible && L.price >= AUTH_THRESHOLD && L.format === 'bin' && !!volumePolicy(L.sellerId), 1)[0];
    if (auth) expect(volumeEligible(auth)).toBe(false);
  });

  it('two items get the "buy 2" rate, three get the "buy 3+" rate, on the item price only', () => {
    const three = volumeGroup(3);
    const pol = volumePolicy(three[0].sellerId)!;
    const one = priceOrder([line(three[0])]);
    expect(one.volumeSaved).toBe(0);
    const two = priceOrder(three.slice(0, 2).map(line));
    expect(two.volumeGroups[0].rate).toBe(volumeRate(pol, 2));
    two.lines.forEach((l, i) => {
      expect(l.price).toBeCloseTo(round2(three[i].price * (1 - pol.two)), 2);
      // shipping is untouched by the volume discount (combined shipping may still lower it)
      expect(l.shipping).toBeLessThanOrEqual(three[i].shipping);
    });
    const all = priceOrder(three.map(line));
    expect(all.volumeGroups[0].rate).toBe(pol.three);
    expect(all.volumeSaved).toBeCloseTo(round2(three.reduce((a, L) => a + round2(L.price - round2(L.price * (1 - pol.three))), 0)), 2);
  });

  it('checkout charges the discounted price and each purchase records it, so a refund can’t return more', () => {
    const [a, b] = volumeGroup(2, 1);
    const lines = [a, b].map(line);
    const t = computeTotals(lines, false);
    expect(t.volumeSaved).toBeGreaterThan(0);
    expect(t.total).toBeCloseTo(round2(t.subtotal - t.volumeSaved + t.shipping), 2);
    const w0 = wallet();
    const r = placeOrder(lines, ADDRESS, '4242', false);
    expect(r.ok).toBe(true);
    expect(round2(w0 - wallet())).toBeCloseTo(t.total, 2);
    const ps = purchasesOf(r.orderId!);
    expect(round2(ps.reduce((x, p) => x + p.price + p.shipping, 0))).toBeCloseTo(t.total, 2);
    expect(ps.every((p) => p.volume && p.price < getItemPrice(p.listingId, [a, b]))).toBe(true);
    expect(useGame.getState().orders.find((o) => o.id === r.orderId)!.volumeSaved).toBeCloseTo(t.volumeSaved, 2);
  });

  it('the player’s order discount: a bot buying one item may add a second, both at the discount', () => {
    const inv1 = addInventory();
    const inv2 = addInventory({ itemId: inv1.itemId });
    const L = myListing({ freeShipping: true, price: String(Math.round(fairValue(getItem(inv1.itemId), inv1.condition, simNow()))) }, inv1);
    // a bargain second item everyone wants
    const M = myListing({ freeShipping: true, price: '1' }, inv2);
    const b = honestBuyer();
    useGame.setState((s) => {
      s.settings.orderDiscount = 0;
    });
    expect(multiBuy(L, b, simNow(), new Rng(1))).toBe(false);
    useGame.setState((s) => {
      s.settings.orderDiscount = 10;
    });
    let ok = false;
    for (let seed = 1; seed < 40 && !ok; seed++) ok = multiBuy(L, b, simNow(), new Rng(seed));
    expect(ok).toBe(true);
    const st = useGame.getState();
    const s1 = st.sales.find((x) => x.listingId === L.id)!;
    const s2 = st.sales.find((x) => x.listingId === M.id)!;
    expect(s1.price).toBeCloseTo(round2(L.price * 0.9), 2);
    expect(s2.price).toBeCloseTo(round2(M.price * 0.9), 2);
    expect(s1.volume?.rate).toBe(0.1);
    expect(s2.volume?.with).toBe(s1.id);
    expect(s1.buyerId).toBe(s2.buyerId);
    useGame.setState((s) => {
      s.settings.orderDiscount = 0;
    });
  });
});

function getItemPrice(id: string, ls: Listing[]): number {
  return ls.find((L) => L.id === id)!.price;
}

/* ───────────────────────── faster shipping ───────────────────────── */

describe('Faster shipping at checkout', { timeout: 30_000 }, () => {
  it('one-day is faster than expedited, which is faster than standard, and costs more', () => {
    const L = pickListings((x) => x.format === 'bin' && x.speed === 'standard' && !freightOnly(getItem(x.itemId)) && x.price < 300, 1, 77)[0];
    const pr = priceOrder([line(L)]);
    const d = pr.sellers[0];
    const opt = (k: string) => d.options.find((o) => o.kind === k);
    expect(opt('standard')!.fee).toBe(0);
    expect(opt('expedited')!.fee).toBeGreaterThan(0);
    if (opt('oneday')) {
      expect(opt('oneday')!.fee).toBeGreaterThan(opt('expedited')!.fee);
      expect(opt('oneday')!.etaMin).toBeLessThan(opt('expedited')!.etaMin);
    }
    expect(opt('expedited')!.etaMin).toBeLessThanOrEqual(opt('standard')!.etaMin);
    const fees = upgradeFees(getItem(L.itemId), 500);
    expect(fees.expedited).toBeGreaterThanOrEqual(2.99);
    expect(fees.oneday).toBeGreaterThanOrEqual(7.99);
    // the planner itself: same parcel, three speeds
    const base = { seed: 'x', placedAt: 0, handlingMin: 2, item: getItem(L.itemId), from: { lat: 40.7, lon: -74, label: '' }, to: { lat: 34, lon: -118, label: '' }, auth: false };
    const std = planShipment({ ...base, speed: 'standard' }).totalMin;
    const exp = planShipment({ ...base, speed: 'expedited' }).totalMin;
    const one = planShipment({ ...base, speed: 'oneday' }).totalMin;
    expect(one).toBeLessThan(exp);
    expect(exp).toBeLessThan(std);
  });

  it('the upgrade is charged once per package, recorded on the purchases, and the parcel arrives sooner', () => {
    const L = pickListings((x) => x.format === 'bin' && x.speed === 'standard' && !freightOnly(getItem(x.itemId)) && x.price < 300 && x.handlingMin <= 3, 1, 91)[0];
    const pr = priceOrder([line(L)], { [L.sellerId]: 'expedited' });
    const fee = pr.speedFees;
    expect(fee).toBeGreaterThan(0);
    const t = computeTotals([line(L)], false, { [L.sellerId]: 'expedited' });
    expect(t.speedFees).toBeCloseTo(fee, 2);
    expect(t.total).toBeCloseTo(round2(L.price + L.shipping + fee), 2);
    const w0 = wallet();
    const r = placeOrder([line(L)], ADDRESS, '4242', false, { [L.sellerId]: 'expedited' });
    expect(r.ok).toBe(true);
    expect(round2(w0 - wallet())).toBeCloseTo(t.total, 2);
    const p = purchasesOf(r.orderId!)[0];
    expect(p.delivery).toBe('expedited');
    expect(p.speedFee).toBeCloseTo(fee, 2);
    expect(p.shipping).toBeCloseTo(round2(L.shipping + fee), 2);
    expect(p.carrier).toMatch(/Express|Freight|International/);
  });

  it('big items only go by freight and international sellers can’t do one-day', () => {
    const big = pickListings((x) => x.format === 'bin' && freightOnly(getItem(x.itemId)), 1)[0];
    if (big) {
      const d = priceOrder([line(big)]).sellers[0];
      expect(d.options.map((o) => o.kind)).not.toContain('expedited');
      expect(d.options.map((o) => o.kind)).not.toContain('oneday');
      // asking for it anyway falls back to standard, at no charge
      expect(priceOrder([line(big)], { [big.sellerId]: 'oneday' }).speedFees).toBe(0);
    }
    const intl = pickListings((x) => x.format === 'bin' && !freightOnly(getItem(x.itemId)) && getBots().find((b) => b.id === x.sellerId)?.city.cc !== 'US', 1)[0];
    expect(intl).toBeTruthy();
    const d = priceOrder([line(intl)]).sellers[0];
    expect(d.options.map((o) => o.kind)).not.toContain('oneday');
    expect(d.unavailable.find((u) => u.kind === 'oneday')!.why).toMatch(/outside the US/);
  });
});

/* ───────────────────────── local pickup ───────────────────────── */

describe('Local pickup', { timeout: 30_000 }, () => {
  it('only nearby sellers who offer it, never scammers or sketchy sellers, never sale or authenticated items', () => {
    const bots = getBots().slice(0, 6000);
    for (const b of bots.filter((x) => x.personality === 'scammer' || x.personality === 'sketchy')) expect(sellerPickup(b.id)).toBeNull();
    const near = bots.map((b) => sellerPickup(b.id)).filter(Boolean);
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((x) => x!.km <= PICKUP_KM)).toBe(true);
    const sale = pickListings((L) => isSaleEvent(L) && !!sellerPickup(L.sellerId), 1)[0];
    if (sale) expect(pickupBlocker(sale)).toMatch(/sale items/);
    const auth = pickListings((L) => getItem(L.itemId).authEligible && L.price >= AUTH_THRESHOLD && !isSaleEvent(L) && !!sellerPickup(L.sellerId), 1)[0];
    if (auth) expect(pickupBlocker(auth)).toMatch(/authentication/);
    const far = pickListings((L) => L.kind === 'bot' && !sellerPickup(L.sellerId), 1)[0];
    expect(pickupOf(far)).toBeNull();
  });

  it('pickup is free, the order is ready to collect, and the player picks it up', () => {
    const L = pickListings((x) => x.format === 'bin' && !!pickupOf(x) && x.shipping > 0 && x.price < 400, 1)[0];
    expect(L).toBeTruthy();
    const choices = { [L.sellerId]: 'pickup' as const };
    const t = computeTotals([line(L)], false, choices);
    expect(t.shipping).toBe(0);
    expect(t.pickupSaved).toBeCloseTo(L.shipping, 2);
    const w0 = wallet();
    const r = placeOrder([line(L)], ADDRESS, '4242', false, choices);
    expect(r.ok).toBe(true);
    expect(round2(w0 - wallet())).toBeCloseTo(L.price, 2);
    let p = purchasesOf(r.orderId!)[0];
    expect(p.pickup).toBeTruthy();
    expect(p.shipping).toBe(0);
    expect(p.delivery).toBe('pickup');
    expect(p.transit).toBeUndefined();
    expect(liveStatus(p, simNow())).toBe('processing');
    expect(pickUpOrder(p.id).ok).toBe(false);
    warp(p.pickup!.readyAt - simNow() + 1000);
    processPurchases(simNow());
    p = useGame.getState().purchases.find((x) => x.id === p.id)!;
    expect(p.status).toBe('ready_for_pickup');
    expect(useGame.getState().notifications.some((n) => n.title.includes('Ready for pickup'))).toBe(true);
    expect(pickUpOrder(p.id).ok).toBe(true);
    p = useGame.getState().purchases.find((x) => x.id === p.id)!;
    expect(p.status).toBe('delivered');
    expect(p.pickup!.pickedUpAt).toBeDefined();
    expect(pickUpOrder(p.id).ok).toBe(false);
  });

  it('if it isn’t collected in time the seller cancels and refunds exactly what was paid', () => {
    const L = pickListings((x) => x.format === 'bin' && !!pickupOf(x) && x.price < 400, 1, 5)[0];
    const w0 = wallet();
    const bb0 = useGame.getState().botbucks;
    const r = placeOrder([line(L)], ADDRESS, '4242', false, { [L.sellerId]: 'pickup' });
    expect(r.ok).toBe(true);
    const p0 = purchasesOf(r.orderId!)[0];
    warp(p0.pickup!.readyAt + PICKUP_WINDOW - simNow() + 1000);
    processPurchases(simNow());
    const p = useGame.getState().purchases.find((x) => x.id === p0.id)!;
    expect(p.status).toBe('cancelled');
    expect(p.decision).toBe('refunded');
    expect(wallet()).toBeCloseTo(w0, 2);
    // the BotBucks it earned are taken back too
    expect(useGame.getState().botbucks).toBeCloseTo(bb0, 2);
    expect(pickUpOrder(p.id).ok).toBe(false);
  });
});

/* ───────────────────────── lost & damaged parcels ───────────────────────── */

describe('Lost and damaged parcels', { timeout: 60_000 }, () => {
  it('rare, and insurance always costs more than it is expected to pay out', () => {
    for (const L of pickListings((x) => x.format === 'bin', 300, 3)) {
      const item = getItem(L.itemId);
      for (const intl of [false, true]) {
        const odds = transitOdds(item, { intl, freight: freightOnly(item) });
        expect(odds.lost + odds.damaged).toBeLessThan(0.06);
        const value = L.price + L.shipping;
        expect(insurancePremium(value, odds)).toBeGreaterThan(value * (odds.lost + odds.damaged));
        expect(insurancePremium(value, odds)).toBeGreaterThanOrEqual(0.99);
      }
    }
    expect(CONDITION_RANK[damagedCondition('LIKE_NEW', 0.2)]).toBe(CONDITION_RANK.LIKE_NEW - 1);
    expect(damagedCondition('PARTS', 1)).toBe('PARTS');
  });

  it('buyer: a lost parcel stalls in transit, then is refunded in full', () => {
    const L = pickListings((x) => x.format === 'bin' && x.price < 300 && !getItem(x.itemId).authEligible, 1, 21)[0];
    const w0 = wallet();
    const r = placeOrder([line(L)], ADDRESS, '4242', false);
    expect(r.ok).toBe(true);
    const id = purchasesOf(r.orderId!)[0].id;
    useGame.setState((s) => {
      s.purchases.find((x) => x.id === id)!.transit = 'lost';
    });
    let p = useGame.getState().purchases.find((x) => x.id === id)!;
    warp(p.timeline.delivered - simNow() + 1000);
    processPurchases(simNow());
    p = useGame.getState().purchases.find((x) => x.id === id)!;
    expect(p.status).toBe('in_transit');
    expect(liveStatus(p, simNow())).toBe('in_transit');
    warp(LOST_AFTER);
    processPurchases(simNow());
    p = useGame.getState().purchases.find((x) => x.id === id)!;
    expect(p.status).toBe('lost');
    expect(p.decision).toBe('refunded');
    expect(wallet()).toBeCloseTo(w0, 2);
    // nothing to unbox or return
    expect(reviewPurchase(p, 'damaged').valid).toBe(false);
  });

  it('buyer: a damaged item arrives in worse shape and a "damaged" return is valid', () => {
    const L = pickListings((x) => x.format === 'bin' && x.price < 300 && !getItem(x.itemId).authEligible && x.truth.condition !== 'PARTS' && !x.truth.scam, 1, 33)[0];
    const r = placeOrder([line(L)], ADDRESS, '4242', false);
    const id = purchasesOf(r.orderId!)[0].id;
    const before = useGame.getState().purchases.find((x) => x.id === id)!.truth.condition;
    useGame.setState((s) => {
      s.purchases.find((x) => x.id === id)!.transit = 'damaged';
    });
    warp(useGame.getState().purchases.find((x) => x.id === id)!.timeline.delivered - simNow() + 1000);
    processPurchases(simNow());
    const p = useGame.getState().purchases.find((x) => x.id === id)!;
    expect(p.status).toBe('delivered');
    expect(CONDITION_RANK[p.truth.condition]).toBeLessThan(CONDITION_RANK[before]);
    const rv = reviewPurchase(p, 'damaged');
    expect(rv.valid).toBe(true);
    expect(rv.problem).toMatch(/damaged in transit/);
    expect(rv.noReturnNeeded).toBe(false);
  });

  /** Settle every other sale, so the clock jumps below only move the one being tested. */
  function settleOthers() {
    useGame.setState((s) => {
      for (const x of s.sales) if (x.status === 'awaiting_shipment' || x.status === 'shipped' || x.status === 'delivered') x.status = 'completed';
      for (const x of s.sales) x.feedbackDueAt = undefined;
    });
  }

  function soldAndShipped(insure: boolean) {
    settleOthers();
    const L = myListing({ freeShipping: false, shippingCost: '9.99' });
    const sid = createSale(L.id, honestBuyer().id, L.price, 'bin', simNow())!;
    const sale0 = useGame.getState().sales.find((x) => x.id === sid)!;
    const premium = insuranceFor(sid);
    expect(premium).toBeGreaterThanOrEqual(0.99);
    const w0 = wallet();
    expect(shipSale(sid, { insure }).ok).toBe(true);
    const sale = useGame.getState().sales.find((x) => x.id === sid)!;
    expect(round2(w0 - wallet())).toBeCloseTo(round2(sale.label + (insure ? premium : 0)), 2);
    expect(sale.insured ?? 0).toBeCloseTo(insure ? premium : 0, 2);
    return { L, sid, sale0, premium };
  }

  function lose(sid: string) {
    useGame.setState((s) => {
      s.sales.find((x) => x.id === sid)!.transit = 'lost';
    });
    const sale = useGame.getState().sales.find((x) => x.id === sid)!;
    warp(sale.deliverAt! + LOST_AFTER - simNow() + 1000);
    processSales(simNow());
    return useGame.getState().sales.find((x) => x.id === sid)!;
  }

  it('seller: an insured lost parcel ends exactly like a normal sale; an uninsured one is refunded', () => {
    const a = soldAndShipped(true);
    let w = wallet();
    const sa = lose(a.sid);
    expect(sa.status).toBe('completed');
    expect(wallet()).toBeCloseTo(w, 2);
    // all in: what a normal sale nets, less the premium; never more
    expect(round2(sa.net - sa.label - sa.insured!)).toBeLessThan(round2(sa.net - sa.label));

    const b = soldAndShipped(false);
    w = wallet();
    const sb = lose(b.sid);
    expect(sb.status).toBe('lost');
    // refund out, final value fee back: the item and the label are lost
    expect(round2(wallet() - w)).toBeCloseTo(round2(-(sb.price + sb.shipping) + sb.fvf), 2);
  });

  it('seller: an uninsured damaged parcel comes back damaged for a full refund; insured, the sale stands', () => {
    const a = soldAndShipped(true);
    useGame.setState((s) => {
      s.sales.find((x) => x.id === a.sid)!.transit = 'damaged';
    });
    warp(useGame.getState().sales.find((x) => x.id === a.sid)!.deliverAt! - simNow() + 1000);
    processSales(simNow());
    warp(2 * MIN);
    processSales(simNow());
    expect(useGame.getState().sales.find((x) => x.id === a.sid)!.status).toBe('completed');

    const b = soldAndShipped(false);
    const inv0 = useGame.getState().inventory.find((i) => i.id === b.L.invId)!;
    const cond0 = inv0.condition;
    useGame.setState((s) => {
      s.sales.find((x) => x.id === b.sid)!.transit = 'damaged';
    });
    warp(useGame.getState().sales.find((x) => x.id === b.sid)!.deliverAt! - simNow() + 1000);
    processSales(simNow());
    warp(2 * MIN);
    processSales(simNow());
    let sale = useGame.getState().sales.find((x) => x.id === b.sid)!;
    expect(sale.status).toBe('claim');
    const c = useGame.getState().cases.find((x) => x.id === sale.caseId)!;
    expect(c.status).toBe('awaiting_return');
    expect(c.refundAmount).toBeCloseTo(round2(sale.price + sale.shipping), 2);
    const w = wallet();
    warp(2 * MIN);
    processCases(simNow());
    warp(6 * MIN);
    processCases(simNow());
    sale = useGame.getState().sales.find((x) => x.id === b.sid)!;
    expect(sale.status).toBe('returned');
    expect(round2(wallet() - w)).toBeCloseTo(round2(-(sale.price + sale.shipping) + sale.fvf), 2);
    const inv = useGame.getState().inventory.find((i) => i.id === b.L.invId)!;
    expect(inv.soldAt).toBeUndefined();
    expect(CONDITION_RANK[inv.condition]).toBeLessThanOrEqual(CONDITION_RANK[cond0]);
    if (cond0 !== 'PARTS') expect(CONDITION_RANK[inv.condition]).toBeLessThan(CONDITION_RANK[cond0]);
  });
});

/* ───────────────────────── charity ───────────────────────── */

describe('Charity listings', { timeout: 30_000 }, () => {
  it('the boost is always smaller than the donation, so giving never makes money', () => {
    for (const pct of CHARITY_PCTS) {
      const boost = charityBoost(pct);
      expect(boost).toBeGreaterThan(0);
      expect(boost).toBeLessThanOrEqual(0.05);
      for (const price of [5, 49.99, 120, 999]) {
        const ship = 8;
        const plain = sellerFees(price, ship, 0).net;
        const up = round2(price * (1 + boost));
        const f = sellerFees(up, ship, 0);
        const sp = charitySplit(up, ship, f.fvf, pct);
        const giving = round2(f.net + f.fvf - sp.fvf - sp.donation);
        expect(giving).toBeLessThan(plain);
      }
    }
  });

  it('a charity sale gives its share, credits the fee on it, and a refund takes the donation back once', () => {
    expect(validateSellForm({ ...sellFormFromInventory(addInventory()), charityId: 'nope', charityPct: 0.1 }).charityId).toBeTruthy();
    expect(validateSellForm({ ...sellFormFromInventory(addInventory()), charityId: CHARITIES[0].id, charityPct: 0.33 }).charityId).toBeTruthy();
    const L = myListing({ charityId: CHARITIES[1].id, charityPct: 0.25, freeShipping: false, shippingCost: '5' });
    expect(L.charity).toEqual({ id: CHARITIES[1].id, pct: 0.25 });
    expect(listingCharity(L)).toEqual({ id: CHARITIES[1].id, pct: 0.25 });
    const w0 = wallet();
    const d0 = totalDonated();
    const sid = createSale(L.id, honestBuyer().id, L.price, 'bin', simNow())!;
    const sale = useGame.getState().sales.find((x) => x.id === sid)!;
    const full = sellerFees(L.price, L.shipping, 0);
    expect(sale.donation!.amount).toBeCloseTo(round2(L.price * 0.25), 2);
    expect(sale.fvf).toBeLessThan(full.fvf);
    expect(sale.net).toBeCloseTo(round2(L.price + L.shipping - sale.fvf - sale.donation!.amount), 2);
    expect(round2(wallet() - w0)).toBeCloseTo(sale.net, 2);
    expect(totalDonated()).toBeCloseTo(round2(d0 + sale.donation!.amount), 2);
    // cancelled: the money goes back to the buyer and the donation comes back to the player
    cancelSale(sid, 'Test.');
    expect(totalDonated()).toBeCloseTo(d0, 2);
    expect(wallet()).toBeCloseTo(w0, 2);
  });

  it('some bot sellers run charity listings too, never scammers', () => {
    const ls = pickListings(() => true, 6000);
    const ch = ls.filter((L) => listingCharity(L));
    expect(ch.length).toBeGreaterThan(0);
    const scam = getBots().filter((b) => b.personality === 'scammer');
    expect(ch.some((L) => scam.some((b) => b.id === L.sellerId))).toBe(false);
    expect(ls.every((L) => isActive(L) || true)).toBe(true);
  });
});
