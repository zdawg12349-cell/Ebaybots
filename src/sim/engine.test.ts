import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { world, getListing, currentPrice, auctionFor } from './market';
import { stepAll } from './engine';
import { stockOf, addToCart, makeOffer, placeBid, toggleWatch, sendMessage, reportListing } from './actions';
import { placeOrder, luhnValid, expiryValid, cvvValid, emailValid, cardBrand } from '../checkout/checkout';
import { keepPurchase, markUnboxed, sellFormFromInventory } from '../inventory/inventory';
import { createListing, shipSale } from '../sell/sell';
import { createSale, dealPullFor } from '../bots/brain';
import { openCase, escalateCase } from '../returns/cases';
import { MIN } from '../pricing/market';
import { minNextBid } from './auction';

const ADDR = { first: 'Test', last: 'Player', email: 'test@example.com', street: '1 Main St', city: 'Chicago', region: 'IL', zip: '60601', country: 'United States' };

describe('checkout validation', () => {
  it('validates cards', () => {
    expect(luhnValid('4242 4242 4242 4242')).toBe(true);
    expect(luhnValid('4242 4242 4242 4241')).toBe(false);
    expect(cardBrand('4242')).toBe('visa');
    expect(cardBrand('5555 5555 5555 4444')).toBe('mastercard');
    expect(cardBrand('378282246310005')).toBe('amex');
    expect(expiryValid('12/99')).toBe(false);
    expect(expiryValid('01/20')).toBe(false);
    const d = new Date();
    const yy = String((d.getFullYear() + 2) % 100).padStart(2, '0');
    expect(expiryValid(`06/${yy}`)).toBe(true);
    expect(expiryValid('13/30')).toBe(false);
    expect(cvvValid('123', 'visa')).toBe(true);
    expect(cvvValid('12', 'visa')).toBe(false);
    expect(cvvValid('1234', 'amex')).toBe(true);
    expect(emailValid('a@b.co')).toBe(true);
    expect(emailValid('nope@')).toBe(false);
  });
});

