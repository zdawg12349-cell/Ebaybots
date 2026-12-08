import { getItem, CONDITION_LABEL, CONDITION_HELP } from '../catalog';
import type { Condition } from '../catalog/types';
import { getBot } from '../bots/botGen';
import { distanceKm } from '../bots/locations';
import { MIN, DAY, round2 } from '../pricing/market';
import { planShipment, postageCost } from '../shipping/shipping';
import { freightOnly } from '../shipping/delivery';
import { insurancePremium, rollTransit, transitOdds, type TransitOdds } from '../shipping/transit';
import { useGame, simNow, addLedger, notify, toast, money, nextId, gameSalt } from '../store/game';
import type { SellForm, FeedbackEntry, InventoryItem } from '../store/types';
import type { UserListing, Truth } from '../sim/types';
import { ME } from '../sim/auction';
import { botMessage } from '../sim/actions';
import { sellingLimits } from '../economy/economy';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { feedbackComment } from '../bots/templates';
import { createSale } from '../bots/brain';
import { CHARITY_PCTS, charityById } from './charity';
import { judgeAnswer, type AnswerJudgement } from '../bots/answers';
import { alertFollowers } from './store';
import { settleEndedCoupons } from './coupons';

export const AUCTION_DURATIONS = [3, 5, 10, 15, 30, 60, 180, 1440]; // sim-minutes
export const BIN_DURATION_DAYS = 30;
/** like the real tool: relist an unsold item automatically, up to 8 times */
export const RELIST_TIMES = [0, 1, 2, 3, 5, 8];
export const RELIST_DROPS = [0, 5, 10, 15];

export function emptySellForm(): SellForm {
  return {
    photoIds: [],
    title: '',
    itemId: null,
    categoryId: '',
    condition: '',
    description: '',
    specifics: [],
    format: 'bin',
    price: '',
    acceptOffers: true,
    autoAccept: '',
    autoDecline: '',
    startPrice: '',
    reserve: '',
    buyNow: '',
    autoRelist: 0,
    relistDrop: 0,
    relistFloor: '',
    durationMin: 10,
    freeShipping: true,
    shippingCost: '',
    handlingMin: 2,
    returns: '30d',
    promote: false,
    promoRate: 4,
    invId: null,
  };
}

/** An honest description from what the player knows about the item (its true condition and what's missing). */
export function writeDescription(f: SellForm, inv?: InventoryItem): string {
  if (f.itemId === null) return '';
  const item = getItem(f.itemId);
  const c = (f.condition || 'USED') as Condition;
  const lines = [
    `${item.name}.`,
    `Condition: ${CONDITION_LABEL[c]}. ${CONDITION_HELP[c]}`,
    inv?.missing.length ? `Please note: does not include ${inv.missing.join(', ')}.` : 'Everything shown in the photos is included.',
    inv?.broken || c === 'PARTS' ? 'Sold as-is for parts or repair: it does not work.' : c === 'NEW_IN_BOX' ? 'Factory sealed.' : 'Tested and working.',
    `Ships within ${f.handlingMin} minute${f.handlingMin === 1 ? '' : 's'} with tracking. ${f.returns === '30d' ? '30-day returns accepted.' : 'No returns, so please ask any questions before buying.'}`,
  ];
  return lines.join('\n\n');
}

export type SellErrors = Partial<Record<keyof SellForm | 'limits', string>>;

function num(s: string): number {
  const v = Number(String(s).replace(/[$,\s]/g, ''));
  return Number.isFinite(v) ? v : NaN;
}

