import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { useGame, simNow, warp } from '../store/game';
import { getCatalog } from '../catalog';
import { getBot } from '../bots/botGen';
import { MIN, HOUR, fairValue } from '../pricing/market';
import { pickListings } from '../search/query';
import { world, getListing, isActive, auctionFor, buyNowPrice, isTopRatedPlus, mySellerLevel } from './market';
import { buyAuctionNow } from './actions';
import { ME } from './auction';
import { secondChanceFor, scheduleSecondChance, processSecondChance, acceptSecondChance, SCO_VALID } from './secondChance';
import { placeOrder } from '../checkout/checkout';
import { stepAll } from './engine';
import { sellerFees, FVF_RATE, TRP_DISCOUNT } from '../economy/economy';
import { createSale } from '../bots/brain';
import { sellFormFromInventory } from '../inventory/inventory';
import { createListing, validateSellForm, emptySellForm } from '../sell/sell';
import type { Address, InventoryItem, Sale } from '../store/types';
import type { Listing, UserListing } from './types';

const ADDRESS: Address = { first: 'Test', last: 'Buyer', email: 'test@example.com', street: '1 Test Street', city: 'Austin', region: 'TX', zip: '78701', country: 'United States' };
const pay = (L: Listing, price: number) => placeOrder([{ listingId: L.id, price, shipping: L.shipping }], ADDRESS, '4242', false);

beforeAll(() => {
  useGame.setState((s) => {
    s.wallet = 250_000;
  });
});

/** Bot auctions from sellers who might send a Second Chance Offer (any time: ended ones too). */
function goodSellerAuctions(n: number): Listing[] {
  const w = world();
  const out: Listing[] = [];
  for (let s = 0; s < 37000 && out.length < n; s += 3) {
    const L = w.current[s];
    if (L.format !== 'auction' || L.truth.scam) continue;
    const p = getBot(L.sellerId)?.personality;
    if (p === 'honest' || p === 'flipper') out.push(L);
  }
  return out;
}

describe('Second Chance Offers', { timeout: 30_000 }, () => {
  it('some sellers offer a close runner-up the item at their own highest bid, a little after the end', () => {
    const list = goodSellerAuctions(300);
    let offers = 0;
    for (const L of list) {
      const o = secondChanceFor(L, { price: 100, highBidder: 'b-other', reserveMet: true, myMax: 95 });
      if (!o) continue;
      offers++;
      expect(o.price).toBe(95);
      expect(o.sentAt).toBeGreaterThan(L.end);
      expect(o.sentAt - L.end).toBeLessThanOrEqual(6 * HOUR);
      expect(o.expiresAt - o.sentAt).toBe(SCO_VALID);
    }
    expect(offers / list.length).toBeGreaterThan(0.12);
    expect(offers / list.length).toBeLessThan(0.45);
  });

  it('never for a bid far under the winning price, a scam, or a bid that didn’t come near the reserve', () => {
    for (const L of goodSellerAuctions(150)) {
      expect(secondChanceFor(L, { price: 100, highBidder: 'b-other', reserveMet: true, myMax: 85 })).toBeNull();
      expect(secondChanceFor({ ...L, truth: { ...L.truth, scam: 'bricks' } }, { price: 100, highBidder: 'b-other', reserveMet: true, myMax: 99 })).toBeNull();
      expect(secondChanceFor({ ...L, reserve: 200 }, { price: 150, highBidder: ME, reserveMet: false, myMax: 150 })).toBeNull();
    }
    // a top bid that came close to the reserve does get offers, at that bid
    const near = goodSellerAuctions(150)
      .map((L) => secondChanceFor({ ...L, reserve: 200 }, { price: 180, highBidder: ME, reserveMet: false, myMax: 180 }))
      .filter(Boolean);
    expect(near.length).toBeGreaterThan(10);
    expect(near.every((o) => o!.price === 180 && o!.reason === 'reserve')).toBe(true);
  });

  it('arrives as a notification, can be bought at that price, then is gone', () => {
    let L: Listing | null = null;
    let o: ReturnType<typeof secondChanceFor> = null;
    for (const x of goodSellerAuctions(300)) {
      o = secondChanceFor(x, { price: 60, highBidder: 'b-other', reserveMet: true, myMax: 57.5 });
      if (o) {
        L = x;
        break;
      }
    }
    expect(L && o).toBeTruthy();
    scheduleSecondChance(L!, { price: 60, highBidder: 'b-other', reserveMet: true, myMax: 57.5 });
    const sco = () => useGame.getState().secondChance.find((x) => x.listingId === L!.id)!;
    expect(sco().status).toBe('scheduled');
    processSecondChance(o!.sentAt - 1);
    expect(sco().status).toBe('scheduled');
    processSecondChance(o!.sentAt);
    expect(sco().status).toBe('open');
    expect(useGame.getState().notifications.some((n) => n.title.includes('Second Chance Offer'))).toBe(true);

    expect(acceptSecondChance(sco().id).ok).toBe(true);
    const line = useGame.getState().cart.find((c) => c.listingId === L!.id)!;
    expect(line.lockedPrice).toBe(57.5);
    const w0 = useGame.getState().wallet;
    expect(pay(L!, 57.5).ok).toBe(true);
    const p = useGame.getState().purchases.find((x) => x.listingId === L!.id)!;
    expect(p.price).toBe(57.5);
    expect(p.via).toBe('offer');
    expect(useGame.getState().wallet).toBeCloseTo(w0 - 57.5 - L!.shipping, 2);
    expect(acceptSecondChance(sco().id).ok).toBe(false);
  });

  it('expires after 24 hours', () => {
    const L = goodSellerAuctions(300).find(
      (x) => secondChanceFor(x, { price: 80, highBidder: 'b-other', reserveMet: true, myMax: 79 }) && !useGame.getState().secondChance.some((y) => y.listingId === x.id),
    )!;
    scheduleSecondChance(L, { price: 80, highBidder: 'b-other', reserveMet: true, myMax: 79 });
    const o = useGame.getState().secondChance.find((x) => x.listingId === L.id)!;
    processSecondChance(o.sentAt);
    processSecondChance(o.expiresAt);
    expect(useGame.getState().secondChance.find((x) => x.listingId === L.id)!.status).toBe('expired');
    expect(acceptSecondChance(o.id).ok).toBe(false);
  });
});

