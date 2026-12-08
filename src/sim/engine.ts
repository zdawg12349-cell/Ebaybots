import { getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { MIN, round2, fairValue } from '../pricing/market';
import { isSaleEvent } from '../pricing/deals';
import { useGame, simNow, notify, hydrateGame, money } from '../store/game';
import { useClock } from '../store/clock';
import { hydrateLive, recordSales, pruneLive } from '../store/live';
import { botReply, offerResponseText } from '../bots/templates';
import { listingMatches } from '../search/query';
import { searchHref } from '../ui/searchUrl';
import { world, getListing, isActive, auctionFor, isUserListing, currentPrice } from './market';
import { finalOutcome } from './world';
import { reserveForMe, addToCart, expireUnpaid } from './actions';
import { ME } from './auction';
import type { Listing } from './types';
import { processPurchases } from '../shipping/tracker';
import { processMyListings, processSales, processBotOffers, playerWasAway } from '../bots/brain';
import { processCases } from '../returns/cases';
import { checkAchievements } from '../economy/economy';
import { repairSave } from '../store/repair';
import { processGrading } from '../sell/grading';
import { processStore } from '../sell/store';
import { processPlans, shiftPlans } from '../checkout/payLater';
import { scheduleSecondChance, processSecondChance } from './secondChance';

/*
 * The heartbeat. Every 500 ms the UI clock ticks; every second the bot world advances
 * (listings end, sell, and new ones start), and all player-facing subsystems run:
 * auctions, offers, messages, watchlist, saved searches, shipments, the player's own
 * listings and sales, returns and achievements. On boot it catches up on everything
 * that happened while the app was closed.
 */

let timer: ReturnType<typeof setInterval> | null = null;
let n = 0;
let bootPromise: Promise<void> | null = null;
let progressFn: ((msg: string) => void) | undefined;

/** Boot once; later callers share the same promise (and receive progress updates). */
export function bootEngine(onProgress?: (msg: string) => void): Promise<void> {
  progressFn = onProgress ?? progressFn;
  if (!bootPromise) bootPromise = doBoot((m) => progressFn?.(m));
  return bootPromise;
}

async function doBoot(onProgress?: (msg: string) => void): Promise<void> {
  onProgress?.('Loading your saved game…');
  await Promise.all([hydrateGame(), hydrateLive()]);
  repairSave();
  onProgress?.('Waking up 2,400 bots…');
  await new Promise((r) => setTimeout(r, 0));
  const now = simNow();
  world();
  onProgress?.('Stocking 30,000+ listings…');
  await new Promise((r) => setTimeout(r, 0));
  catchUp(now);
  useClock.setState({ now, worldVersion: 1, activeCount: world().activeCount(now) });
  lastBeat = Date.now();
  lastBeatSim = now;
  timer = setInterval(tick, 500);
}

export function stopEngine(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Real time without the game running that counts as being away (offline). */
const AWAY_REAL_MS = 3 * 60_000;
let lastBeat = 0;
let lastBeatSim = 0;

/** Sim time that passed while the player was away, measured on the real clock (warping doesn't count). */
function awayGap(lastSim: number, now: number, realGap: number): number {
  return realGap > AWAY_REAL_MS ? Math.max(0, now - lastSim) : 0;
}

/** While the player was away nothing of theirs could sell; tell them what happened instead. */
function backFromAway(lastSim: number, now: number): string {
  const seen = playerWasAway(lastSim, now);
  if (!seen.views && !seen.watchers) return '';
  return `${seen.views.toLocaleString()} view${seen.views === 1 ? '' : 's'}${seen.watchers ? ` and ${seen.watchers} new watcher${seen.watchers === 1 ? '' : 's'}` : ''} on your listings`;
}

function pauseWhileAway(gap: number): void {
  shiftPlans(gap);
  useGame.setState((s) => {
    if (s.store?.status === 'open') s.store.paidUntil += gap;
  });
}

function catchUp(now: number): void {
  const c = useGame.getState().clock;
  const last = c.lastProcessed;
  const gap = Math.max(0, now - last);
  const away = gap > 3 * MIN;
  const offline = awayGap(last, now, gap / Math.max(0.0001, c.speed));
  // while away, the player's own clocks stop: Pay in 4 due dates and the store's paid week
  if (offline) pauseWhileAway(offline);
  world().tick(now);
  processPurchases(now, away);
  const seen = offline ? backFromAway(last, now) : '';
  processMyListings(now);
  processSales(now, away ? gap : 0);
  processBotOffers(now);
  processAuctions(now, away);
  processOffers(now);
  processSecondChance(now);
  processThreads(now);
  processReports(now);
  processCases(now);
  processGrading(now);
  processStore(now);
  processPlans(now);
  expireUnpaid(now);
  pruneLive(now);
  checkAchievements();
  if (away) {
    const st = useGame.getState();
    const delivered = st.purchases.filter((p) => p.status === 'delivered' && !p.unboxed).length;
    const msg = [
      seen,
      delivered ? `${delivered} package${delivered > 1 ? 's' : ''} delivered` : '',
      st.botOffers.filter((o) => o.status === 'pending').length ? `${st.botOffers.filter((o) => o.status === 'pending').length} offer(s) waiting` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (msg) notify('system', 'Welcome back! While you were away…', msg, '/my', { toast: true });
  }
  markProcessed(now);
}

function markProcessed(now: number): void {
  useGame.setState((s) => {
    s.clock.lastProcessed = now;
  });
}

function tick(): void {
  const now = simNow();
  n++;
  useClock.setState({ now });
  // the computer slept or the tab was frozen: that time counts as being away
  const real = Date.now();
  const offline = lastBeat ? awayGap(lastBeatSim, now, real - lastBeat) : 0;
  const fromSim = lastBeatSim;
  lastBeat = real;
  lastBeatSim = now;
  if (offline) {
    try {
      pauseWhileAway(offline);
      processSales(now, offline);
      const seen = backFromAway(fromSim, now);
      if (seen)
        notify('system', 'Welcome back! While you were away…', `${seen}. Nothing of yours sells while you’re offline; interested buyers will come back to decide.`, '/sh/active', { toast: true });
    } catch (e) {
      console.error('[engine]', e);
    }
  }
  if (n % 2 !== 0) return;
  try {
    const { ended, started } = world().tick(now);
    if (ended.length || started.length) {
      recordEnded(ended, now);
      checkSavedSearches(started, now);
      useClock.setState((c) => ({ worldVersion: c.worldVersion + 1 }));
    }
    processAuctions(now, false);
    processOffers(now);
    processThreads(now);
    processWatchlist(now);
    processPurchases(now);
    processReports(now);
    processGrading(now);
    if (n % 4 === 0) {
      processStore(now);
      processPlans(now);
      processMyListings(now);
      processSales(now);
      processBotOffers(now);
      processCases(now);
    }
    if (n % 4 === 0) checkAchievements();
    if (n % 20 === 0) expireUnpaid(now);
    if (n % 10 === 0) {
      useClock.setState({ activeCount: world().activeCount(now) });
      markProcessed(now);
    }
  } catch (e) {
    console.error('[engine]', e);
  }
}

/* ───────────────────────── world events ───────────────────────── */

function recordEnded(ended: Listing[], now: number): void {
  const evs: Parameters<typeof recordSales>[0] = [];
  for (const L of ended) {
    const o = finalOutcome(L, now);
    if (!o.sold) continue;
    evs.push({ itemId: L.itemId, ev: { t: L.format === 'bin' ? (L.soldAt ?? L.end) : L.end, price: round2(o.price), cond: L.condition, src: 'listing' } });
  }
  recordSales(evs);
}

function checkSavedSearches(started: Listing[], now: number): void {
  const st = useGame.getState();
  const live = st.savedSearches.filter((s) => s.notify);
  if (!live.length || !started.length) return;
  const sample = started.length > 400 ? started.slice(0, 400) : started;
  for (const ss of live) {
    const hits: string[] = [];
    for (const L of sample) {
      if (!isActive(L, now)) continue;
      try {
        if (listingMatches(L, ss.filters)) hits.push(L.id);
      } catch {
        /* ignore */
      }
    }
    if (!hits.length) continue;
    useGame.setState((s) => {
      const x = s.savedSearches.find((y) => y.id === ss.id);
      if (!x) return;
      x.newIds = [...hits, ...x.newIds].slice(0, 60);
    });
    const first = getListing(hits[0]);
    notify('saved_search', `${hits.length} new result${hits.length > 1 ? 's' : ''} for “${ss.name}”`, first ? `${first.title} · ${money(currentPrice(first, now))}` : '', searchHref(ss.filters), {
      toast: true,
    });
  }
}

/* ───────────────────────── auctions the player bid on ───────────────────────── */

function processAuctions(now: number, quiet: boolean): void {
  const st = useGame.getState();
  for (const a of st.auctions) {
    if (a.resolved) continue;
    const L = getListing(a.listingId);
    if (!L) continue;
    const s = auctionFor(L, now);
    if (now >= L.end) {
      const won = s.highBidder === ME && s.reserveMet;
      const lastMine = a.bids[a.bids.length - 1];
      useGame.setState((g) => {
        const x = g.auctions.find((y) => y.listingId === a.listingId)!;
        x.resolved = won ? 'won' : 'lost';
        if (won && lastMine && L.end - lastMine.t <= 10_000) g.stats.snipes += 1;
      });
      if (won) {
        reserveForMe(L);
        addToCart(L, { price: s.price, reason: 'auction' });
        notify('won', `🎉 You won! ${money(s.price)}`, `${L.title}. Pay now to get it shipped.`, '/cart');
      } else {
        notify('lost', s.highBidder === ME && !s.reserveMet ? 'Reserve not met' : 'You were outbid', `${L.title} ended at ${money(s.price)}.`, `/itm/${L.id}`, { toast: !quiet });
        scheduleSecondChance(L, { price: s.price, highBidder: s.highBidder, reserveMet: s.reserveMet, myMax: Math.max(s.myMax, ...a.bids.map((b) => b.max)) });
      }
      continue;
    }
    const notified = a.notified ?? {};
    if (s.myStatus === 'outbid') {
      const key = `outbid:${a.bids.length}`;
      if (!notified[key]) {
        useGame.setState((g) => {
          const x = g.auctions.find((y) => y.listingId === a.listingId)!;
          x.notified = { ...(x.notified ?? {}), [key]: true };
        });
        notify('outbid', `You’ve been outbid — now ${money(s.price)}`, `${L.title}. Bid again before it ends!`, `/itm/${L.id}`, { toast: !quiet });
      }
    }
    if (L.end - now < 60_000 && !notified.ending) {
      useGame.setState((g) => {
        const x = g.auctions.find((y) => y.listingId === a.listingId)!;
        x.notified = { ...(x.notified ?? {}), ending: true };
      });
      notify('ending', s.myStatus === 'winning' ? '⏱ Ending soon — you’re winning' : '⏱ Ending soon — you’re outbid', L.title, `/itm/${L.id}`, { toast: !quiet });
    }
  }
}

/* ───────────────────────── offers the player made ───────────────────────── */

function processOffers(now: number): void {
  const st = useGame.getState();
  for (const o of st.offers) {
    if (o.status === 'countered' && o.expiresAt && now >= o.expiresAt) {
      useGame.setState((g) => {
        g.offers.find((y) => y.id === o.id)!.status = 'expired';
      });
      continue;
    }
    if (o.status !== 'pending' || now < o.respondAt) continue;
    const L = getListing(o.listingId);
    const b = getBot(o.sellerId);
    if (!L || !b || isUserListing(L) || !isActive(L, now)) {
      useGame.setState((g) => {
        g.offers.find((y) => y.id === o.id)!.status = 'expired';
      });
      notify('offer', 'Offer expired', `${L?.title ?? 'The item'} is no longer available.`, '/my/bids', { toast: false });
      continue;
    }
    const r = new Rng(hashInts(WORLD_SEED, hashStr(o.id), b.idx));
    const ratio = o.amount / L.price;
    let kind: 'accept' | 'decline' | 'counter' | 'insulted';
    let counter = 0;
    const floor = L.floor;
    if (o.amount >= floor || (b.personality === 'impatient' && o.amount >= floor * 0.95)) kind = 'accept';
    else if (ratio < 0.5) kind = b.personality === 'premium' || b.personality === 'collector' ? 'insulted' : r.chance(0.5) ? 'insulted' : 'decline';
    else if (o.round >= 3) kind = 'decline';
    else {
      kind = 'counter';
      const mid = (o.amount + L.price) / 2;
      counter = Math.max(floor, Math.round(mid));
      if (counter >= L.price) counter = Math.round(Math.max(floor, L.price * 0.97));
      if (counter <= o.amount) kind = 'accept';
    }
    const reply = offerResponseText(b, kind, kind === 'counter' ? counter : o.amount, o.round);
    useGame.setState((g) => {
      const x = g.offers.find((y) => y.id === o.id)!;
      x.reply = reply;
      if (kind === 'accept') {
        x.status = 'accepted';
        g.stats.offersAccepted += 1;
      } else if (kind === 'counter') {
        x.status = 'countered';
        x.counter = counter;
        x.expiresAt = now + 20 * MIN;
      } else x.status = 'declined';
    });
    if (kind === 'accept') {
      reserveForMe(L);
      addToCart(L, { price: o.amount, reason: 'offer' });
      notify('offer', `✅ Offer accepted: ${money(o.amount)}`, `${b.handle}: “${reply}” — it’s in your cart, pay to complete.`, '/cart');
    } else if (kind === 'counter') {
      notify('offer', `Counteroffer: ${money(counter)}`, `${b.handle}: “${reply}”`, `/itm/${L.id}`);
    } else {
      notify('offer', 'Offer declined', `${b.handle}: “${reply}”`, `/itm/${L.id}`);
    }
  }
}

/* ───────────────────────── message replies ───────────────────────── */

function processThreads(now: number): void {
  const st = useGame.getState();
  for (const th of st.threads) {
    if (!th.pendingReplies.length || th.pendingReplies[0].at > now) continue;
    const due = th.pendingReplies.filter((p) => p.at <= now);
    const b = getBot(th.botId);
    if (!b) continue;
    const L = th.listingId ? getListing(th.listingId) : null;
    const replies = due.map((p, i) => botReply({ bot: b, listing: L, item: L ? getItem(L.itemId) : null, text: p.text, seq: th.messages.length + i }));
    useGame.setState((g) => {
      const x = g.threads.find((y) => y.id === th.id)!;
      x.pendingReplies = x.pendingReplies.filter((p) => p.at > now);
      for (const text of replies) {
        g.counters.id += 1;
        x.messages.push({ id: `m${g.counters.id}`, from: b.id, text, t: now });
        x.unread += 1;
      }
      x.lastAt = now;
      x.typingUntil = x.pendingReplies[0]?.at;
      g.threads.sort((a2, b2) => b2.lastAt - a2.lastAt);
    });
    const last = replies[replies.length - 1];
    notify('message', `${b.handle} replied`, last.length > 90 ? last.slice(0, 88) + '…' : last, `/my/messages/${th.id}`);
  }
}

/* ───────────────────────── watchlist ───────────────────────── */

function processWatchlist(now: number): void {
  const st = useGame.getState();
  const bidding = new Set(st.auctions.map((a) => a.listingId));
  for (const w of st.watchlist.slice(0, 200)) {
    const L = getListing(w.listingId);
    if (!L || isUserListing(L) || !isActive(L, now)) continue;
    // the seller cut the price
    const was = w.lastPrice ?? w.priceAtAdd;
    if (L.format === 'bin' && L.price < was - 0.005) {
      useGame.setState((g) => {
        const x = g.watchlist.find((y) => y.listingId === w.listingId);
        if (x) x.lastPrice = L.price;
      });
      notify('price_drop', `📉 Price drop: ${money(was)} → ${money(L.price)}`, `${L.title} (${Math.round((1 - L.price / was) * 100)}% less) on your watchlist`, `/itm/${L.id}`);
    }
    if (!w.notifiedEnding && L.end - now < 2 * MIN && L.end - now > 0 && !bidding.has(L.id)) {
      useGame.setState((g) => {
        const x = g.watchlist.find((y) => y.listingId === w.listingId);
        if (x) x.notifiedEnding = true;
      });
      notify('ending', '⏱ A watched item is ending soon', `${L.title} · ${money(currentPrice(L, now))}`, `/itm/${L.id}`);
    }
    // bot sellers sometimes send an "offer to watchers"
    // (not on items already on sale: a discount on top of a Daily Deal would undercut the market)
    if (!w.notifiedDrop && L.format === 'bin' && L.acceptsOffers && !isSaleEvent(L)) {
      const r = new Rng(hashInts(WORLD_SEED, hashStr(L.id), 0x0ff2));
      const after = w.addedAt + r.float(1, 5) * MIN;
      if (now < after) continue;
      const sends = r.chance(0.35);
      const pct = r.pick([0.05, 0.08, 0.1, 0.12, 0.15]);
      useGame.setState((g) => {
        const x = g.watchlist.find((y) => y.listingId === w.listingId);
        if (x) x.notifiedDrop = true;
      });
      if (!sends) continue;
      // sellers know what these sell for: they won't go under ~90% of the going rate all-in
      const going = fairValue(getItem(L.itemId), L.condition, now) * 0.9 - L.shipping;
      const price = Math.max(L.floor, going, Math.round(L.price * (1 - pct) * 100) / 100);
      if (price >= L.price * 0.98) continue;
      const b = getBot(L.sellerId)!;
      useGame.setState((g) => {
        g.counters.id += 1;
        g.offers.unshift({
          id: `o${g.counters.id}`,
          listingId: L.id,
          sellerId: L.sellerId,
          amount: price,
          message: '',
          status: 'countered',
          counter: price,
          round: 0,
          createdAt: now,
          respondAt: now,
          expiresAt: now + 15 * MIN,
          reply: 'Thanks for watching! Here’s a special price just for you.',
        });
      });
      notify(
        'price_drop',
        `💸 ${b.handle} sent you an offer: ${Math.round((1 - price / L.price) * 100)}% off`,
        `${L.title} — now ${money(price)} (was ${money(L.price)}). Expires in 15 min.`,
        `/itm/${L.id}`,
      );
    }
  }
}

/* ───────────────────────── Scam Spotter reports ───────────────────────── */

function processReports(now: number): void {
  const st = useGame.getState();
  for (const rep of st.reports) {
    if (rep.outcome !== 'pending' || now < rep.decideAt) continue;
    const L = getListing(rep.listingId);
    if (!L) {
      useGame.setState((g) => {
        g.reports.find((y) => y.listingId === rep.listingId)!.outcome = 'no_violation';
      });
      continue;
    }
    const seller = getBot(L.sellerId);
    const scam = !!L.truth.scam || seller?.personality === 'scammer';
    useGame.setState((g) => {
      const x = g.reports.find((y) => y.listingId === rep.listingId)!;
      x.outcome = scam ? 'scam_confirmed' : 'no_violation';
      if (scam) g.stats.scamsReported += 1;
      else g.stats.falseReports += 1;
    });
    if (scam) {
      if (!useGame.getState().purchases.some((p) => p.listingId === L.id)) reserveForMe(L);
      notify('system', '🛡️ Report confirmed: listing removed', `Thanks! “${L.title}” broke our rules and was taken down. Your report helped keep BotBay safe.`, '/my/stats');
    } else {
      notify('system', 'Report reviewed: no violation found', `“${L.title}” appears to follow our policies.`, `/itm/${L.id}`, { toast: false });
    }
  }
}

export { offerResponseText };

/** Run every subsystem once at `now` (used by tests and the time-warp control). */
export function stepAll(now = simNow()): void {
  const { ended, started } = world().tick(now);
  recordEnded(ended, now);
  checkSavedSearches(started, now);
  processAuctions(now, false);
  processOffers(now);
  processThreads(now);
  processWatchlist(now);
  processPurchases(now);
  processReports(now);
  processGrading(now);
  processStore(now);
  processPlans(now);
  processMyListings(now);
  processSales(now);
  processBotOffers(now);
  processCases(now);
  checkAchievements();
  useClock.setState({ now, activeCount: world().activeCount(now) });
}