export function validateSellForm(f: SellForm): SellErrors {
  const e: SellErrors = {};
  if (f.itemId === null) e.itemId = 'Pick the matching product so buyers can find it';
  if (f.title.trim().length < 6) e.title = 'Add a descriptive title (at least 6 characters)';
  if (f.title.length > 80) e.title = 'Titles can be up to 80 characters';
  if (!f.condition) e.condition = 'Choose a condition';
  if (f.description.trim().length < 10) e.description = 'Write a short description (at least 10 characters)';
  if (f.format === 'bin') {
    const p = num(f.price);
    if (!(p >= 0.99)) e.price = 'Enter a price of at least $0.99';
    if (p > 250000) e.price = 'That’s above the maximum price';
    if (f.acceptOffers) {
      const aa = f.autoAccept ? num(f.autoAccept) : 0;
      const ad = f.autoDecline ? num(f.autoDecline) : 0;
      if (f.autoAccept && !(aa > 0 && aa < p)) e.autoAccept = 'Auto-accept must be below your price';
      if (f.autoDecline && !(ad > 0 && ad < p)) e.autoDecline = 'Auto-decline must be below your price';
      if (aa && ad && ad >= aa) e.autoDecline = 'Auto-decline must be lower than auto-accept';
    }
  } else {
    const sp = num(f.startPrice);
    if (!(sp >= 0.99)) e.startPrice = 'Starting bid must be at least $0.99';
    if (f.reserve) {
      const rv = num(f.reserve);
      if (!(rv > sp)) e.reserve = 'Reserve must be higher than the starting bid';
    }
    if (f.buyNow) {
      // like the real rule: Buy It Now on an auction must be at least 30% over the starting bid
      const bn = num(f.buyNow);
      const min = Math.ceil(sp * 1.3 * 100) / 100;
      if (!(bn >= min)) e.buyNow = `Buy It Now must be at least 30% above the starting bid (${money(min)} or more)`;
      else if (f.reserve && !(bn > num(f.reserve))) e.buyNow = 'Buy It Now must be higher than your reserve';
      else if (bn > 250000) e.buyNow = 'That’s above the maximum price';
    }
    if (!AUCTION_DURATIONS.includes(f.durationMin)) e.durationMin = 'Pick a duration';
  }
  if (f.autoRelist) {
    if (!RELIST_TIMES.includes(f.autoRelist)) e.autoRelist = 'Pick how many times to relist';
    if (!RELIST_DROPS.includes(f.relistDrop ?? 0)) e.relistDrop = 'Pick a price drop';
    if (f.relistDrop && f.relistFloor?.trim()) {
      const fl = num(f.relistFloor);
      const base = f.format === 'bin' ? num(f.price) : num(f.startPrice);
      if (!(fl >= 0.99)) e.relistFloor = 'Enter a lowest price of at least $0.99';
      else if (!(fl < base)) e.relistFloor = `The lowest price must be below your ${f.format === 'bin' ? 'price' : 'starting bid'}`;
    }
  }
  if (f.charityId) {
    if (!charityById(f.charityId)) e.charityId = 'Pick a charity';
    else if (!CHARITY_PCTS.includes(f.charityPct ?? 0)) e.charityId = 'Pick how much to donate';
  }
  if (!f.freeShipping) {
    const sc = num(f.shippingCost);
    if (!(sc >= 0) || f.shippingCost.trim() === '') e.shippingCost = 'Enter a shipping cost (or choose free shipping)';
  }
  const lim = sellingLimits();
  const st = useGame.getState();
  const active = st.listings.filter((l) => l.status === 'active');
  const activeValue = active.reduce((a, l) => a + l.price, 0);
  const thisPrice = f.format === 'bin' ? num(f.price) : num(f.startPrice);
  if (active.length >= lim.items) e.limits = `New-seller limit reached: up to ${lim.items} active listings. Sell a few items to raise your limits.`;
  else if (activeValue + (thisPrice || 0) > lim.amount) e.limits = `This would exceed your selling limit of ${money(lim.amount)} in active listings.`;
  return e;
}

/**
 * Can this inventory item be listed right now? Only something the player still owns, that
 * isn't already listed, sold, or on its way back in a return.
 */