describe('Buy It Now on auctions', { timeout: 60_000 }, () => {
  it('some bot auctions have one, at least 30% over the start and above any reserve', () => {
    const auctions = pickListings((L) => L.format === 'auction', 3000);
    const withBn = auctions.filter((L) => (L.buyNow ?? 0) > 0);
    expect(withBn.length / auctions.length).toBeGreaterThan(0.1);
    expect(withBn.length / auctions.length).toBeLessThan(0.3);
    for (const L of withBn) {
      expect(L.buyNow!).toBeGreaterThanOrEqual(L.price * 1.3 - 0.01);
      if (L.reserve) expect(L.buyNow!).toBeGreaterThan(L.reserve);
      expect(L.truth.scam).toBeNull();
    }
  });

  it('is offered only until the first bid', () => {
    const now = simNow();
    const open = pickListings((L) => L.format === 'auction' && (L.buyNow ?? 0) > 0 && auctionFor(L, now).bidCount === 0, 1)[0];
    const bid = pickListings((L) => L.format === 'auction' && (L.buyNow ?? 0) > 0 && auctionFor(L, now).bidCount > 0, 1)[0];
    expect(buyNowPrice(open, now)).toBe(open.buyNow);
    expect(buyNowPrice(bid, now)).toBeNull();
    expect(buyAuctionNow(bid).ok).toBe(false);
  });

  it('buying it ends the auction for everyone and the item is paid at that price', () => {
    const now = simNow();
    const L = pickListings((x) => x.format === 'auction' && (x.buyNow ?? 0) > 0 && x.buyNow! < 2000 && auctionFor(x, now).bidCount === 0 && x.end - now > 10 * MIN, 1)[0];
    expect(buyAuctionNow(L).ok).toBe(true);
    expect(isActive(L)).toBe(false);
    const line = useGame.getState().cart.find((c) => c.listingId === L.id)!;
    expect(line.reason).toBe('buynow');
    expect(line.lockedPrice).toBe(L.buyNow);
    expect(pay(L, L.buyNow!).ok).toBe(true);
    const p = useGame.getState().purchases.find((x) => x.listingId === L.id)!;
    expect(p.price).toBe(L.buyNow);
    expect(p.via).toBe('bin');
  });

  it('the sell form enforces the 30% rule and stays above the reserve', () => {
    const f = { ...emptySellForm(), format: 'auction' as const, startPrice: '100', durationMin: 60 };
    expect(validateSellForm({ ...f, buyNow: '120' }).buyNow).toMatch(/30%/);
    expect(validateSellForm({ ...f, buyNow: '130' }).buyNow).toBeUndefined();
    expect(validateSellForm({ ...f, reserve: '150', buyNow: '140' }).buyNow).toMatch(/reserve/);
    expect(validateSellForm({ ...f, buyNow: '' }).buyNow).toBeUndefined();
  });

  it('bots may take Buy It Now on the player’s auction, but only before anyone bids', () => {
    const c = getCatalog();
    const now = simNow();
    const items = c.items.filter((it) => it.demand >= 0.75 && fairValue(it, 'USED', now) > 60 && fairValue(it, 'USED', now) < 300).slice(0, 4);
    let bnSales = 0;
    for (const it of items) {
      const fair = fairValue(it, 'USED', simNow());
      const inv: InventoryItem = {
        id: `bn-${it.id}`,
        itemId: it.id,
        condition: 'USED',
        missing: [],
        scam: null,
        wrongItemId: null,
        broken: false,
        costBasis: 0,
        acquiredAt: simNow(),
        source: 'closet',
        title: it.name,
      };
      useGame.setState((s) => {
        s.inventory.push(inv);
      });
      const f = sellFormFromInventory(inv);
      f.format = 'auction';
      f.startPrice = String(Math.round(fair * 0.6));
      f.buyNow = String(Math.ceil(fair * 0.6 * 1.3) + 1);
      f.durationMin = 1440;
      f.description = 'Used, works great and fully tested. Light wear from normal use, see the photos. Packed carefully and shipped fast.';
      const r = createListing(f);
      expect(r.errors ?? {}).toEqual({});
      for (let i = 0; i < 36; i++) {
        warp(5 * MIN);
        stepAll();
        if (useGame.getState().listings.find((l) => l.id === r.id)!.status !== 'active') break;
      }
      const L = useGame.getState().listings.find((l) => l.id === r.id)!;
      const sale = useGame.getState().sales.find((s) => s.listingId === r.id);
      if (sale?.via === 'bin') {
        bnSales++;
        expect(sale.price).toBe(Number(f.buyNow));
        expect(L.bids.length).toBe(0);
      } else if (L.bids.length) expect(buyNowPrice(L)).toBeNull();
    }
    expect(bnSales).toBeGreaterThan(0);
  });
});

