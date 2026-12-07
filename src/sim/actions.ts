import { getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import { useGame, simNow, nextId, notify, toast, money } from '../store/game';
import type { SearchFilters, Thread } from '../store/types';
import { MIN, DAY, round2 } from '../pricing/market';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { auctionFor, buyNowPrice, currentPrice, getListing, isActive, isUserListing, world } from './market';
import { minNextBid, ME } from './auction';
import type { Listing } from './types';
import { dealStock, isSaleEvent, DEAL_LIMIT, type DealStock } from '../pricing/deals';

/* ───────────────────────── browsing ───────────────────────── */

export function recordView(L: Listing): void {
  const t = simNow();
  useGame.setState((s) => {
    const i = s.viewed.findIndex((v) => v.listingId === L.id);
    if (i >= 0) s.viewed.splice(i, 1);
    s.viewed.unshift({ listingId: L.id, itemId: L.itemId, t });
    if (s.viewed.length > 60) s.viewed.length = 60;
  });
}

export function clearViewed(): void {
  useGame.setState((s) => {
    s.viewed = [];
  });
}

export function addRecentSearch(q: string): void {
  const v = q.trim();
  if (!v) return;
  useGame.setState((s) => {
    s.recentSearches = [v, ...s.recentSearches.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 10);
  });
}

export function clearRecentSearches(): void {
  useGame.setState((s) => {
    s.recentSearches = [];
  });
}

/* ───────────────────────── watchlist ───────────────────────── */

export function isWatching(id: string): boolean {
  return useGame.getState().watchlist.some((w) => w.listingId === id);
}

export function toggleWatch(L: Listing): boolean {
  const on = !isWatching(L.id);
  const t = simNow();
  useGame.setState((s) => {
    if (on) s.watchlist.unshift({ listingId: L.id, addedAt: t, priceAtAdd: currentPrice(L, t) });
    else s.watchlist = s.watchlist.filter((w) => w.listingId !== L.id);
  });
  toast(on ? 'Added to your Watchlist' : 'Removed from your Watchlist', on ? L.title : undefined, on ? 'success' : 'info', on ? '/my/watchlist' : undefined);
  return on;
}

/* ───────────────────────── cart ───────────────────────── */

export function inCart(id: string): boolean {
  return useGame.getState().cart.some((c) => c.listingId === id);
}

/** Accepted offers and won auctions must be paid within two days, or the seller moves on. */
export const PAY_WITHIN = 2 * DAY;

/** Drop accepted offers and won auctions that weren't paid in time. */
export function expireUnpaid(now: number): void {
  const st = useGame.getState();
  const late = st.cart.filter((c) => c.lockedPrice !== undefined && c.payBy !== undefined && now > c.payBy);
  if (!late.length) return;
  const ids = new Set(late.map((c) => c.listingId));
  useGame.setState((s) => {
    s.cart = s.cart.filter((c) => !ids.has(c.listingId));
    for (const o of s.offers) if (ids.has(o.listingId) && o.status === 'accepted') o.status = 'expired';
  });
  for (const c of late) {
    const L = getListing(c.listingId);
    notify(
      'system',
      'Unpaid item cancelled',
      `${L?.title ?? 'An item'}: the ${c.reason === 'auction' ? 'auction you won' : c.reason === 'buynow' ? 'item you chose to Buy It Now' : 'offer the seller accepted'} wasn’t paid within 2 days, so the seller cancelled it.`,
      '/cart',
    );
  }
}

/**
 * Take an auction's Buy It Now price. The auction ends for everyone else at once, and the
 * item waits in the cart at that price.
 */
export function buyAuctionNow(L: Listing): { ok: boolean; error?: string } {
  if (L.sellerId === ME) return { ok: false, error: 'You can’t buy your own listing.' };
  const p = buyNowPrice(L);
  if (p === null) return { ok: false, error: 'Buy It Now is gone: the auction has bids now.' };
  reserveForMe(L);
  return addToCart(L, { price: p, reason: 'buynow' });
}

/** How many units of this listing the player has bought (seller-run sales have several). */
export function myUnits(listingId: string): number {
  return useGame.getState().purchases.filter((p) => p.listingId === listingId).length;
}

/** Stock of a seller-run sale, counting what the player already bought; null for single items. */
export function stockOf(L: Listing, now = simNow()): DealStock | null {
  return isSaleEvent(L) ? dealStock(L, now, myUnits(L.id)) : null;
}

/** Why the player can't buy (another unit of) this listing right now, or null. */
export function buyBlocker(L: Listing, now = simNow()): string | null {
  const stock = stockOf(L, now);
  if (stock) {
    if (stock.left <= 0) return 'This deal is sold out.';
    if (stock.canBuy <= 0) return `Limit ${DEAL_LIMIT} per buyer: you’ve already bought ${stock.mine} of these.`;
    return null;
  }
  if (myUnits(L.id) > 0) return 'You already bought this item.';
  return null;
}

export function addToCart(L: Listing, lock?: { price: number; reason: 'offer' | 'auction' | 'buynow' }): { ok: boolean; error?: string } {
  if (L.sellerId === ME) return { ok: false, error: 'You can’t buy your own listing.' };
  if (!lock && !isActive(L)) return { ok: false, error: 'This listing has ended.' };
  if (!lock && L.format === 'auction') return { ok: false, error: 'Auctions can’t be added to the cart — place a bid instead.' };
  const blocked = lock ? null : buyBlocker(L);
  if (blocked) return { ok: false, error: blocked };
  const t = simNow();
  useGame.setState((s) => {
    const ex = s.cart.find((c) => c.listingId === L.id);
    if (ex) {
      if (lock) {
        ex.lockedPrice = lock.price;
        ex.reason = lock.reason;
        ex.payBy = t + PAY_WITHIN;
        ex.saved = false;
      }
      return;
    }
    s.cart.push({ listingId: L.id, addedAt: t, lockedPrice: lock?.price, reason: lock?.reason, payBy: lock ? t + PAY_WITHIN : undefined });
  });
  return { ok: true };
}

export function removeFromCart(id: string): void {
  useGame.setState((s) => {
    s.cart = s.cart.filter((c) => c.listingId !== id || c.lockedPrice !== undefined);
  });
}

export function toggleSaveForLater(id: string): void {
  useGame.setState((s) => {
    const c = s.cart.find((x) => x.listingId === id);
    if (c && c.lockedPrice === undefined) c.saved = !c.saved;
  });
}

export interface CartRow {
  listing: Listing;
  price: number;
  shipping: number;
  locked: boolean;
  available: boolean;
  saved: boolean;
  reason?: 'offer' | 'auction' | 'buynow';
  payBy?: number;
}

export function cartRows(): CartRow[] {
  const now = simNow();
  const rows: CartRow[] = [];
  for (const c of useGame.getState().cart) {
    const L = getListing(c.listingId);
    if (!L) continue;
    const locked = c.lockedPrice !== undefined;
    rows.push({
      listing: L,
      price: locked ? c.lockedPrice! : currentPrice(L, now),
      shipping: L.shipping,
      locked,
      available: locked || isActive(L, now),
      saved: !!c.saved,
      reason: c.reason,
      payBy: c.payBy,
    });
  }
  return rows;
}

/* ───────────────────────── auctions ───────────────────────── */

export function placeBid(L: Listing, max: number): { ok: boolean; error?: string; status?: 'winning' | 'outbid' } {
  const now = simNow();
  if (L.format !== 'auction') return { ok: false, error: 'Not an auction.' };
  if (L.sellerId === ME || isUserListing(L)) return { ok: false, error: 'You can’t bid on your own listing.' };
  if (!isActive(L, now)) return { ok: false, error: 'This auction has ended.' };
  const st = auctionFor(L, now);
  max = round2(max);
  if (st.highBidder === ME) {
    if (max <= st.myMax) return { ok: false, error: `Your new maximum must be more than your current max of ${money(st.myMax)}.` };
  } else if (max < minNextBid(st, L)) {
    return { ok: false, error: `Enter ${money(minNextBid(st, L))} or more.` };
  }
  if (max > useGame.getState().wallet * 4 + 500) return { ok: false, error: 'That bid is far beyond your balance — bids are binding!' };
  useGame.setState((s) => {
    let a = s.auctions.find((x) => x.listingId === L.id);
    if (!a) {
      a = { listingId: L.id, bids: [], notified: {} };
      s.auctions.unshift(a);
    }
    a.bids.push({ t: now, bidder: ME, max });
  });
  const after = auctionFor(L, now + 1);
  const status = after.highBidder === ME ? 'winning' : 'outbid';
  if (status === 'winning' && !isWatchingQuiet(L.id)) {
    useGame.setState((s) => {
      s.watchlist.unshift({ listingId: L.id, addedAt: now, priceAtAdd: after.price });
    });
  }
  return { ok: true, status };
}

function isWatchingQuiet(id: string): boolean {
  return useGame.getState().watchlist.some((w) => w.listingId === id);
}

/* ───────────────────────── offers (player → bot) ───────────────────────── */

export const MAX_OFFER_ROUNDS = 3;

export function offersOn(listingId: string) {
  return useGame.getState().offers.filter((o) => o.listingId === listingId);
}

export function offersLeft(listingId: string): number {
  return MAX_OFFER_ROUNDS - offersOn(listingId).filter((o) => o.round > 0 || o.status !== 'countered').length;
}

function replyDelay(botId: string, seq: number, scale = 1): number {
  const b = getBot(botId);
  const r = new Rng(hashInts(WORLD_SEED, hashStr(botId), seq, 0xde1));
  const base = (b?.replyMins ?? 1) * 0.35 * scale;
  return Math.max(4000, base * MIN * r.float(0.5, 1.4));
}

export function makeOffer(L: Listing, amount: number, message: string): { ok: boolean; error?: string } {
  const now = simNow();
  if (!L.acceptsOffers || L.format !== 'bin') return { ok: false, error: 'This seller isn’t accepting offers.' };
  if (isSaleEvent(L)) return { ok: false, error: 'This item is on sale, so the seller isn’t taking offers on it.' };
  if (!isActive(L, now)) return { ok: false, error: 'This listing has ended.' };
  if (L.sellerId === ME) return { ok: false, error: 'You can’t make an offer on your own listing.' };
  amount = round2(amount);
  if (!(amount > 0)) return { ok: false, error: 'Enter a valid amount.' };
  if (amount >= L.price) return { ok: false, error: `Your offer is at or above the Buy It Now price — just Buy It Now for ${money(L.price)}.` };
  const prior = offersOn(L.id);
  if (prior.some((o) => o.status === 'pending')) return { ok: false, error: 'You already have a pending offer on this item.' };
  if (offersLeft(L.id) <= 0) return { ok: false, error: 'You’ve used all your offers on this listing.' };
  const round = prior.length + 1;
  useGame.setState((s) => {
    for (const o of s.offers) if (o.listingId === L.id && o.status === 'countered') o.status = 'declined';
    s.counters.id += 1;
    s.offers.unshift({
      id: `o${s.counters.id}`,
      listingId: L.id,
      sellerId: L.sellerId,
      amount,
      message: message.trim().slice(0, 250),
      status: 'pending',
      round,
      createdAt: now,
      respondAt: now + replyDelay(L.sellerId, round, 1.6),
    });
  });
  return { ok: true };
}

export function acceptCounter(offerId: string): { ok: boolean; error?: string } {
  const s = useGame.getState();
  const o = s.offers.find((x) => x.id === offerId);
  if (!o || o.status !== 'countered' || o.counter === undefined) return { ok: false, error: 'This counteroffer is no longer available.' };
  const L = getListing(o.listingId);
  if (!L || !isActive(L)) {
    useGame.setState((st) => {
      const x = st.offers.find((y) => y.id === offerId);
      if (x) x.status = 'expired';
    });
    return { ok: false, error: 'Sorry — the item is no longer available.' };
  }
  useGame.setState((st) => {
    const x = st.offers.find((y) => y.id === offerId)!;
    x.status = 'accepted';
    x.amount = x.counter!;
    st.stats.offersAccepted += 1;
  });
  reserveForMe(L);
  addToCart(L, { price: o.counter, reason: 'offer' });
  toast('Counteroffer accepted', `${money(o.counter)} — it’s waiting in your cart.`, 'success', '/cart');
  return { ok: true };
}

export function declineCounter(offerId: string): void {
  useGame.setState((s) => {
    const o = s.offers.find((x) => x.id === offerId);
    if (o && o.status === 'countered') o.status = 'declined';
  });
}

export function withdrawOffer(offerId: string): void {
  useGame.setState((s) => {
    const o = s.offers.find((x) => x.id === offerId);
    if (o && o.status === 'pending') o.status = 'withdrawn';
  });
}

/** Take a bot listing off the market for the player (accepted offer, won auction, purchase). */
export function reserveForMe(L: Listing): void {
  if (isUserListing(L)) return;
  world().removed.add(L.id);
  useGame.setState((s) => {
    if (!s.taken.includes(L.id)) s.taken.push(L.id);
    if (s.taken.length > 5000) s.taken.splice(0, s.taken.length - 5000);
  });
}

/* ───────────────────────── messages ───────────────────────── */

export function threadWith(botId: string, listingId?: string): Thread | undefined {
  return useGame.getState().threads.find((t) => t.botId === botId && (t.listingId ?? '') === (listingId ?? ''));
}

export function sendMessage(botId: string, text: string, listingId?: string, opts: { subject?: string; noReply?: boolean } = {}): string {
  const now = simNow();
  const msg = text.trim().slice(0, 1000);
  let threadId = threadWith(botId, listingId)?.id;
  const L = listingId ? getListing(listingId) : null;
  useGame.setState((s) => {
    s.counters.id += 1;
    let th = threadId ? s.threads.find((t) => t.id === threadId) : undefined;
    if (!th) {
      threadId = `t${s.counters.id}`;
      th = {
        id: threadId,
        botId,
        listingId,
        subject: opts.subject ?? (L ? L.title : 'Message'),
        messages: [],
        unread: 0,
        lastAt: now,
        pendingReplies: [],
      };
      s.threads.unshift(th);
    }
    th.messages.push({ id: `m${s.counters.id}`, from: ME, text: msg, t: now });
    th.lastAt = now;
    if (!opts.noReply) {
      const seq = th.messages.length;
      const delay = replyDelay(botId, seq);
      th.pendingReplies.push({ at: now + delay, text: msg });
      th.typingUntil = now + delay;
    }
    // bring to top
    s.threads.sort((a, b) => b.lastAt - a.lastAt);
  });
  return threadId!;
}

/** A bot writes to the player (no reply expected). */
export function botMessage(botId: string, text: string, listingId?: string, subject?: string, opts: { notify?: boolean } = {}): string {
  const now = simNow();
  let threadId = threadWith(botId, listingId)?.id;
  const L = listingId ? getListing(listingId) : null;
  useGame.setState((s) => {
    s.counters.id += 1;
    let th = threadId ? s.threads.find((t) => t.id === threadId) : undefined;
    if (!th) {
      threadId = `t${s.counters.id}`;
      th = { id: threadId, botId, listingId, subject: subject ?? (L ? L.title : 'Message'), messages: [], unread: 0, lastAt: now, pendingReplies: [] };
      s.threads.unshift(th);
    }
    th.messages.push({ id: `m${s.counters.id}`, from: botId, text, t: now });
    th.unread += 1;
    th.lastAt = now;
    s.threads.sort((a, b) => b.lastAt - a.lastAt);
  });
  if (opts.notify !== false) {
    const b = getBot(botId);
    notify('message', `New message from ${b?.handle ?? 'a member'}`, text.length > 90 ? text.slice(0, 88) + '…' : text, `/my/messages/${threadId}`);
  }
  return threadId!;
}

export function markThreadRead(id: string): void {
  useGame.setState((s) => {
    const t = s.threads.find((x) => x.id === id);
    if (t && t.unread) t.unread = 0;
  });
}

/* ───────────────────────── inspection screenshots ───────────────────────── */

export const MAX_SHOTS = 6;

/** Remember a screenshot from the 3D inspection on its purchase. Returns the id of a screenshot that fell off the end, if any. */
export function addInspectionShot(purchaseId: string, photoId: string): string | null {
  let dropped: string | null = null;
  useGame.setState((s) => {
    const p = s.purchases.find((x) => x.id === purchaseId);
    if (!p) return;
    p.shots = [...(p.shots ?? []), photoId];
    if (p.shots.length > MAX_SHOTS) dropped = p.shots.shift() ?? null;
  });
  return dropped;
}

export function deleteThread(id: string): void {
  useGame.setState((s) => {
    s.threads = s.threads.filter((t) => t.id !== id);
  });
}

/* ───────────────────────── reporting a listing (Scam Spotter) ───────────────────────── */

export function hasReported(id: string): boolean {
  return useGame.getState().reports.some((r) => r.listingId === id);
}

export function reportListing(L: Listing, reason: string): { ok: boolean; error?: string } {
  if (hasReported(L.id)) return { ok: false, error: 'You already reported this listing.' };
  if (L.sellerId === ME) return { ok: false, error: 'That’s your own listing.' };
  const now = simNow();
  const reps = useGame.getState().reports;
  if (reps.filter((x) => x.outcome === 'pending').length >= 5) return { ok: false, error: 'You have 5 reports waiting for review. Please wait for those first.' };
  const recentFalse = reps.filter((x) => x.outcome === 'no_violation' && now - x.t < DAY).length;
  if (recentFalse >= 3) return { ok: false, error: 'Several of your recent reports found no problem, so reporting is paused for a day.' };
  const r = new Rng(hashInts(WORLD_SEED, hashStr(L.id), 0x2e9));
  useGame.setState((s) => {
    s.reports.unshift({ listingId: L.id, t: now, reason, outcome: 'pending', decideAt: now + r.float(0.6, 1.8) * MIN });
  });
  toast('Thanks for reporting', 'Our Trust & Safety bots will review this listing shortly.', 'success');
  return { ok: true };
}

/* ───────────────────────── saved searches / sellers ───────────────────────── */

export function saveSearch(filters: SearchFilters, name?: string, notifyOn = true): string {
  const now = simNow();
  const id = nextId('ss');
  const label = name?.trim() || describeFilters(filters);
  useGame.setState((s) => {
    s.savedSearches.unshift({ id, name: label, filters: JSON.parse(JSON.stringify(filters)), createdAt: now, notify: notifyOn, newIds: [], lastSeen: now });
  });
  toast('Search saved', notifyOn ? `We’ll let you know when new “${label}” listings appear.` : label, 'success', '/my/saved');
  return id;
}

export function describeFilters(f: SearchFilters): string {
  const parts: string[] = [];
  if (f.q) parts.push(f.q);
  if (f.cat) parts.push(`in ${f.cat}`);
  if (f.maxPrice !== undefined) parts.push(`under $${f.maxPrice}`);
  return parts.join(' ') || 'All listings';
}

export function deleteSavedSearch(id: string): void {
  useGame.setState((s) => {
    s.savedSearches = s.savedSearches.filter((x) => x.id !== id);
  });
}

export function toggleSavedSearchNotify(id: string): void {
  useGame.setState((s) => {
    const x = s.savedSearches.find((y) => y.id === id);
    if (x) x.notify = !x.notify;
  });
}

export function markSavedSearchSeen(id: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const x = s.savedSearches.find((y) => y.id === id);
    if (x) {
      x.newIds = [];
      x.lastSeen = now;
    }
  });
}

export function isSavedSeller(id: string): boolean {
  return useGame.getState().savedSellers.includes(id);
}

export function toggleSaveSeller(id: string): void {
  const on = !isSavedSeller(id);
  useGame.setState((s) => {
    if (on) s.savedSellers.unshift(id);
    else s.savedSellers = s.savedSellers.filter((x) => x !== id);
  });
  toast(on ? 'Seller saved' : 'Seller removed', undefined, on ? 'success' : 'info');
}

/* ───────────────────────── notifications ───────────────────────── */

export function markAllNotificationsRead(): void {
  useGame.setState((s) => {
    for (const n of s.notifications) n.read = true;
  });
}

export function markNotificationRead(id: string): void {
  useGame.setState((s) => {
    const n = s.notifications.find((x) => x.id === id);
    if (n) n.read = true;
  });
}

export function clearNotifications(): void {
  useGame.setState((s) => {
    s.notifications = [];
  });
}

/** Item "about" helper used by listing pages. */
export function listingItem(L: Listing) {
  return getItem(L.itemId);
}