export function listableBlocker(invId: string | null | undefined): string | null {
  if (!invId) return 'Pick an item from your inventory to sell.';
  const st = useGame.getState();
  const inv = st.inventory.find((i) => i.id === invId);
  if (!inv) return 'That item is no longer in your inventory.';
  if (inv.soldAt || st.sales.some((x) => x.invId === invId && x.status !== 'cancelled' && x.status !== 'returned')) return 'You’ve already sold this item.';
  if (st.listings.some((l) => l.invId === invId && l.status === 'active')) return 'This item is already listed.';
  if (inv.grading) return 'This item is at the grader.';
  const p = inv.purchaseId ? st.purchases.find((x) => x.id === inv.purchaseId) : undefined;
  if (p && (p.decision === 'return_open' || p.decision === 'returned' || p.decision === 'refunded')) return 'This item has a return open, so it can’t be listed.';
  return null;
}

function truthFor(f: SellForm): Truth {
  const inv = f.invId ? useGame.getState().inventory.find((i) => i.id === f.invId) : null;
  if (inv) return { condition: inv.condition, scam: inv.scam, missing: [...inv.missing], mistaken: false, wrongItemId: inv.wrongItemId, broken: inv.broken };
  const c = f.condition as Condition;
  return { condition: c, scam: null, missing: [], mistaken: false, wrongItemId: null, broken: c === 'PARTS' };
}

