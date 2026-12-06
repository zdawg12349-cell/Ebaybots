import { describe, it, expect } from 'vitest';
import { world } from './market';
import { botBidEvents, replay, auctionState, minNextBid } from './auction';
import { ProxyBook, niceCeil, ME } from './auctionSim';
import { getItem } from '../catalog';
import { fairValue, MIN } from '../pricing/market';
import type { Listing } from './types';

const now = Date.now();

function liveAuctions(minLeft: number, maxLeft: number): Listing[] {
  const w = world();
  return w.current.filter((L) => L.format === 'auction' && w.isActive(L, now) && L.end - now > minLeft && L.end - now < maxLeft);
}

describe('proxy bidding', () => {
  it('bids one increment over the runner-up; ties go to the earlier bid', () => {
    const b = new ProxyBook(10, 0);
    expect(b.bid(1, 'a', 30)).toBe('lead');
    expect(b.price).toBe(10);
    expect(b.bid(2, 'b', 20)).toBe('outbid');
    expect(b.price).toBe(20.5);
    expect(b.high).toBe('a');
    expect(b.bid(3, 'c', 30)).toBe('outbid'); // same max as the leader: the earlier bid wins
    expect(b.high).toBe('a');
    expect(b.bid(4, 'c', 45)).toBe('lead');
    expect(b.price).toBe(31);
    expect(b.bid(5, 'd', 31)).toBe('low');
  });

  it('jumps to the reserve once the leader’s maximum reaches it, even when the leader raises it', () => {
    const b = new ProxyBook(10, 50);
    b.bid(1, 'a', 20);
    expect(b.price).toBe(10);
    b.bid(2, 'a', 60);
    expect(b.price).toBe(50);
  });

  it('rounds typed bids like people do', () => {
    expect(niceCeil(7.1)).toBe(7.25);
    expect(niceCeil(42.2)).toBe(43);
    expect(niceCeil(181)).toBe(185);
    expect(niceCeil(1210)).toBe(1225);
  });
});

describe('bot auctions', () => {
  it('are deterministic, and a bid never rewrites what already happened', () => {
    const L = liveAuctions(30 * MIN, 6 * 60 * MIN)[0];
    expect(botBidEvents(L)).toBe(botBidEvents(L));
    const before = auctionState(L, now);
    const max = Math.ceil(minNextBid(before, L) * 1.2);
    const withMe = auctionState(L, now, [{ t: now, bidder: ME, max }]);
    const past = auctionState(L, now - 1500, [{ t: now, bidder: ME, max }]);
    const pastBase = auctionState(L, now - 1500);
    expect(past.price).toBe(pastBase.price);
    expect(past.history.length).toBe(pastBase.history.length);
    expect(withMe.myMax).toBe(max);
  });

  it('a new bid usually takes the lead, and bots answer it later, not instantly', () => {
    const sample = liveAuctions(30 * MIN, 6 * 60 * MIN).slice(0, 300);
    let instant = 0;
    const waits: number[] = [];
    for (const L of sample) {
      const ub = [{ t: now, bidder: ME, max: Math.ceil(minNextBid(auctionState(L, now), L) * 1.1) }];
      if (auctionState(L, now + 1, ub).highBidder !== ME) {
        instant++;
        continue;
      }
      const left = L.end - now;
      for (let dt = 1000; dt < left; dt += Math.max(1000, left / 300)) {
        if (auctionState(L, now + dt, ub).highBidder !== ME) {
          waits.push(dt);
          break;
        }
      }
    }
    waits.sort((a, b) => a - b);
    // an earlier bidder's hidden maximum beats some bids at once, like the real thing, but not most
    expect(instant / sample.length).toBeLessThan(0.35);
    // bots take a while to come back: the median answer is minutes away, not seconds
    expect(waits[Math.floor(waits.length / 2)]).toBeGreaterThan(2 * MIN);
    expect(waits[Math.floor(waits.length * 0.1)]).toBeGreaterThan(20_000);
  });

  it('popular auctions draw more bidders than unwanted ones', () => {
    const all = world().current.filter((L) => L.format === 'auction');
    const avg = (pred: (d: number) => boolean) => {
      const xs = all.filter((L) => pred(getItem(L.itemId).demand)).slice(0, 800);
      return xs.reduce((a, L) => a + replay(L, botBidEvents(L), L.end).bidders, 0) / xs.length;
    };
    expect(avg((d) => d > 0.7)).toBeGreaterThan(avg((d) => d < 0.3) * 1.4);
  });

  it('penny starts get bid up toward what the item is worth', () => {
    const pennies = world()
      .current.filter((L) => L.format === 'auction' && L.price / fairValue(getItem(L.itemId), L.condition, L.start) < 0.03)
      .slice(0, 400);
    const ratios = pennies.map((L) => replay(L, botBidEvents(L), L.end).price / fairValue(getItem(L.itemId), L.condition, L.start)).sort((a, b) => a - b);
    expect(ratios[Math.floor(ratios.length / 2)]).toBeGreaterThan(0.6);
    // steals happen, but rarely
    expect(ratios.filter((r) => r < 0.3).length / ratios.length).toBeLessThan(0.15);
  });

  it('bids arrive spread out over time, bunched toward the end', () => {
    const sample = world()
      .current.filter((L) => L.format === 'auction')
      .slice(0, 1500);
    let late = 0;
    let total = 0;
    let sameSecond = 0;
    for (const L of sample) {
      const ev = botBidEvents(L);
      const D = L.end - L.start;
      for (let i = 0; i < ev.length; i++) {
        total++;
        if (ev[i].t > L.start + 0.75 * D) late++;
        if (i && Math.floor(ev[i].t / 1000) === Math.floor(ev[i - 1].t / 1000)) sameSecond++;
      }
    }
    expect(late / total).toBeGreaterThan(0.45);
    expect(sameSecond / total).toBeLessThan(0.1);
  });
});
