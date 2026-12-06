import { Rng, hashInts, clamp } from '../lib/rng';
import { bidIncrement, round2 } from '../pricing/market';
import type { Bot, Personality } from '../bots/botGen';
import type { AuctionBid, BidHistoryRow } from './types';

/*
 * How bots bid in an auction, played out over real (sim) time.
 *
 * People don't all show up at once with their final price. They arrive one by one, faster
 * near the end and faster when the price still looks cheap; most bid the minimum or a bit
 * more and come back later if someone outbids them, a few set an automatic maximum, and some
 * wait for the final seconds. Coming back takes a while (minutes or hours early on, seconds
 * at the very end), popular auctions move faster, and people give up once the price passes
 * what the item is worth to them.
 *
 * The same engine runs bot auctions (start to finish, deterministic from the listing's seed
 * and the player's bids) and the player's own auctions (advanced bit by bit, its state saved).
 */

/** The player's bidder id. */
export const ME = 'me';

const SEC = 1000;
const MINUTE = 60 * SEC;
const HOUR = 60 * MINUTE;

/* ───────────────────────── proxy bidding ───────────────────────── */

export type BidResult = 'lead' | 'outbid' | 'raised' | 'low';

/**
 * Automatic (proxy) bidding: each bidder enters the most they'll pay, and the system bids
 * for them one increment at a time. Ties go to the earlier bid. Once the high bidder's
 * maximum reaches the reserve, the price jumps to the reserve.
 */
export class ProxyBook {
  price: number;
  high: string | null = null;
  highMax = 0;
  readonly rows: BidHistoryRow[] = [];
  readonly bidders = new Set<string>();

  constructor(
    readonly start: number,
    readonly reserve: number,
  ) {
    this.price = start;
  }

  minNext(): number {
    return this.high ? round2(this.price + bidIncrement(this.price)) : this.start;
  }

  bid(t: number, bidder: string, max: number): BidResult {
    let res: BidResult;
    if (!this.high) {
      if (max < this.start) return 'low';
      this.high = bidder;
      this.highMax = max;
      this.price = this.start;
      this.rows.push({ t, bidder, amount: this.price });
      this.bidders.add(bidder);
      res = 'lead';
    } else if (bidder === this.high) {
      if (max <= this.highMax) return 'raised';
      this.highMax = max;
      res = 'raised';
    } else {
      if (max < this.minNext()) return 'low';
      this.bidders.add(bidder);
      if (max > this.highMax) {
        this.rows.push({ t, bidder: this.high, amount: this.highMax });
        this.price = round2(Math.min(max, this.highMax + bidIncrement(this.highMax)));
        this.high = bidder;
        this.highMax = max;
        this.rows.push({ t: t + 1, bidder, amount: this.price });
        res = 'lead';
      } else {
        this.rows.push({ t, bidder, amount: max });
        this.price = round2(Math.min(this.highMax, max + bidIncrement(max)));
        this.rows.push({ t: t + 1, bidder: this.high, amount: this.price });
        res = 'outbid';
      }
    }
    if (this.reserve > 0 && this.highMax >= this.reserve && this.price < this.reserve) {
      this.price = this.reserve;
      const last = this.rows[this.rows.length - 1];
      if (last && last.bidder === this.high) this.rows[this.rows.length - 1] = { ...last, amount: this.reserve };
      else this.rows.push({ t: t + 1, bidder: this.high!, amount: this.reserve });
    }
    return res;
  }
}

/* ───────────────────────── bidders ───────────────────────── */

/** 0: bids the minimum and comes back, 1: sets an automatic maximum, 2: waits for the last seconds. */
type Style = 0 | 1 | 2;
const INC: Style = 0;
const PROXY: Style = 1;
const SNIPE: Style = 2;