export function createListing(f: SellForm, draftId?: string): { ok: boolean; id?: string; errors?: SellErrors } {
  const errors = validateSellForm(f);
  const blocked = listableBlocker(f.invId);
  if (blocked) errors.limits = blocked;
  // a graded item's condition is printed on its case
  const graded = f.invId ? useGame.getState().inventory.find((i) => i.id === f.invId && i.grade?.authentic) : undefined;
  if (graded && f.condition !== graded.condition) errors.condition = `This item is graded: its condition is ${CONDITION_LABEL[graded.condition]}.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  const now = simNow();
  const item = getItem(f.itemId!);
  const isBin = f.format === 'bin';
  const price = round2(isBin ? num(f.price) : num(f.startPrice));
  let id = '';
  const r = new Rng(hashInts(WORLD_SEED, Math.floor(now), hashStr(f.title)));
  useGame.setState((s) => {
    s.counters.listing += 1;
    id = `u${s.counters.listing}`;
    const L: UserListing = {
      id,
      kind: 'user',
      slot: -1,
      gen: 0,
      itemId: item.id,
      sellerId: ME,
      title: f.title.trim(),
      condition: f.condition as Condition,
      format: f.format,
      acceptsOffers: isBin && f.acceptOffers,
      price,
      wasPrice: 0,
      reserve: !isBin && f.reserve ? round2(num(f.reserve)) : 0,
      buyNow: !isBin && f.buyNow ? round2(num(f.buyNow)) : 0,
      shipping: f.freeShipping ? 0 : round2(num(f.shippingCost)),
      speed: 'standard',
      handlingMin: f.handlingMin,
      returns: f.returns,
      start: now,
      end: isBin ? now + BIN_DURATION_DAYS * DAY : now + f.durationMin * MIN,
      photos: f.photoIds.length,
      stockPhoto: f.photoIds.length === 0,
      promoted: false,
      promoRate: 0,
      refurbished: false,
      watchersBase: 0,
      viewsBase: 0,
      truth: truthFor(f),
      disclosed: [],
      soldAt: null,
      soldPrice: 0,
      floor: isBin && f.autoDecline ? round2(num(f.autoDecline)) : 0,
      descSeed: r.int(0, 2 ** 30),
      bidSeed: r.int(0, 2 ** 30),
      vague: f.description.trim().length < 40,
      status: 'active',
      description: f.description.trim(),
      specifics: f.specifics.filter(([k, v]) => k.trim() && v.trim()),
      photoIds: [...f.photoIds],
      autoAccept: isBin && f.acceptOffers && f.autoAccept ? round2(num(f.autoAccept)) : 0,
      autoDecline: isBin && f.acceptOffers && f.autoDecline ? round2(num(f.autoDecline)) : 0,
      invId: f.invId,
      views: 0,
      watchers: 0,
      watcherIds: [],
      createdAt: now,
      durationMin: isBin ? BIN_DURATION_DAYS * 1440 : f.durationMin,
      soldTo: null,
      bids: [],
      categoryId: f.categoryId || item.categoryId,
      lastBotCheck: now,
      priceHistory: [{ t: now, price }],
      closet: !f.invId,
      ...(f.autoRelist ? { relist: { left: f.autoRelist, dropPct: f.relistDrop ?? 0, floor: f.relistDrop && f.relistFloor?.trim() ? round2(num(f.relistFloor)) : 0.99, done: 0 } } : {}),
      ...(f.charityId && charityById(f.charityId) && f.charityPct ? { charity: { id: f.charityId, pct: f.charityPct } } : {}),
      ...(graded?.grade ? { grade: { score: graded.grade.score, cert: graded.grade.cert } } : {}),
    };
    s.listings.unshift(L);
    if (f.invId) {
      const inv = s.inventory.find((i) => i.id === f.invId);
      if (inv) inv.listingId = id;
    }
    if (draftId) s.drafts = s.drafts.filter((d) => d.id !== draftId);
  });
  // store followers hear about it
  alertFollowers(id);
  return { ok: true, id };
}

/**
 * Automatic relist: a listing that ended unsold goes back up as a fresh listing (same photos,
 * title, description and settings) with the price lowered by the chosen step, never below the
 * lowest price. Like relisting by hand it starts over with no views, watchers or promotion,
 * and it still has to fit the selling limits and the item must still be the player's to sell.
 * Returns the new listing's id, or why it didn't relist.
 */
export function autoRelist(id: string, t: number): { id?: string; reason?: string } {
  const st = useGame.getState();
  const L = st.listings.find((l) => l.id === id);
  const rl = L?.relist;
  if (!L || !rl || rl.left <= 0 || L.status !== 'unsold' || L.relistedAs) return { reason: 'off' };
  if (L.invId) {
    const blocked = listableBlocker(L.invId);
    if (blocked) return { reason: blocked };
  }
  const price = round2(Math.max(rl.floor, Math.min(L.price, L.price * (1 - rl.dropPct / 100))));
  const lim = sellingLimits();
  const active = st.listings.filter((l) => l.status === 'active');
  if (active.length >= lim.items || active.reduce((a, l) => a + l.price, 0) + price > lim.amount) return { reason: 'This would go over your selling limits.' };
  const r = new Rng(hashInts(WORLD_SEED, Math.floor(t), hashStr(L.id), 0x7e1));
  let nid = '';
  useGame.setState((s) => {
    s.counters.listing += 1;
    nid = `u${s.counters.listing}`;
    const old = s.listings.find((l) => l.id === id)!;
    const N: UserListing = {
      ...JSON.parse(JSON.stringify(old)),
      id: nid,
      status: 'active',
      price,
      start: t,
      end: t + old.durationMin * MIN,
      createdAt: t,
      lastBotCheck: t,
      priceHistory: [{ t, price }],
      descSeed: r.int(0, 2 ** 30),
      bidSeed: r.int(0, 2 ** 30),
      bids: [],
      views: 0,
      watchers: 0,
      watcherIds: [],
      soldTo: null,
      soldAt: null,
      soldPrice: 0,
      promoted: false,
      promoRate: 0,
      autoAccept: old.autoAccept < price ? old.autoAccept : 0,
      autoDecline: old.autoDecline < price ? old.autoDecline : 0,
      floor: old.floor < price ? old.floor : 0,
      relist: { ...rl, left: rl.left - 1, done: rl.done + 1 },
    };
    delete N.sim;
    delete N.promo;
    delete N.pendingBuyers;
    delete N.watcherOffer;
    delete N.relistedAs;
    s.listings.unshift(N);
    old.relistedAs = nid;
    if (old.invId) {
      const inv = s.inventory.find((i) => i.id === old.invId);
      if (inv) inv.listingId = nid;
    }
  });
  return { id: nid };
}

/** Turn automatic relist off for a listing (it ends as normal if it doesn't sell). */
export function stopAutoRelist(id: string): void {
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id);
    if (x) delete x.relist;
  });
  toast('Automatic relist turned off', 'If it doesn’t sell, it will move to Unsold & ended.');
}

export function saveDraft(f: SellForm, draftId?: string): string {
  const now = simNow();
  const id = draftId ?? nextId('d');
  useGame.setState((s) => {
    const ex = s.drafts.find((d) => d.id === id);
    if (ex) {
      ex.data = JSON.parse(JSON.stringify(f));
      ex.updatedAt = now;
    } else s.drafts.unshift({ id, updatedAt: now, data: JSON.parse(JSON.stringify(f)) });
  });
  return id;
}

export function deleteDraft(id: string): void {
  useGame.setState((s) => {
    s.drafts = s.drafts.filter((d) => d.id !== id);
  });
}

export function endListing(id: string): { ok: boolean; error?: string } {
  const L = useGame.getState().listings.find((l) => l.id === id);
  if (!L || L.status !== 'active') return { ok: false, error: 'Listing is not active.' };
  if (L.format === 'auction' && L.bids.some((b) => b.t <= simNow())) return { ok: false, error: 'You can’t end an auction early once it has bids.' };
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id)!;
    x.status = 'ended';
    x.end = simNow();
    for (const o of s.botOffers) if (o.listingId === id && (o.status === 'pending' || o.status === 'countered')) o.status = 'expired';
    if (x.invId) {
      const inv = s.inventory.find((i) => i.id === x.invId);
      if (inv) inv.listingId = undefined;
    }
  });
  settleEndedCoupons();
  toast('Listing ended', L.title);
  return { ok: true };
}

export function revisePrice(id: string, newPrice: number): { ok: boolean; error?: string } {
  const L = useGame.getState().listings.find((l) => l.id === id);
  if (!L || L.status !== 'active' || L.format !== 'bin') return { ok: false, error: 'Only active Buy It Now listings can be revised.' };
  newPrice = round2(newPrice);
  if (!(newPrice >= 0.99)) return { ok: false, error: 'Enter a valid price.' };
  const now = simNow();
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id)!;
    x.price = newPrice;
    x.priceHistory.push({ t: now, price: newPrice });
    if (x.autoAccept >= newPrice) x.autoAccept = 0;
    if (x.autoDecline >= newPrice) x.autoDecline = 0;
  });
  return { ok: true };
}

export function sendOfferToWatchers(id: string, price: number): { ok: boolean; error?: string } {
  const now = simNow();
  const L = useGame.getState().listings.find((l) => l.id === id);
  if (!L || L.status !== 'active' || L.format !== 'bin') return { ok: false, error: 'Only active Buy It Now listings.' };
  if (!L.watcherIds.length) return { ok: false, error: 'No one is watching this item yet.' };
  if (L.watcherOffer && !L.watcherOffer.decided && L.watcherOffer.expiresAt > now) return { ok: false, error: 'You already have an offer out to watchers.' };
  price = round2(price);
  if (!(price < L.price)) return { ok: false, error: 'Your offer must be lower than the current price.' };
  if (price < L.price * 0.5) return { ok: false, error: 'That discount is too steep (max 50% off).' };
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id)!;
    x.watcherOffer = { price, sentAt: now, expiresAt: now + 20 * MIN, decided: false };
  });
  toast('Offer sent to watchers', `${L.watcherIds.length} watcher${L.watcherIds.length > 1 ? 's' : ''} received your offer of ${money(price)}.`, 'success');
  return { ok: true };
}

/* ───────────────────────── questions & offers from bots ───────────────────────── */

/**
 * Post a public answer to a bot's question. The bot reads it (how it comes across is decided
 * now, from what it says), replies within a minute ("looking into it"), then decides a few
 * minutes later: buy, make an offer, watch, bid, or pass.
 */
export function answerQuestion(qid: string, text: string): AnswerJudgement | null {
  const now = simNow();
  const st = useGame.getState();
  const q = st.questions.find((x) => x.id === qid);
  const answer = text.trim().slice(0, 600);
  if (!q || !answer || q.answer) return null;
  const L = st.listings.find((l) => l.id === q.listingId);
  const j = L ? judgeAnswer(q.text, answer, L) : null;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(q.id), gameSalt(), 0x5a1));
  const replyAt = now + r.float(15, 50) * 1000;
  const decideAt = replyAt + r.float(1, 4) * MIN;
  useGame.setState((s) => {
    const x = s.questions.find((y) => y.id === qid)!;
    x.answer = answer;
    x.answeredAt = now;
    if (j)
      x.reaction = {
        kind: j.kind,
        why: j.why,
        quick: now - q.t <= 10 * MIN,
        replyAt,
        decideAt,
        ...(j.price !== undefined ? { price: j.price } : {}),
        ...(j.invitesOffer ? { invitesOffer: true } : {}),
        ...(j.firm ? { firm: true } : {}),
      };
  });
  return j;
}

export function acceptBotOffer(id: string): { ok: boolean; error?: string } {
  const st = useGame.getState();
  const o = st.botOffers.find((x) => x.id === id);
  if (!o || (o.status !== 'pending' && o.status !== 'countered')) return { ok: false, error: 'This offer is no longer available.' };
  const L = st.listings.find((l) => l.id === o.listingId);
  if (!L || L.status !== 'active') return { ok: false, error: 'Listing is no longer active.' };
  useGame.setState((s) => {
    const x = s.botOffers.find((y) => y.id === id)!;
    x.status = 'accepted';
  });
  createSale(L.id, o.botId, o.amount, 'offer', simNow());
  return { ok: true };
}

export function declineBotOffer(id: string): void {
  useGame.setState((s) => {
    const o = s.botOffers.find((x) => x.id === id);
    if (o && (o.status === 'pending' || o.status === 'countered')) o.status = 'declined';
  });
}

export function counterBotOffer(id: string, amount: number): { ok: boolean; error?: string } {
  const st = useGame.getState();
  const o = st.botOffers.find((x) => x.id === id);
  if (!o || o.status !== 'pending') return { ok: false, error: 'This offer can’t be countered.' };
  const L = st.listings.find((l) => l.id === o.listingId);
  if (!L) return { ok: false, error: 'Listing not found.' };
  amount = round2(amount);
  if (!(amount > o.amount)) return { ok: false, error: 'Your counteroffer must be higher than their offer.' };
  if (amount > L.price) return { ok: false, error: 'Your counteroffer can’t be above your listing price.' };
  const b = getBot(o.botId);
  const now = simNow();
  useGame.setState((s) => {
    const x = s.botOffers.find((y) => y.id === id)!;
    x.status = 'countered';
    x.counter = amount;
    x.respondAt = now + Math.max(5000, (b?.replyMins ?? 1) * 0.4 * MIN);
    x.expiresAt = now + 30 * MIN;
  });
  return { ok: true };
}

/* ───────────────────────── shipping my sales ───────────────────────── */

export function labelCostFor(saleId: string): number {
  const st = useGame.getState();
  const sale = st.sales.find((x) => x.id === saleId);
  if (!sale) return 0;
  const item = getItem(sale.itemId);
  return postageCost(item, distanceKm(sale.from, sale.to));
}

/** The odds of this parcel going missing or arriving damaged (they decide its insurance premium). */
export function saleTransitOdds(saleId: string): TransitOdds {
  const sale = useGame.getState().sales.find((x) => x.id === saleId);
  if (!sale) return { lost: 0, damaged: 0 };
  const item = getItem(sale.itemId);
  return transitOdds(item, { intl: getBot(sale.buyerId)?.city.cc !== 'US', freight: freightOnly(item) });
}

/** Shipping insurance for this sale: covers the price and shipping the buyer paid. */
export function insuranceFor(saleId: string): number {
  const sale = useGame.getState().sales.find((x) => x.id === saleId);
  return sale ? insurancePremium(sale.price + sale.shipping, saleTransitOdds(saleId)) : 0;
}

/**
 * Buy the label and hand the parcel over. `at` is when it ships: auto-ship ships the moment the bot
 * paid, even if that was during a time skip or while you were away (never later than now).
 */
export function shipSale(saleId: string, opts: { insure?: boolean; at?: number } = {}): { ok: boolean; error?: string } {
  const now = Math.min(simNow(), opts.at ?? Infinity);
  const st = useGame.getState();
  const sale = st.sales.find((x) => x.id === saleId);
  if (!sale || sale.status !== 'awaiting_shipment') return { ok: false, error: 'This order can’t be shipped.' };
  const L = st.listings.find((l) => l.id === sale.listingId);
  const item = getItem(sale.itemId);
  const label = labelCostFor(saleId);
  const insure = opts.insure ?? !!st.settings.autoInsure;
  const premium = insure ? insuranceFor(saleId) : 0;
  // what happens on the way is settled now, from a hash the player can't see
  const transit = rollTransit(saleTransitOdds(saleId), hashStr(sale.id), gameSalt(), 0x5a1e);
  const plan = planShipment({
    seed: sale.id,
    placedAt: now,
    handlingMin: 0,
    speed: L?.speed ?? 'standard',
    item,
    from: sale.from,
    to: sale.to,
    auth: false,
  });
  const late = now > sale.shipBy;
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === saleId)!;
    x.status = 'shipped';
    x.shippedAt = now;
    x.deliverAt = plan.timeline.delivered;
    x.carrier = plan.carrier;
    x.tracking = plan.tracking;
    x.label = label;
    if (premium > 0) x.insured = premium;
    if (transit) x.transit = transit;
    if (late) {
      x.late = true;
      s.stats.lateShipments += 1;
    }
  });
  addLedger('label', -label, `Shipping label · ${sale.title}`, sale.id);
  if (premium > 0) addLedger('insurance', -premium, `Shipping insurance · ${sale.title}`, sale.id);
  toast('Label printed & shipped', `${plan.carrier} · tracking ${plan.tracking}${premium > 0 ? ` · insured for ${money(sale.price + sale.shipping)}` : ''}`, 'success');
  return { ok: true };
}

export function leaveBuyerFeedback(saleId: string): void {
  const st = useGame.getState();
  const sale = st.sales.find((x) => x.id === saleId);
  if (!sale || sale.feedbackLeft) return;
  const now = simNow();
  if (st.feedback.some((f) => f.id === `fbme_${saleId}`)) return;
  const fb: FeedbackEntry = {
    id: `fbme_${saleId}`,
    saleId,
    t: now,
    from: ME,
    to: sale.buyerId,
    role: 'buyer',
    rating: 'positive',
    comment: feedbackComment('positive', 'buyer', hashStr(sale.id)),
    title: sale.title,
    price: sale.price,
  };
  useGame.setState((s) => {
    s.feedback.unshift(fb);
    const x = s.sales.find((y) => y.id === saleId)!;
    x.feedbackLeft = true;
  });
  toast('Feedback left', 'Thanks for keeping the community friendly.', 'success');
}

export function conditionSummary(c: Condition): string {
  return CONDITION_LABEL[c];
}

/** Bot buyer says hi after paying. */
export function buyerPaidMessage(botId: string, title: string, seed: number): void {
  const r = new Rng(hashInts(WORLD_SEED, seed, gameSalt(), 0x9a1d));
  if (!r.chance(0.5)) return;
  botMessage(
    botId,
    r.pick(['Just paid! Looking forward to it.', 'Payment sent — please ship soon, thanks!', 'Paid. Excited for this one!', 'Hi! Paid already. Can you pack it well please?']),
    undefined,
    `Sold: ${title}`,
  );
}

export { notify };
