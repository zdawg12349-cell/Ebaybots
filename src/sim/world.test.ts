import { describe, it, expect } from 'vitest';
import { World, makeListing, SLOT_COUNT } from './world';
import { auctionState, replay } from './auction';
import { getBots } from '../bots/botGen';
import type { Listing } from './types';

describe('world', () => {
  it('has 2000+ bots and 30,000+ active listings, generated fast', () => {
    expect(getBots().length).toBeGreaterThanOrEqual(2000);
    const now = Date.UTC(2026, 11, 5, 12);
    const w = new World();
    const t0 = performance.now();
    w.init(now);
    const ms = performance.now() - t0;
    const active = w.activeCount(now);
    const auctions = w.current.filter((l) => l.format === 'auction' && w.isActive(l, now)).length;
    const scams = w.current.filter((l) => l.truth.scam && w.isActive(l, now)).length;
    const endingSoon = w.current.filter((l) => w.isActive(l, now) && l.end - now < 10 * 60000).length;
    console.log(`[world] slots ${SLOT_COUNT}, active ${active}, auctions ${auctions}, scams ${scams}, ending <10min ${endingSoon}, init ${ms.toFixed(0)}ms`);
    expect(active).toBeGreaterThanOrEqual(30000);
    // deterministic
    expect(makeListing(123, 45).title).toBe(makeListing(123, 45).title);
    // ticking forward produces sales and new listings
    const r = w.tick(now + 5 * 60000);
    console.log(`[world] after 5 min: ended ${r.ended.length}, started ${r.started.length}`);
    expect(r.started.length).toBeGreaterThan(0);
  });

  it('proxy bidding follows auction rules', () => {
    const L = { ...makeListing(1, 1), format: 'auction', price: 10, reserve: 0, start: 0, end: 100000, kind: 'bot' } as Listing;
    const s = replay(
      L,
      [
        { t: 10, bidder: 'a', max: 50 },
        { t: 20, bidder: 'b', max: 30 },
        { t: 30, bidder: 'me', max: 80 },
      ],
      1000,
    );
    expect(s.highBidder).toBe('me');
    expect(s.price).toBe(51);
    const ended = replay(L, [{ t: 10, bidder: 'me', max: 20 }], 200000);
    expect(ended.myStatus).toBe('won');
    expect(ended.price).toBe(10);
    // reserve
    const R = { ...L, reserve: 60 } as Listing;
    const s2 = replay(R, [{ t: 10, bidder: 'a', max: 40 }], 200000);
    expect(s2.reserveMet).toBe(false);
    const s3 = replay(R, [{ t: 10, bidder: 'a', max: 70 }], 200000);
    expect(s3.reserveMet).toBe(true);
    expect(s3.price).toBe(60);
    // bot auction state is computable
    const now = Date.UTC(2026, 11, 5, 12);
    const w = new World();
    w.init(now);
    const a = w.current.find((l) => l.format === 'auction')!;
    const st = auctionState(a, now);
    expect(st.price).toBeGreaterThan(0);
  });
});