export interface Agent {
  /** bot id */
  id: string;
  /** the most this bidder will pay for the item */
  v: number;
  s: Style;
  /** times they came back after being outbid */
  k: number;
  /** quick re-bids left after running into someone's hidden maximum */
  q: number;
  /** auction fever already used */
  f: 0 | 1;
  /** gave up */
  o: 0 | 1;
  /** has a bid planned */
  w: 0 | 1;
  /** has a last-seconds bid planned */
  sn: 0 | 1;
}

interface QEv {
  t: number;
  /** arrival of a new bidder, a planned bid, or a last-seconds bid */
  k: 'arr' | 'act' | 'snipe';
  /** agent index (planned bids) */
  a: number;
  /** a specific bot arriving (someone who was watching) */
  id?: string;
  /** a deal hunter (shows up late when the price is still low) */
  h?: 1;
}

/** Everything that carries over between steps; plain data so it can be saved. */
export interface SimState {
  agents: Agent[];
  q: QEv[];
  /** arrivals have been drawn up to this time */
  seg: number;
  /** random draws so far */
  n: number;
}

export interface SimEnv {
  start: number;
  end: number;
  /** starting bid */
  price: number;
  reserve: number;
  seed: number;
  sellerId: string;
  /** what the item is typically worth to a buyer here (item price, shipping taken off) */
  value: number;
  /** how many serious buyers look at it over the whole auction, before price effects */
  looks: number;
  /** item demand, 0.05 … 1.2 */
  demand: number;
  /** who might bid */
  pool: Bot[];
  /** find a bot by id */
  lookup(id: string): Bot | undefined;
  /** the most this bot would pay for the item */
  valuation(b: Bot, r: Rng): number;
}

export function newSimState(start: number): SimState {
  return { agents: [], q: [], seg: start, n: 0 };
}

const SNIPE_P: Partial<Record<Personality, number>> = { collector: 0.4, flipper: 0.45, impatient: 0.03, lowballer: 0.22 };
const PROXY_P: Partial<Record<Personality, number>> = { impatient: 0.75, collector: 0.5, flipper: 0.55, bargain: 0.3, lowballer: 0.25 };
const COMEBACK: Partial<Record<Personality, number>> = { impatient: 1.12, collector: 1.08, bargain: 0.85, lowballer: 0.6, flipper: 0.75 };
const QUICK: Partial<Record<Personality, number>> = { impatient: 3, bargain: 1, lowballer: 1, flipper: 1 };

const hunterCache = new WeakMap<Bot[], Bot[]>();
function huntersIn(pool: Bot[]): Bot[] {
  let h = hunterCache.get(pool);
  if (!h) {
    h = pool.filter((b) => b.personality === 'flipper' || b.personality === 'bargain');
    if (h.length < 5) h = pool;
    hunterCache.set(pool, h);
  }
  return h;
}

/** Round an amount up the way people type bids: $7.25, $43, $185, $1,225. */
export function niceCeil(x: number): number {
  if (x < 10) return Math.ceil(x * 4 - 1e-9) / 4;
  if (x < 100) return Math.ceil(x - 1e-9);
  if (x < 1000) return Math.ceil(x / 5 - 1e-9) * 5;
  return Math.ceil(x / 25 - 1e-9) * 25;
}

function niceFloor(x: number): number {
  if (x < 10) return Math.floor(x * 4) / 4;
  if (x < 100) return Math.floor(x);
  if (x < 1000) return Math.floor(x / 5) * 5;
  return Math.floor(x / 25) * 25;
}

/* ───────────────────────── the engine ───────────────────────── */

class Sim {
  private hot: number;
  private D: number;
  private value: number;
  private perMs: number;
  private lateFrom: number;
  private huntPerMs: number;

  constructor(
    readonly env: SimEnv,
    readonly st: SimState,
    readonly book: ProxyBook,
    readonly emit: (e: AuctionBid) => void,
  ) {
    // popular auctions: people check back sooner
    this.hot = clamp(1.3 - 0.09 * env.looks, 0.4, 1.3);
    this.D = Math.max(MINUTE, env.end - env.start);
    this.value = Math.max(0.5, env.value);
    this.perMs = env.looks / this.D;
    this.lateFrom = Math.max(0.88 * this.D, this.D - 30 * MINUTE);
    this.huntPerMs = (0.7 + env.demand * 2.2) / Math.max(SEC, this.D - this.lateFrom);
  }