describe('game loop', () => {
  it('buys, ships, unboxes, keeps, resells, and handles claims', async () => {
    const now = simNow();
    const w = world();
    // a cheap BIN listing from an honest-ish seller
    // (not a seller-run sale: those have stock and stay up after one is bought)
    const L = w.current.find((x) => x.format === 'bin' && w.isActive(x, now) && x.price < 200 && x.price > 20 && !x.truth.scam && x.truth.condition === x.condition && !stockOf(x, now))!;
    expect(L).toBeTruthy();
    expect(addToCart(L).ok).toBe(true);
    const wallet0 = useGame.getState().wallet;
    const res = placeOrder([{ listingId: L.id, price: L.price, shipping: L.shipping }], ADDR, '4242', false);
    expect(res.ok).toBe(true);
    expect(useGame.getState().wallet).toBeCloseTo(wallet0 - L.price - L.shipping, 2);
    expect(w.isActive(L, simNow())).toBe(false);
    const p = useGame.getState().purchases[0];
    expect(p.timeline.delivered - p.timeline.placed).toBeGreaterThanOrEqual(2 * MIN - 1);
    expect(p.timeline.delivered - p.timeline.placed).toBeLessThanOrEqual(16 * MIN + 1);
    warp(17 * MIN);
    stepAll();
    const p2 = useGame.getState().purchases[0];
    expect(['delivered', 'auth_failed']).toContain(p2.status);
    if (p2.status !== 'delivered') return;
    expect(useGame.getState().notifications.some((n) => n.title === '📦 Your package has arrived! Unbox it now.')).toBe(true);
    markUnboxed(p2.id);
    const invId = keepPurchase(p2.id)!;
    const inv = useGame.getState().inventory.find((i) => i.id === invId)!;
    expect(inv.condition).toBe(p2.truth.condition);

    // resell, overclaiming the condition as brand new
    const f = sellFormFromInventory(inv);
    f.condition = 'NEW_IN_BOX';
    f.description = 'Brand new, perfect condition, never used.';
    f.price = String(Math.round(L.price * 1.1));
    const cr = createListing(f);
    expect(cr.ok).toBe(true);
    const saleId = createSale(cr.id!, 'b0001', L.price * 1.1, 'bin', simNow())!;
    expect(saleId).toBeTruthy();
    const sold = useGame.getState().sales.find((s) => s.id === saleId)!;
    expect(sold.fvf).toBeCloseTo((sold.price + sold.shipping) * 0.13, 1);
    expect(shipSale(saleId).ok).toBe(true);
    warp(18 * MIN);
    stepAll();
    warp(3 * MIN);
    stepAll();
    const after = useGame.getState().sales.find((s) => s.id === saleId)!;
    // overclaimed by ≥1 grade → claim very likely (or completed if the buyer let it slide)
    expect(['claim', 'completed']).toContain(after.status);
    if (after.status === 'claim') {
      const c = useGame.getState().cases.find((x) => x.saleId === saleId)!;
      expect(c.role).toBe('seller');
      // the seller (us) never responds: it auto-escalates, then the Guarantee decides (async)
      warp(10 * MIN);
      stepAll();
      for (let i = 0; i < 8; i++) {
        warp(MIN);
        stepAll();
        await new Promise((r) => setTimeout(r, 5));
        const st = useGame.getState().cases.find((x) => x.saleId === saleId)!.status;
        if (st !== 'escalated' && st !== 'open') break;
      }
      const c2 = useGame.getState().cases.find((x) => x.saleId === saleId)!;
      if (inv.condition !== 'NEW_IN_BOX') expect(['awaiting_return', 'return_shipped', 'closed_refunded']).toContain(c2.status);
    }
  });

  it('false buyer claims lose at the Guarantee', () => {
    const now = simNow();
    const w = world();
    const L = w.current.find(
      (x) => x.format === 'bin' && w.isActive(x, now) && x.price < 150 && !x.truth.scam && x.truth.condition === x.condition && !x.truth.missing.length && !x.truth.broken && !x.truth.mistaken,
    )!;
    const res = placeOrder([{ listingId: L.id, price: L.price, shipping: L.shipping }], ADDR, '4242', false);
    expect(res.ok).toBe(true);
    warp(17 * MIN);
    stepAll();
    const p = useGame.getState().purchases.find((x) => x.listingId === L.id)!;
    if (p.status !== 'delivered') return;
    const cid = openCase(p.id, 'not_as_described', 'It looks used')!;
    warp(5 * MIN);
    stepAll();
    escalateCase(cid);
    warp(3 * MIN);
    stepAll();
    const c = useGame.getState().cases.find((x) => x.id === cid)!;
    expect(c.status).toBe('closed_denied');
  });

  it('scam purchases win at the Guarantee', () => {
    const now = simNow();
    const w = world();
    const L = w.current.find((x) => x.format === 'bin' && w.isActive(x, now) && (x.truth.scam === 'bricks' || x.truth.scam === 'empty'))!;
    expect(L).toBeTruthy();
    useGame.setState((s) => {
      s.wallet = 100000;
    });
    const res = placeOrder([{ listingId: L.id, price: L.price, shipping: L.shipping }], ADDR, '4242', false);
    expect(res.ok).toBe(true);
    warp(20 * MIN);
    stepAll();
    const p = useGame.getState().purchases.find((x) => x.listingId === L.id)!;
    if (p.status === 'auth_failed') {
      expect(p.decision).toBe('refunded');
      return;
    }
    expect(p.status).toBe('delivered');
    const before = useGame.getState().wallet;
    const cid = openCase(p.id, 'not_as_described', 'Bricks!')!;
    warp(5 * MIN);
    stepAll();
    const c1 = useGame.getState().cases.find((x) => x.id === cid)!;
    if (c1.status === 'seller_responded') escalateCase(cid);
    warp(3 * MIN);
    stepAll();
    const c = useGame.getState().cases.find((x) => x.id === cid)!;
    expect(c.status).toBe('closed_refunded');
    expect(useGame.getState().wallet).toBeGreaterThan(before);
  });

  it('auctions, offers, messages, watch and reports work', () => {
    const now = simNow();
    const w = world();
    const A = w.current.find((x) => x.format === 'auction' && w.isActive(x, now) && x.end - now > 5 * MIN && x.end - now < 20 * MIN)!;
    expect(A).toBeTruthy();
    const st = auctionFor(A, now);
    const r = placeBid(A, minNextBid(st, A) * 5 + 100);
    expect(r.ok).toBe(true);
    expect(r.status).toBe('winning');
    warp(A.end - now + 1000);
    stepAll();
    const a = useGame.getState().auctions.find((x) => x.listingId === A.id)!;
    expect(['won', 'lost']).toContain(a.resolved);
    if (a.resolved === 'won') expect(useGame.getState().cart.some((c) => c.listingId === A.id && c.lockedPrice !== undefined)).toBe(true);

    const n2 = simNow();
    const O = w.current.find((x) => x.format === 'bin' && x.acceptsOffers && w.isActive(x, n2) && x.end - n2 > 30 * MIN)!;
    expect(makeOffer(O, Math.round(O.price * 0.9), 'hi').ok).toBe(true);
    toggleWatch(O);
    const tid = sendMessage(O.sellerId, 'Is this still available?', O.id);
    reportListing(O, 'Suspicious');
    warp(15 * MIN);
    stepAll();
    const o = useGame.getState().offers.find((x) => x.listingId === O.id)!;
    expect(['accepted', 'countered', 'declined', 'expired']).toContain(o.status);
    const th = useGame.getState().threads.find((t) => t.id === tid)!;
    expect(th.messages.length).toBeGreaterThanOrEqual(2);
    expect(useGame.getState().reports.find((x) => x.listingId === O.id)!.outcome).not.toBe('pending');
    expect(getListing(O.id)).toBeTruthy();
    void currentPrice;
  });

  it('bots buy reasonably priced player listings', () => {
    const now = simNow();
    const w = world();
    // an everyday item (fits a new seller's limits) that isn't on Daily Deals right now, so buyers have nothing cheaper to compare it with
    const L = w.current.find((x) => x.format === 'bin' && w.isActive(x, now) && x.price > 30 && x.price < 600 && dealPullFor(x.itemId, 'USED', now) === null)!;
    const inv = {
      id: 'x-test-item',
      itemId: L.itemId,
      condition: 'USED',
      missing: [],
      scam: null,
      wrongItemId: null,
      broken: false,
      costBasis: 0,
      acquiredAt: now,
      source: 'closet',
      title: 't',
    } as never;
    useGame.setState((s) => {
      s.inventory.push(inv);
    });
    const f = sellFormFromInventory(inv);
    f.description = 'Used but works great, tested. Light scratches on the back, see photos. Ships fast!';
    f.price = String(Math.round(Number(f.price) * 0.8));
    const cr = createListing(f);
    expect(cr.errors ?? {}).toEqual({});
    for (let i = 0; i < 24 && useGame.getState().listings.find((l) => l.id === cr.id)!.status === 'active'; i++) {
      warp(10 * MIN);
      stepAll();
    }
    const Lx = useGame.getState().listings.find((l) => l.id === cr.id)!;
    expect(Lx.views).toBeGreaterThan(0);
    const offers = useGame.getState().botOffers.filter((o) => o.listingId === cr.id).length;
    expect(Lx.status === 'sold' || offers > 0).toBe(true);
  });
});