describe('Top Rated Plus', { timeout: 30_000 }, () => {
  it('takes 10% off the final value fee', () => {
    expect(sellerFees(100, 0, 0).fvf).toBe(13);
    expect(sellerFees(100, 0, 0, TRP_DISCOUNT).fvf).toBe(11.7);
    expect(sellerFees(100, 10, 0, TRP_DISCOUNT).fvf).toBeCloseTo(110 * FVF_RATE * 0.9, 2);
  });

  it('some Top Rated bot sellers’ listings qualify, and only theirs', () => {
    const hits = pickListings((L) => isTopRatedPlus(L), 50);
    expect(hits.length).toBeGreaterThan(10);
    for (const L of hits) {
      expect(getBot(L.sellerId)!.sellerLevel).toBe('top');
      expect(L.returns).toBe('30d');
    }
  });

  it('the player qualifies once Top Rated, with 30-day returns and fast handling, and pays less fee', () => {
    const it = getCatalog().items.find((x) => fairValue(x, 'USED', simNow()) > 80 && fairValue(x, 'USED', simNow()) < 200)!;
    const inv: InventoryItem = {
      id: 'trp-inv',
      itemId: it.id,
      condition: 'USED',
      missing: [],
      scam: null,
      wrongItemId: null,
      broken: false,
      costBasis: 0,
      acquiredAt: simNow(),
      source: 'closet',
      title: it.name,
    };
    useGame.setState((s) => {
      s.inventory.push(inv);
    });
    const f = sellFormFromInventory(inv);
    f.format = 'bin';
    f.price = '1500';
    f.returns = '30d';
    f.handlingMin = 2;
    f.description = 'Used, works great. Light wear from normal use, see the photos. Packed carefully and shipped fast.';
    const r = createListing(f);
    expect(r.errors ?? {}).toEqual({});
    const L = useGame.getState().listings.find((l) => l.id === r.id)! as UserListing;
    const wasTop = mySellerLevel() === 'top';
    if (!wasTop) expect(isTopRatedPlus(L)).toBe(false);
    // ten clean completed sales over $1,000 make the player Top Rated
    const real = useGame.getState().sales;
    useGame.setState((s) => {
      for (let i = 0; i < 10; i++) s.sales.push({ ...(real[0] ?? {}), id: `fake-${i}`, status: 'completed', price: 150 } as Sale);
      s.stats.lateShipments = 0;
      s.stats.claimsAgainstMe = 0;
      s.feedback = s.feedback.filter((x) => x.rating !== 'negative');
    });
    expect(mySellerLevel()).toBe('top');
    expect(isTopRatedPlus(L)).toBe(true);
    expect(isTopRatedPlus({ ...L, handlingMin: 5 })).toBe(false);
    expect(isTopRatedPlus({ ...L, returns: 'none' })).toBe(false);
    const botId = useGame.getState().sales.find((s) => s.buyerId)?.buyerId ?? pickListings(() => true, 1)[0].sellerId;
    const saleId = createSale(L.id, botId, 200, 'bin', simNow());
    expect(saleId).toBeTruthy();
    const sale = useGame.getState().sales.find((s) => s.id === saleId)!;
    expect(sale.fvf).toBeCloseTo((200 + L.shipping) * FVF_RATE * (1 - TRP_DISCOUNT), 2);
    useGame.setState((s) => {
      s.sales = s.sales.filter((x) => !x.id.startsWith('fake-'));
    });
    expect(getListing(L.id)).toBeTruthy();
  });
});