  private rng(): Rng {
    return new Rng(hashInts(this.env.seed, this.st.n++, 0xa0c));
  }

  private push(e: QEv): void {
    const q = this.st.q;
    let lo = 0;
    let hi = q.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (q[mid].t <= e.t) lo = mid + 1;
      else hi = mid;
    }
    q.splice(lo, 0, e);
  }

  /** Someone who was watching comes to bid at `t`. */
  inject(id: string, t: number): void {
    this.push({ t, k: 'arr', a: -1, id });
  }

  private bot(id: string): Bot | undefined {
    return this.env.lookup(id);
  }

  /** Expected new bidders per ms right now. */
  private rate(t: number): { all: number; hunt: number } {
    const { env, book, D } = this;
    const x = clamp((t - env.start) / D, 0, 1);
    const shape = (0.45 + 2.2 * x * x * x * x) / 0.89; // most people bid near the end
    const ratio = book.minNext() / this.value;
    const priceDraw = clamp(2.1 - 1.9 * ratio, 0.08, 2.1); // a cheap price draws people in
    const crowd = 1 + 0.06 * Math.min(10, book.bidders.size); // bids draw attention
    const base = this.perMs * shape * priceDraw * crowd;
    // deal hunters sweep auctions that are about to end cheap
    let hunt = 0;
    if (t - env.start >= this.lateFrom && ratio < 0.7) hunt = this.huntPerMs * ((0.7 - ratio) / 0.7) ** 0.8;
    return { all: base + hunt, hunt };
  }

  private arrivals(a: number, b: number): void {
    if (b <= a) return;
    const { all, hunt } = this.rate(a);
    const lambda = all * (b - a);
    // how many arrive in this stretch: Poisson by inversion, so a quiet stretch costs one draw
    const u = hashInts(this.env.seed, this.st.n++, 0xa77) / 4294967296;
    let p = Math.exp(-lambda);
    let cdf = p;
    let n = 0;
    while (u >= cdf && n < 60) {
      n++;
      p *= lambda / n;
      cdf += p;
    }
    if (!n) return;
    const r = this.rng();
    for (let i = 0; i < n; i++) {
      const t = a + r.next() * (b - a);
      this.push({ t, k: 'arr', a: -1, h: hunt > 0 && r.chance(hunt / all) ? 1 : undefined });
    }
  }

  private arrive(ev: QEv): void {
    const { env, st } = this;
    const r = this.rng();
    let b: Bot | undefined;
    if (ev.id) b = this.bot(ev.id);
    else {
      const pool = ev.h ? huntersIn(env.pool) : env.pool;
      for (let tries = 0; tries < 4 && !b; tries++) {
        const c = pool[Math.floor(r.next() * pool.length)];
        if (c && c.id !== env.sellerId && !st.agents.some((x) => x.id === c.id)) b = c;
      }
    }
    if (!b || b.id === env.sellerId || st.agents.some((x) => x.id === b.id)) return;
    const v = round2(env.valuation(b, r));
    if (v < this.book.minNext()) return; // had a look, too pricey for them
    const left = env.end - ev.t;
    let s: Style;
    if (left > 90 * SEC && r.chance(ev.h ? 0.5 : (SNIPE_P[b.personality] ?? 0.14))) s = SNIPE;
    else s = r.chance(ev.h ? 0.6 : (PROXY_P[b.personality] ?? 0.45)) ? PROXY : INC;
    const ag: Agent = { id: b.id, v, s, k: 0, q: QUICK[b.personality] ?? 2, f: 0, o: 0, w: 0, sn: 0 };
    st.agents.push(ag);
    const idx = st.agents.length - 1;
    if (s === SNIPE) this.planSnipe(idx, ev.t, r);
    else this.bidNow(idx, ev.t, true, r);
  }

  private planSnipe(idx: number, now: number, r: Rng): void {
    const ag = this.st.agents[idx];
    if (ag.sn) return;
    const lead = r.float(1.5, 22) * SEC;
    const t = Math.max(now + SEC, this.env.end - lead);
    if (t >= this.env.end) {
      ag.o = 1;
      return;
    }
    ag.sn = 1;
    this.push({ t, k: 'snipe', a: idx });
  }

  /** Place (or raise) this bidder's bid. */
  private bidNow(idx: number, t: number, first: boolean, r: Rng, allIn = false): void {
    const { book, env } = this;
    const ag = this.st.agents[idx];
    if (ag.o || book.high === ag.id) return;
    let mn = book.minNext();
    if (ag.v < mn && !this.fever(ag, mn, r)) {
      ag.o = 1;
      return;
    }
    mn = book.minNext();
    const left = env.end - t;
    let max: number;
    if (allIn || (ag.s === PROXY && (ag.k >= 2 || (left < 5 * MINUTE && r.chance(0.5))))) {
      const f = niceFloor(ag.v);
      max = f >= mn ? f : ag.v;
      if (allIn && max + 0.99 <= ag.v && r.chance(0.5)) max = round2(max + r.pick([0.37, 0.51, 0.77, 0.99]));
    } else if (ag.s === PROXY) {
      max = niceCeil(mn * (first ? r.float(1.08, 1.45) : r.float(1.05, 1.3)));
    } else {
      let target = mn;
      if (r.chance(0.22)) target = mn + bidIncrement(mn) * r.int(1, 3);
      max = r.chance(0.6) && target === mn ? mn : niceCeil(target);
    }
    max = round2(clamp(max, mn, ag.v));
    const prev = book.high;
    const res = book.bid(t, ag.id, max);
    if (res === 'low') return;
    this.emit({ t, bidder: ag.id, max });
    if (res === 'lead') {
      if (prev && prev !== ME) this.outbid(prev, t);
    } else if (res === 'outbid') {
      // ran into a hidden maximum: people usually try again right away, a couple of times
      if (ag.q > 0 && ag.v >= book.minNext() && !allIn) {
        ag.q--;
        const at = t + clamp(r.logNormal(14 * SEC, 0.6), 3 * SEC, 90 * SEC);
        if (at < env.end - SEC && !ag.w) {
          ag.w = 1;
          this.push({ t: at, k: 'act', a: idx });
          return;
        }
      }
      if (!allIn) this.comeBack(idx, t, r);
    }
  }

  /** Raise the limit a little in the heat of the moment, once. */
  private fever(ag: Agent, mn: number, r: Rng): boolean {
    if (ag.f || ag.v * 1.12 < mn || !r.chance(0.3)) return false;
    ag.f = 1;
    ag.v = round2(Math.max(mn, ag.v * r.float(1.04, 1.12)));
    return true;
  }

  /** Someone took the lead from this bidder. */
  private outbid(id: string, t: number): void {
    const idx = this.st.agents.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const ag = this.st.agents[idx];
    if (ag.o || ag.w) return;
    ag.q = QUICK[this.bot(id)?.personality ?? 'honest'] ?? 2;
    this.comeBack(idx, t, this.rng());
  }

  /** Decide whether and when an outbid bidder comes back. */
  private comeBack(idx: number, t: number, r: Rng): void {
    const { env, book } = this;
    const ag = this.st.agents[idx];
    if (ag.o || ag.w) return;
    const mn = book.minNext();
    if (ag.v < mn && !this.fever(ag, mn, r)) {
      ag.o = 1;
      return;
    }
    const p = (ag.s === INC ? 0.85 : 0.7) * (COMEBACK[this.bot(ag.id)?.personality ?? 'honest'] ?? 1) * 0.86 ** ag.k;
    if (!r.chance(p)) {
      // lost interest for now, but might still try in the final seconds
      if (r.chance(0.25)) this.planSnipe(idx, t, r);
      else ag.o = 1;
      return;
    }
    const left = env.end - t;
    const median = clamp(left * 0.06, 8 * SEC, 4 * HOUR) * this.hot;
    const delay = Math.max(4 * SEC, r.logNormal(median, 0.85));
    if (t + delay >= env.end - 2 * SEC) {
      if (r.chance(0.4)) this.planSnipe(idx, t, r);
      else ag.o = 1;
      return;
    }
    ag.k++;
    ag.w = 1;
    this.push({ t: t + delay, k: 'act', a: idx });
  }

  private run(ev: QEv): void {
    if (ev.k === 'arr') return this.arrive(ev);
    const ag = this.st.agents[ev.a];
    if (!ag) return;
    if (ev.k === 'act') {
      ag.w = 0;
      this.bidNow(ev.a, ev.t, false, this.rng());
    } else {
      ag.sn = 0;
      if (this.book.high === ag.id || ag.v < this.book.minNext()) return;
      ag.o = 0;
      this.bidNow(ev.a, ev.t, false, this.rng(), true);
      ag.o = 1; // a last-seconds bid is final
    }
  }

  private userBid(e: AuctionBid): void {
    const prev = this.book.high;
    const res = this.book.bid(e.t, ME, e.max);
    if (res === 'low') return;
    this.emit({ t: e.t, bidder: ME, max: e.max });
    if (res === 'lead' && prev && prev !== ME) this.outbid(prev, e.t);
  }

  /** Play the auction forward to `to`. `ext` are the player's bids, in time order. */
  advance(to: number, ext: AuctionBid[] = []): void {
    const { env, st } = this;
    const until = Math.min(to, env.end);
    // arrivals are drawn in stretches: long ones early on, when few people come and little
    // changes; short ones in the busy final quarter
    const fine = clamp(this.D / 48, 3 * SEC, HOUR);
    const turn = env.start + 0.75 * this.D;
    let xi = 0;
    while (xi < ext.length && ext[xi].t < st.seg) xi++;
    const drain = (limit: number, inclusive: boolean) => {
      for (;;) {
        const q = st.q[0];
        const x = ext[xi];
        const qOk = q && (inclusive ? q.t <= limit : q.t < limit);
        const xOk = x && (inclusive ? x.t <= limit : x.t < limit);
        if (!qOk && !xOk) return;
        if (xOk && (!qOk || x.t <= q.t)) {
          xi++;
          if (x.t <= env.end) this.userBid(x);
        } else {
          st.q.shift();
          if (q.t <= env.end) this.run(q);
        }
      }
    };
    while (st.seg < until) {
      const a = st.seg;
      const b = Math.min(until, a < turn ? Math.min(turn, a + fine * 4) : a + fine);
      this.arrivals(a, b);
      st.seg = b;
      drain(b, false);
    }
    drain(until, true);
    if (until >= env.end) st.q.length = 0;
  }
}

/** Run a whole bot auction; returns every bid in the order it happened. */
export function simulateAuction(env: SimEnv, userBids: AuctionBid[] = []): AuctionBid[] {
  const out: AuctionBid[] = [];
  const book = new ProxyBook(env.price, env.reserve);
  const sim = new Sim(env, newSimState(env.start), book, (e) => out.push(e));
  sim.advance(env.end, userBids);
  return out;
}

/**
 * Advance a saved auction (the player's own) from its saved state to `to`. `bids` are the
 * bids so far; new ones are returned. `st` is changed in place.
 */
export function stepAuction(env: SimEnv, st: SimState, bids: AuctionBid[], to: number, arrivals: { id: string; t: number }[] = []): AuctionBid[] {
  const book = new ProxyBook(env.price, env.reserve);
  for (const b of bids) book.bid(b.t, b.bidder, b.max);
  const out: AuctionBid[] = [];
  const sim = new Sim(env, st, book, (e) => out.push(e));
  for (const a of arrivals) sim.inject(a.id, Math.max(a.t, st.seg));
  sim.advance(to);
  return out;
}
