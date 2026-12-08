import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll } from 'vitest';
import { useGame, simNow, warp, addLedger, refundPurchaseMoney } from '../store/game';
import { getItem, getCatalog } from '../catalog';
import { getBots } from '../bots/botGen';
import { MIN, round2, fairValue } from '../pricing/market';
import { pickListings } from '../search/query';
import { getListing, world } from './market';
import { stepAll } from './engine';
import { buyBlocker } from './actions';
import { computeTotals, placeOrder } from '../checkout/checkout';
import { priceOrder } from '../checkout/pricing';
import { CHARITIES, CHECKOUT_DONATION_PCTS, checkoutDonation, totalDonated } from '../sell/charity';
import { offerThresholds, setListingAutoOffers, setOfferRules } from '../sell/offerRules';
import { buyerPrice, couponOff, couponText, couponVisible, fitCouponText, stripCouponText } from '../pricing/coupons';
import { addCouponToTitle, createCoupon, removeCoupon, settleEndedCoupons } from '../sell/coupons';
import { MAX_FOLLOWER_VISITS, STORE_FEE, STORE_FVF_DISCOUNT, STORE_PERIOD, openStore, processStore, setAutoRenew, setFeatured, storeBySlug, storeRequirements } from '../sell/store';
import { FVF_RATE, fvfDiscountFor, fvfLabel } from '../economy/economy';
import { instantBlocker, instantOffer, instantSell } from '../sell/instantSell';
import { LATE_FEE, PAY4_CAP, payLaterAvailable, payLaterBlocker, payLaterLimit, payLaterOverdue, payLaterOwed, payLaterSchedule, payOff, processPlans, shiftPlans } from '../checkout/payLater';
import { GRADE_TIME, canGradeCategory, gradeBlocker, gradeMult, gradeOdds, gradingFee, inventoryValue, processGrading, rawValue, rollGrade, sendForGrading } from '../sell/grading';
import { answerClaims, judgeAnswer, questionTopic, type AnswerListing } from '../bots/answers';
import { askerMood, botOffer, createSale, processMyListings, saleProblem, valuationFor } from '../bots/brain';
import { Rng } from '../lib/rng';
import { answerQuestion, createListing, endListing, listableBlocker } from '../sell/sell';
import { sellFormFromInventory } from '../inventory/inventory';
import type { Address, InventoryItem, StoreTheme } from '../store/types';
import type { Listing, UserListing } from './types';

beforeAll(() => {
  useGame.setState((s) => {
    s.wallet = 250_000;
    s.settings.autoShip = false;
  });
});

let seq = 0;
function addInventory(over: Partial<InventoryItem> = {}): InventoryItem {
  const L = pickListings((x) => x.format === 'bin' && x.price > 40 && x.price < 300 && !getItem(x.itemId).authEligible, 1, 4100 + seq)[0];
  const inv: InventoryItem = {
    id: `f4-inv-${++seq}`,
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

function myListing(over: Record<string, unknown> = {}, inv = addInventory()): UserListing {
  const f = sellFormFromInventory(inv);
  f.format = 'bin';
  f.description = 'In the condition shown. Ships fast with tracking, packed carefully.';
  Object.assign(f, over);
  const r = createListing(f);
  expect(r.errors ?? {}).toEqual({});
  return useGame.getState().listings.find((l) => l.id === r.id)!;
}

const listingNow = (id: string) => useGame.getState().listings.find((l) => l.id === id)!;
const questionNow = (id: string) => useGame.getState().questions.find((q) => q.id === id)!;

/** A bot asks a question on the player's listing. */
function ask(L: UserListing, text: string, botIdx = 0): string {
  const b = getBots().filter((x) => x.personality === 'honest' || x.personality === 'collector')[botIdx + seq];
  const id = `f4-q-${++seq}`;
  useGame.setState((s) => {
    s.questions.unshift({ id, listingId: L.id, botId: b.id, text, t: simNow() });
  });
  return id;
}

/** Let the sim run past the bot's reply, then past its decision. */
function letBotsRead(qid: string): void {
  const re = questionNow(qid).reaction!;
  warp(re.replyAt - simNow() + 1000);
  processMyListings(simNow());
  warp(re.decideAt - simNow() + 1000);
  processMyListings(simNow());
}

const SHOP: AnswerListing = { title: 'Wireless Headphones', description: 'Used, works well.', condition: 'USED', price: 80, acceptsOffers: true, format: 'bin' };

describe('answers to buyer questions: how bots read them', () => {
  it('knows what a question is about', () => {
    expect(questionTopic('Does it come with the charger?')).toBe('included');
    expect(questionTopic('Is the disc drive working?')).toBe('works');
    expect(questionTopic('Would you take $55 cash?')).toBe('lowball');
    expect(questionTopic('Would you take a bit less?')).toBe('price');
    expect(questionTopic('Any scratches on the screen?')).toBe('condition');
    expect(questionTopic('Can you ship today?')).toBe('shipping');
  });

  it('a clear answer is helpful, a short one okay, "see photos" vague, an insult rude', () => {
    expect(judgeAnswer('Does it come with the charger?', 'Yes, it comes with the original charger and cable.', SHOP).kind).toBe('helpful');
    expect(judgeAnswer('Does it come with the charger?', 'Yes', SHOP).kind).toBe('ok');
    expect(judgeAnswer('Does it come with the charger?', 'see photos', SHOP).kind).toBe('vague');
    expect(judgeAnswer('Does it come with the charger?', 'Have a nice day', SHOP).kind).toBe('vague');
    expect(judgeAnswer('Does it come with the charger?', 'Stupid question, read the listing', SHOP).kind).toBe('rude');
  });

  it('an answer that contradicts the listing makes the bot suspicious', () => {
    expect(judgeAnswer('Is the disc drive working?', 'Yes it works perfectly', { ...SHOP, condition: 'PARTS' }).kind).toBe('confusing');
    expect(judgeAnswer('Any scratches?', 'Brand new, never used', { ...SHOP, condition: 'FAIR' }).kind).toBe('confusing');
  });

  it('reads prices: the seller’s own number, a yes to the bot’s number, firm, or an invitation', () => {
    const own = judgeAnswer('Would you take a bit less?', 'I can do $60 for you.', SHOP);
    expect(own.price).toBe(60);
    const yes = judgeAnswer('Would you take $55 cash?', 'Sure, deal!', SHOP);
    expect(yes.acceptsAsk).toBe(true);
    expect(yes.price).toBe(55);
    expect(judgeAnswer('Would you take $55 cash?', 'No sorry, the price is firm.', SHOP)).toMatchObject({ firm: true });
    expect(judgeAnswer('What’s your lowest?', 'Make me an offer!', SHOP).invitesOffer).toBe(true);
    // a "price" at or above the listing price isn't a discount
    expect(judgeAnswer('Would you take a bit less?', 'Lowest is $80.', SHOP).price).toBeUndefined();
  });

  it('picks up promises about the item, but not denials', () => {
    expect(answerClaims('Yes it works great')).toContain('working');
    expect(answerClaims('It doesn’t work, sold for parts')).not.toContain('working');
    expect(answerClaims('It is not brand new')).not.toContain('new');
    expect(answerClaims('No scratches at all, flawless')).toContain('flawless');
    expect(answerClaims('It’s a replica, not authentic')).not.toContain('authentic');
  });
});

describe('answers to buyer questions: what bots do next', () => {
  it('the bot replies "looking into it", then decides; a sale or offer goes through the normal flow', () => {
    const L = myListing();
    const qid = ask(L, 'Does it come with the charger?');
    const j = answerQuestion(qid, 'Yes, it comes with everything shown in the photos, charger included.');
    expect(j?.kind).toBe('helpful');
    const re0 = questionNow(qid).reaction!;
    expect(re0.replied).toBeFalsy();
    expect(re0.replyAt).toBeGreaterThan(simNow());
    expect(re0.decideAt).toBeGreaterThan(re0.replyAt);

    warp(re0.replyAt - simNow() + 1000);
    processMyListings(simNow());
    const q1 = questionNow(qid);
    expect(q1.reaction!.replied).toBe(true);
    expect(q1.reaction!.reply).toMatch(/looking into it|checking my budget/i);
    const thread = useGame.getState().threads.find((t) => t.id === q1.threadId)!;
    expect(thread.messages.at(-1)!.text).toBe(q1.reaction!.reply);
    expect(useGame.getState().notifications.some((n) => n.title.includes('replied to your answer'))).toBe(true);
    // a helpful (and quick) answer makes them keener than a stranger
    expect(askerMood(L.id, q1.botId)).toBeGreaterThan(1);

    warp(q1.reaction!.decideAt - simNow() + 1000);
    processMyListings(simNow());
    const q2 = questionNow(qid);
    expect(['bought', 'offer', 'watching', 'passed']).toContain(q2.reaction!.outcome);
    if (q2.reaction!.outcome === 'bought') expect(useGame.getState().sales.find((s) => s.listingId === L.id)?.buyerId).toBe(q2.botId);
    if (q2.reaction!.outcome === 'offer') expect(useGame.getState().botOffers.some((o) => o.listingId === L.id && o.botId === q2.botId)).toBe(true);
  });

  it('a price in the answer becomes an offer at that price', () => {
    const L = myListing({ acceptOffers: true });
    const offerAt = Math.floor(listingNow(L.id).price * 0.6);
    const qid = ask(L, 'Would you take a bit less?');
    answerQuestion(qid, `I can do $${offerAt} for you.`);
    letBotsRead(qid);
    const q = questionNow(qid);
    expect(q.reaction!.outcome).toBe('offer');
    const o = useGame.getState().botOffers.find((x) => x.listingId === L.id && x.botId === q.botId)!;
    expect(o.amount).toBe(offerAt);
    expect(o.status).toBe('pending');
  });

  it('with offers off, the bot asks for the lower price and buys if the player drops it', () => {
    const L = myListing({ acceptOffers: false });
    const want = Math.floor(listingNow(L.id).price * 0.6);
    const qid = ask(L, 'Would you take a bit less?');
    answerQuestion(qid, `I could do $${want}.`);
    letBotsRead(qid);
    const q = questionNow(qid);
    expect(q.reaction!.outcome).toBe('watching');
    expect(q.reaction!.wantsAt).toBe(want);
    useGame.setState((s) => {
      s.listings.find((l) => l.id === L.id)!.price = want;
    });
    warp(30_000);
    processMyListings(simNow());
    expect(listingNow(L.id).status).toBe('sold');
    expect(useGame.getState().sales.find((s) => s.listingId === L.id)).toMatchObject({ buyerId: q.botId, price: want });
  });

  it('a rude answer loses the buyer for good: they stop watching and never buy this listing', () => {
    const L = myListing();
    const qid = ask(L, 'Any flaws not shown in the photos?');
    const botId = questionNow(qid).botId;
    useGame.setState((s) => {
      const x = s.listings.find((l) => l.id === L.id)!;
      x.watcherIds.push(botId);
      x.watchers = x.watcherIds.length;
    });
    answerQuestion(qid, 'Stop asking dumb questions, just buy it');
    warp(questionNow(qid).reaction!.replyAt - simNow() + 1000);
    processMyListings(simNow());
    const q = questionNow(qid);
    expect(q.reaction).toMatchObject({ kind: 'rude', replied: true, outcome: 'passed' });
    expect(askerMood(L.id, botId)).toBe(0);
    expect(listingNow(L.id).watcherIds).not.toContain(botId);
  });

  it('other shoppers read the Q&A: helpful answers help a little, rude ones hurt', () => {
    const A = myListing();
    const B = myListing({}, addInventory({ itemId: A.itemId, condition: A.condition }));
    const base = valuationFor(listingNow(A.id), simNow()).value;
    expect(valuationFor(listingNow(B.id), simNow()).value).toBeCloseTo(base, 1);
    answerQuestion(ask(A, 'Can you ship today?'), 'Yes, I ship within minutes of payment with tracking.');
    answerQuestion(ask(B, 'Can you ship today?'), 'Go away, idiot.');
    const va = valuationFor(listingNow(A.id), simNow());
    const vb = valuationFor(listingNow(B.id), simNow());
    expect(va.value).toBeGreaterThan(base);
    expect(va.value).toBeLessThanOrEqual(base * 1.031);
    expect(vb.value).toBeLessThan(base);
  });

  it('lying in an answer counts against you when the item arrives', () => {
    // a broken item, disclosed as sold as-is in the description...
    const inv = addInventory({ broken: true, condition: 'FAIR' });
    const honest = myListing({ description: 'Sold as-is. Ships fast, packed carefully.' }, inv);
    const s1 = createSale(honest.id, getBots()[5].id, honest.price, 'bin', simNow())!;
    expect(saleProblem(useGame.getState().sales.find((s) => s.id === s1)!).kind).toBeNull();
    // ...but the seller told a buyer it works
    const inv2 = addInventory({ broken: true, condition: 'FAIR' });
    const liar = myListing({ description: 'Sold as-is. Ships fast, packed carefully.' }, inv2);
    answerQuestion(ask(liar, 'Is it working?'), 'Yes, it works great, fully tested.');
    const s2 = createSale(liar.id, getBots()[6].id, liar.price, 'bin', simNow() + 1000)!;
    expect(saleProblem(useGame.getState().sales.find((s) => s.id === s2)!).kind).toBe('broken');
    // and "no scratches" on a worn item is a condition claim
    const inv3 = addInventory({ condition: 'FAIR' });
    const worn = myListing({}, inv3);
    answerQuestion(ask(worn, 'Any scratches?'), 'No scratches at all, it looks great.');
    const s3 = createSale(worn.id, getBots()[7].id, worn.price, 'bin', simNow() + 1000)!;
    expect(saleProblem(useGame.getState().sales.find((s) => s.id === s3)!).kind).toBe('condition');
  });

  it('answers on a listing that already sold get a polite "it’s gone"', () => {
    const L = myListing();
    const qid = ask(L, 'Is this still available?');
    createSale(L.id, getBots()[9].id, L.price, 'bin', simNow());
    answerQuestion(qid, 'Yes, still available!');
    warp(MIN * 6);
    processMyListings(simNow());
    expect(questionNow(qid).reaction!.outcome).toBe('gone');
  });
});

/* ───────────────────────── checkout donations ───────────────────────── */

const ADDRESS: Address = { first: 'Test', last: 'Buyer', email: 'test@example.com', street: '1 Test Street', city: 'Chicago', region: 'IL', zip: '60601', country: 'United States' };
const line = (L: Listing) => ({ listingId: L.id, price: L.price, shipping: L.shipping });
const wallet = () => useGame.getState().wallet;
let pick = 0;
/** A bot listing to buy (fresh each call, so nothing is bought twice). */
function botListing(pred: (L: Listing) => boolean = () => true): Listing {
  for (;;) {
    const L = pickListings((x) => x.format === 'bin' && x.price > 15 && x.price < 400 && !getItem(x.itemId).authEligible && !buyBlocker(x, simNow()) && pred(x), 1, 9000 + ++pick)[0];
    if (L && !useGame.getState().purchases.some((p) => p.listingId === L.id)) return L;
  }
}

describe('give to charity at checkout', () => {
  it('offers 10%, 15%, 20%, 25%, 50%, 75% and 100% of the order total, on top of it', () => {
    expect(CHECKOUT_DONATION_PCTS).toEqual([0.1, 0.15, 0.2, 0.25, 0.5, 0.75, 1]);
    expect(checkoutDonation(100, CHARITIES[0].id, 0.1)).toBe(10);
    expect(checkoutDonation(100, CHARITIES[0].id, 0.75)).toBe(75);
    expect(checkoutDonation(100, CHARITIES[0].id, 1)).toBe(100);
    // no charity, no share, or a share that isn't offered: nothing
    expect(checkoutDonation(100, undefined, 0.1)).toBe(0);
    expect(checkoutDonation(100, 'not-a-charity', 0.1)).toBe(0);
    expect(checkoutDonation(100, CHARITIES[0].id, 0.33)).toBe(0);
  });

  it('the donation is charged with the order and recorded as a donation, not a purchase', () => {
    const L = botListing();
    const give = { charityId: CHARITIES[1].id, pct: 0.25 };
    const t = computeTotals([line(L)], false, {}, give);
    expect(t.donation).toBeCloseTo(round2(t.total * 0.25), 2);
    expect(t.charge).toBeCloseTo(round2(t.total + t.donation), 2);
    const w0 = wallet();
    const given0 = totalDonated();
    const r = placeOrder([line(L)], ADDRESS, '4242', false, {}, give);
    expect(r.ok).toBe(true);
    expect(round2(w0 - wallet())).toBeCloseTo(t.charge, 2);
    const order = useGame.getState().orders.find((o) => o.id === r.orderId)!;
    expect(order.donation).toEqual({ charity: give.charityId, pct: 0.25, amount: t.donation });
    const ledger = useGame.getState().ledger.filter((e) => e.ref === r.orderId);
    expect(ledger.find((e) => e.type === 'donation')!.amount).toBeCloseTo(-t.donation, 2);
    expect(ledger.find((e) => e.type === 'purchase')!.amount).toBeCloseTo(-t.total, 2);
    expect(totalDonated()).toBeCloseTo(round2(given0 + t.donation), 2);
    // the purchase itself is only the item: a refund can never return the donation
    const p = useGame.getState().purchases.find((x) => x.orderId === r.orderId)!;
    expect(round2(p.price + p.shipping)).toBeCloseTo(t.total, 2);
  });

  it('100% doubles what the order costs, and you can’t give money you don’t have', () => {
    const L = botListing();
    const give = { charityId: CHARITIES[2].id, pct: 1 };
    const t = computeTotals([line(L)], false, {}, give);
    expect(t.donation).toBeCloseTo(t.total, 2);
    const keep = wallet();
    useGame.setState((s) => {
      s.wallet = round2(t.total + t.donation / 2);
    });
    const r = placeOrder([line(L)], ADDRESS, '4242', false, {}, give);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Insufficient/);
    useGame.setState((s) => {
      s.wallet = keep;
    });
  });
});

/* ───────────────────────── price cuts and watchlist alerts ───────────────────────── */

describe('sellers cut prices, and the watchlist tells you', () => {
  it('a price cut is a real discount but never below ~90% of the going rate', () => {
    const cuts = pickListings((x) => !!x.drop, 300, 77);
    expect(cuts.length).toBeGreaterThan(20);
    for (const L of cuts) {
      const d = L.drop!;
      expect(L.format).toBe('bin');
      expect(d.price).toBeLessThan(d.from * 0.97);
      expect(d.price).toBeGreaterThanOrEqual(L.floor - 0.01);
      expect(d.price + L.shipping).toBeGreaterThanOrEqual(fairValue(getItem(L.itemId), L.condition, L.start) * 0.9 - 0.01);
      expect(L.coupon).toBeUndefined();
      expect(L.wasPrice).toBe(0);
    }
  });

  it('when a watched listing’s price is cut, you get a “Price drop” alert once', () => {
    const now = simNow();
    const L = pickListings((x) => !!x.drop && x.soldAt === null && x.drop.at > now && x.drop.at - now < 20 * MIN && x.price !== x.drop.price, 1, 5)[0];
    expect(L).toBeTruthy();
    const from = L.price;
    useGame.setState((s) => {
      s.watchlist.unshift({ listingId: L.id, addedAt: now, priceAtAdd: from });
    });
    const alerts = () => useGame.getState().notifications.filter((n) => n.type === 'price_drop' && n.link === `/itm/${L.id}`).length;
    warp(L.drop!.at - simNow() + 1000);
    stepAll(simNow());
    expect(getListing(L.id)!.price).toBe(L.drop!.price);
    expect(alerts()).toBe(1);
    expect(useGame.getState().watchlist.find((w) => w.listingId === L.id)!.lastPrice).toBe(L.drop!.price);
    stepAll(simNow());
    expect(alerts()).toBe(1);
  });
});

/* ───────────────────────── offer rules ───────────────────────── */

describe('automatic answers to offers', () => {
  it('the store rule is a share of the price; a listing’s own amount wins; decline never overlaps accept', () => {
    expect(setOfferRules(90, 60).ok).toBe(true);
    expect(offerThresholds({ price: 100, autoAccept: 0, autoDecline: 0 })).toMatchObject({ accept: 90, decline: 60, acceptFrom: 'store' });
    expect(offerThresholds({ price: 100, autoAccept: 80, autoDecline: 0 })).toMatchObject({ accept: 80, decline: 60, acceptFrom: 'listing' });
    expect(offerThresholds({ price: 100, autoAccept: 50, autoDecline: 0 }).decline).toBe(0);
    expect(setOfferRules(70, 75).ok).toBe(false);
    expect(setOfferRules(33, 0).ok).toBe(false);
    expect(setOfferRules(0, 0).ok).toBe(true);
  });

  it('an offer at or above the auto-accept amount sells; one below auto-decline never reaches you', () => {
    const offer = (L: UserListing, amount: number, botIdx: number) => botOffer(listingNow(L.id), getBots()[botIdx], amount * 2, simNow(), new Rng(botIdx), { amount, message: 'test' });
    // this listing's own auto-accept amount
    const A = myListing({ acceptOffers: true });
    const p = listingNow(A.id).price;
    expect(setListingAutoOffers(A.id, round2(p * 0.8), 0).ok).toBe(true);
    expect(offer(A, Math.floor(p * 0.7), 20)).toBe(false);
    expect(useGame.getState().botOffers.find((o) => o.listingId === A.id)).toMatchObject({ status: 'pending', amount: Math.floor(p * 0.7) });
    expect(offer(A, Math.ceil(p * 0.85), 21)).toBe(true);
    expect(listingNow(A.id).status).toBe('sold');
    expect(useGame.getState().sales.find((s) => s.listingId === A.id)).toMatchObject({ via: 'offer', price: Math.ceil(p * 0.85), buyerId: getBots()[21].id });
    expect(useGame.getState().notifications.some((n) => n.title.startsWith('Offer auto-accepted'))).toBe(true);

    // the store-wide rule: decline offers under 70% of the price
    setOfferRules(0, 70);
    const B = myListing({ acceptOffers: true });
    const q = listingNow(B.id).price;
    expect(offer(B, Math.floor(q * 0.6), 22)).toBe(false);
    expect(useGame.getState().botOffers.some((o) => o.listingId === B.id)).toBe(false);
    expect(useGame.getState().notifications.some((n) => n.title.startsWith('Offer auto-declined') && n.body.includes(listingNow(B.id).title))).toBe(true);
    // and the store-wide auto-accept, as a share of the price
    setOfferRules(90, 70);
    expect(offer(B, Math.ceil(q * 0.92), 23)).toBe(true);
    expect(listingNow(B.id).status).toBe('sold');
    setOfferRules(0, 0);
  });

  it('a listing’s own amounts must make sense', () => {
    const L = myListing({ acceptOffers: true });
    const p = listingNow(L.id).price;
    expect(setListingAutoOffers(L.id, p, 0).ok).toBe(false);
    expect(setListingAutoOffers(L.id, p * 0.8, p * 0.9).ok).toBe(false);
    expect(setListingAutoOffers(L.id, round2(p * 0.9), round2(p * 0.6)).ok).toBe(true);
    expect(listingNow(L.id)).toMatchObject({ autoAccept: round2(p * 0.9), autoDecline: round2(p * 0.6) });
  });
});

/* ───────────────────────── coupons ───────────────────────── */

const couponLedger = (id: string) =>
  round2(
    useGame
      .getState()
      .ledger.filter((e) => e.type === 'coupon' && e.ref === id)
      .reduce((a, e) => a + e.amount, 0),
  );

describe('coupon codes in other sellers’ titles', () => {
  it('some sellers put a code in the title; it’s a small saving, never under ~90% of the going rate', () => {
    const withCode = pickListings((x) => !!x.coupon, 300, 31);
    expect(withCode.length).toBeGreaterThan(20);
    for (const L of withCode) {
      const c = L.coupon!;
      expect(L.format).toBe('bin');
      expect(L.title).toContain(couponText(c.code, c.off, 'code'));
      expect(L.title.length).toBeLessThanOrEqual(80);
      expect(couponVisible(L)).toBe(true);
      expect(c.off).toBeGreaterThanOrEqual(1);
      expect(c.off).toBeLessThanOrEqual(Math.max(1, Math.round(L.price * 0.1)));
      expect(L.price - c.off + L.shipping).toBeGreaterThanOrEqual(fairValue(getItem(L.itemId), L.condition, L.start) * 0.9 - 0.01);
      expect(L.drop).toBeUndefined();
    }
  });

  it('the code works at checkout on its own listing only, and the purchase records the lower price', () => {
    const L = botListing((x) => !!x.coupon);
    const other = botListing((x) => !x.coupon);
    const code = L.coupon!.code.toLowerCase();
    expect(couponOff(L, code)).toBe(L.coupon!.off);
    expect(couponOff(other, code)).toBe(0);
    const without = computeTotals([line(L), line(other)], false);
    const t = computeTotals([line(L), line(other)], false, {}, undefined, [code]);
    expect(t.couponSaved).toBe(L.coupon!.off);
    expect(t.total).toBeCloseTo(round2(without.total - L.coupon!.off), 2);
    const w0 = wallet();
    const r = placeOrder([line(L), line(other)], ADDRESS, '4242', false, {}, undefined, [code]);
    expect(r.ok).toBe(true);
    expect(round2(w0 - wallet())).toBeCloseTo(t.total, 2);
    const ps = useGame.getState().purchases.filter((p) => p.orderId === r.orderId);
    const pL = ps.find((p) => p.listingId === L.id)!;
    expect(pL.coupon).toEqual({ code: L.coupon!.code, saved: L.coupon!.off });
    expect(pL.price).toBeCloseTo(round2(L.price - L.coupon!.off), 2);
    expect(ps.find((p) => p.listingId === other.id)!.coupon).toBeUndefined();
    expect(useGame.getState().orders.find((o) => o.id === r.orderId)!.couponSaved).toBe(L.coupon!.off);
  });

  it('a code doesn’t stack with a volume discount on the same item', () => {
    const L = botListing((x) => !!x.coupon);
    const priced = priceOrder([line(L)], {}, [L.coupon!.code]);
    expect(priced.lines[0].coupon).toBeTruthy();
    expect(priced.lines[0].volume).toBeFalsy();
  });
});

describe('the player’s own coupons', () => {
  it('making one costs its amount; names are cleaned up; limits apply', () => {
    const L = myListing();
    const w0 = wallet();
    expect(createCoupon(L.id, 'save', round2(listingNow(L.id).price * 0.31)).ok).toBe(false);
    expect(createCoupon(L.id, 'ab', 5).ok).toBe(false);
    expect(createCoupon(L.id, 'save', 0.5).ok).toBe(false);
    expect(wallet()).toBe(w0);
    expect(createCoupon(L.id, 'save 5!', 5)).toEqual({ ok: true });
    expect(round2(w0 - wallet())).toBe(5);
    expect(listingNow(L.id).coupon).toMatchObject({ code: 'SAVE5', off: 5, paid: 5 });
    expect(couponLedger(L.id)).toBe(-5);
    // one at a time
    expect(createCoupon(L.id, 'MORE', 2).ok).toBe(false);
    // you need the money
    const M = myListing();
    const keep = wallet();
    useGame.setState((s) => {
      s.wallet = 3;
    });
    expect(createCoupon(M.id, 'TEN', 10).error).toMatch(/need/);
    useGame.setState((s) => {
      s.wallet = keep;
    });
  });

  it('“Auto add” puts “(Use coupon CODE for $X off)” at the end of the title, shortening it to fit', () => {
    const L = myListing({ title: 'Wireless headphones in great shape' });
    createCoupon(L.id, 'HELLO', 4);
    expect(couponVisible(listingNow(L.id))).toBe(false);
    expect(addCouponToTitle(L.id)).toEqual({ ok: true, shortened: false });
    expect(listingNow(L.id).title).toBe('Wireless headphones in great shape (Use coupon HELLO for $4 off)');
    expect(couponVisible(listingNow(L.id))).toBe(true);
    expect(buyerPrice(listingNow(L.id))).toBeCloseTo(round2(listingNow(L.id).price - 4), 2);
    // adding again doesn't repeat it
    addCouponToTitle(L.id);
    expect(listingNow(L.id).title.match(/Use coupon/g)!.length).toBe(1);

    const long = 'Vintage wireless over-ear headphones with case, charger, cable and extra ear pads';
    const fit = fitCouponText(long, couponText('THANKS12', 12.5));
    expect(fit.shortened).toBe(true);
    expect(fit.title.length).toBeLessThanOrEqual(80);
    expect(fit.title.endsWith('(Use coupon THANKS12 for $12.50 off)')).toBe(true);
    expect(stripCouponText(fit.title)).not.toMatch(/Use coupon/);
  });

  it('a buyer who uses it pays less, and the coupon money pays that discount: you pay for it once', () => {
    const L = myListing();
    createCoupon(L.id, 'GRAB6', 6);
    addCouponToTitle(L.id);
    const price = listingNow(L.id).price;
    const sid = createSale(L.id, getBots()[11].id, price, 'bin', simNow())!;
    const sale = useGame.getState().sales.find((s) => s.id === sid)!;
    expect(sale.price).toBeCloseTo(round2(price - 6), 2);
    expect(sale.coupon).toEqual({ code: 'GRAB6', off: 6 });
    // −6 when made, +6 when it paid the buyer's discount: the only cost is the lower sale price
    expect(couponLedger(L.id)).toBe(0);
    expect(listingNow(L.id).coupon!.used).toBe(true);
  });

  it('unused coupons come back: sold another way, removed, or the listing ended', () => {
    const viaOffer = myListing({ acceptOffers: true });
    createCoupon(viaOffer.id, 'SNAG3', 3);
    addCouponToTitle(viaOffer.id);
    const sid = createSale(viaOffer.id, getBots()[12].id, Math.floor(listingNow(viaOffer.id).price * 0.8), 'offer', simNow())!;
    expect(useGame.getState().sales.find((s) => s.id === sid)!.coupon).toBeUndefined();
    expect(couponLedger(viaOffer.id)).toBe(0);

    const hidden = myListing();
    createCoupon(hidden.id, 'QUIET', 3);
    const price = listingNow(hidden.id).price;
    const sid2 = createSale(hidden.id, getBots()[13].id, price, 'bin', simNow())!;
    // not in the title, so no buyer could see it: full price, money back
    expect(useGame.getState().sales.find((s) => s.id === sid2)!.price).toBe(price);
    expect(couponLedger(hidden.id)).toBe(0);

    const removed = myListing();
    createCoupon(removed.id, 'TAKE2', 2);
    addCouponToTitle(removed.id);
    expect(removeCoupon(removed.id).ok).toBe(true);
    expect(listingNow(removed.id).title).not.toMatch(/Use coupon/);
    expect(listingNow(removed.id).coupon).toBeUndefined();
    expect(couponLedger(removed.id)).toBe(0);

    const ended = myListing();
    createCoupon(ended.id, 'DEAL4', 4);
    expect(endListing(ended.id).ok).toBe(true);
    expect(couponLedger(ended.id)).toBe(0);
    // and the money only ever comes back once
    settleEndedCoupons();
    expect(couponLedger(ended.id)).toBe(0);
  });
});

/* ───────────────────────── grading ───────────────────────── */

describe('grading service', () => {
  const card = () => getCatalog().items.find((i) => i.categoryId === 'tcg-singles' && fairValue(i, 'NEW_IN_BOX', simNow()) > 150 && fairValue(i, 'NEW_IN_BOX', simNow()) < 450)!;
  const invNow = (id: string) => useGame.getState().inventory.find((i) => i.id === id)!;

  it('takes collectibles only, and not what’s listed or already graded', () => {
    const phone = addInventory();
    expect(canGradeCategory(phone.itemId)).toBe(false);
    expect(gradeBlocker(phone)).toMatch(/takes trading/);
    const c = addInventory({ itemId: card().id, condition: 'NEW_IN_BOX' });
    expect(gradeBlocker(c)).toBeNull();
    const listed = addInventory({ itemId: card().id, condition: 'NEW_IN_BOX' });
    myListing({}, listed);
    expect(gradeBlocker(invNow(listed.id))).toMatch(/already listed/);
  });

  it('costs a fee by value, takes time, blocks listing meanwhile, then comes back with a grade', () => {
    const c = addInventory({ itemId: card().id, condition: 'NEW_IN_BOX' });
    const raw = rawValue(c);
    const fee = gradingFee(raw, 'standard');
    expect(fee).toBe(raw < 100 ? 15 : raw < 500 ? 25 : 50);
    expect(gradingFee(raw, 'express')).toBe(fee * 2 + 10);
    const w0 = wallet();
    expect(sendForGrading(c.id, 'standard')).toMatchObject({ ok: true, fee });
    expect(round2(w0 - wallet())).toBe(fee);
    expect(useGame.getState().ledger.find((e) => e.type === 'grading' && e.ref === c.id)!.amount).toBe(-fee);
    expect(sendForGrading(c.id, 'standard').ok).toBe(false);
    expect(createListing(sellFormFromInventory(invNow(c.id))).errors?.limits).toMatch(/at the grader/);

    warp(GRADE_TIME.standard - 60_000);
    processGrading(simNow());
    expect(invNow(c.id).grade).toBeUndefined();
    warp(2 * 60_000);
    processGrading(simNow());
    const g = invNow(c.id).grade!;
    expect(g.authentic).toBe(true);
    expect(gradeOdds('NEW_IN_BOX').map(([s]) => s)).toContain(g.score);
    expect(g.cert).toMatch(/^\d{8}$/);
    expect(invNow(c.id).grading).toBeUndefined();
    expect(inventoryValue(invNow(c.id))).toBeCloseTo(round2(rawValue(c) * gradeMult(g.score, 'NEW_IN_BOX')), 1);
    expect(useGame.getState().notifications.some((n) => n.title.startsWith('🏅 Graded CBG'))).toBe(true);
  });

  it('the grade follows the true condition; broken or incomplete items can’t grade high; fakes come back ungraded', () => {
    for (const cond of ['NEW_IN_BOX', 'USED', 'PARTS'] as const) {
      const scores = gradeOdds(cond).map(([s]) => s);
      for (let k = 0; k < 6; k++) expect(scores).toContain(rollGrade(addInventory({ itemId: card().id, condition: cond })).score);
    }
    expect(rollGrade(addInventory({ itemId: card().id, condition: 'NEW_IN_BOX', broken: true })).score).toBeLessThanOrEqual(1.5);
    expect(rollGrade(addInventory({ itemId: card().id, condition: 'NEW_IN_BOX', missing: ['case'] })).score).toBeLessThanOrEqual(6);
    const fake = addInventory({ itemId: card().id, condition: 'NEW_IN_BOX', scam: 'knockoff' });
    const w0 = wallet();
    sendForGrading(fake.id, 'express');
    warp(GRADE_TIME.express + 1000);
    processGrading(simNow());
    expect(invNow(fake.id).grade).toMatchObject({ authentic: false, score: 0 });
    expect(wallet()).toBeLessThan(w0); // the fee isn't refunded
    expect(inventoryValue(invNow(fake.id))).toBeCloseTo(round2(rawValue(fake) * 0.1), 1);
  });

  it('a graded item lists with its grade and true condition, and buyers value it by the grade', () => {
    const c = addInventory({ itemId: card().id, condition: 'NEW_IN_BOX' });
    useGame.setState((s) => {
      s.inventory.find((i) => i.id === c.id)!.grade = { score: 10, authentic: true, cert: '12345678', gradedAt: simNow(), fee: 25 };
    });
    const f = sellFormFromInventory(invNow(c.id));
    expect(f.title.startsWith('CBG 10 ')).toBe(true);
    expect(f.title.length).toBeLessThanOrEqual(80);
    expect(f.specifics[0]).toEqual(['Graded', 'CBG 10 (Gem Mint)']);
    expect(f.description).toMatch(/certification #12345678/);
    // the condition is on the case
    expect(createListing({ ...f, condition: 'USED' }).errors?.condition).toMatch(/graded/);
    const L = myListing({ title: f.title, description: f.description, specifics: f.specifics, price: f.price }, invNow(c.id));
    expect(L.grade).toEqual({ score: 10, cert: '12345678' });
    const plain = myListing({}, addInventory({ itemId: c.itemId, condition: 'NEW_IN_BOX' }));
    const v = valuationFor(listingNow(L.id), simNow());
    expect(v.factors.some((x) => x.label === 'Graded CBG 10')).toBe(true);
    expect(v.value).toBeGreaterThan(valuationFor(listingNow(plain.id), simNow()).value * 1.25);
  });

  it('is not a money machine: on average the extra value barely covers the fee and the selling fees', () => {
    for (const cond of ['NEW_IN_BOX', 'NEW_OTHER', 'LIKE_NEW', 'USED', 'FAIR', 'PARTS'] as const) {
      const odds = gradeOdds(cond);
      const total = odds.reduce((a, [, w]) => a + w, 0);
      const ev = odds.reduce((a, [s, w]) => a + gradeMult(s, cond) * w, 0) / total;
      expect(ev).toBeGreaterThan(1);
      expect(ev).toBeLessThan(1.12);
      // a cheap item: the expected extra (after ~13% selling fees) is less than the fee
      for (const value of [20, 60, 120]) expect((ev - 1) * value * 0.87).toBeLessThan(gradingFee(value, 'standard'));
    }
    // a 10 is the jackpot, and it's rare
    const nib = gradeOdds('NEW_IN_BOX');
    expect(nib.find(([s]) => s === 10)![1] / nib.reduce((a, [, w]) => a + w, 0)).toBeLessThanOrEqual(0.1);
  });
});

/* ───────────────────────── the player's store ───────────────────────── */

describe('your own store', () => {
  const store = () => useGame.getState().store;
  const setSalesDone = (n: number) =>
    useGame.setState((s) => {
      s.sales.forEach((x, i) => {
        x.status = i < n ? 'completed' : 'awaiting_shipment';
      });
      s.stats.lateShipments = 0;
      s.stats.claimsAgainstMe = 0;
      // a clean record: earlier tests (a lie in an answer, a claim) can leave a negative review
      s.feedback = s.feedback.filter((f) => !(f.to === 'me' && f.role === 'seller' && f.rating === 'negative'));
    });

  it('needs 3 delivered sales and good standing, then costs $9.95 a week', () => {
    expect(useGame.getState().sales.length).toBeGreaterThanOrEqual(3);
    setSalesDone(2);
    const r0 = openStore('Retro Vault', 'Cards, coins and games. Ships fast.', 'violet');
    expect(r0.ok).toBe(false);
    expect(r0.error).toMatch(/Sell 1 more item/);
    setSalesDone(3);
    expect(storeRequirements()).toMatchObject({ salesOk: true, standingOk: true, met: true });
    expect(openStore('R', '', 'violet').error).toMatch(/at least 3/);
    expect(openStore('Retro Vault', '', 'gold' as StoreTheme).error).toMatch(/colour/);
    const w0 = wallet();
    expect(openStore('Retro Vault', 'Cards, coins and games. Ships fast.', 'violet')).toEqual({ ok: true });
    expect(round2(w0 - wallet())).toBe(STORE_FEE);
    expect(store()).toMatchObject({ name: 'Retro Vault', slug: 'retro-vault', status: 'open', autoRenew: true, followers: [] });
    expect(store()!.paidUntil - simNow()).toBeCloseTo(STORE_PERIOD, -4);
    expect(useGame.getState().ledger[0]).toMatchObject({ type: 'store', amount: -STORE_FEE });
    expect(storeBySlug('retro-vault')).toBeTruthy();
    expect(openStore('Again', '', 'teal').ok).toBe(false);
  });

  it('takes 5% off the final value fee while it’s open', () => {
    const L = myListing();
    const sid = createSale(L.id, getBots()[30].id, L.price, 'offer', simNow())!;
    const sale = useGame.getState().sales.find((s) => s.id === sid)!;
    expect(sale.fvf).toBeCloseTo(round2((sale.price + sale.shipping) * FVF_RATE * (1 - STORE_FVF_DISCOUNT)), 2);
    expect(fvfLabel(false)).toBe('12.4%, store');
  });

  it('followers hear about new listings and come to look (a few at most)', () => {
    const L0 = myListing();
    const topId = getItem(L0.itemId).topId;
    const fans = getBots()
      .filter((b) => b.interests.includes(topId) && b.personality !== 'scammer')
      .slice(0, 12)
      .map((b) => b.id);
    useGame.setState((s) => {
      s.store!.followers = fans;
    });
    const L = myListing({}, addInventory({ itemId: L0.itemId, condition: L0.condition }));
    const visits = listingNow(L.id).pendingBuyers ?? [];
    expect(visits.length).toBeGreaterThan(0);
    expect(visits.length).toBeLessThanOrEqual(MAX_FOLLOWER_VISITS);
    expect(visits.every((v) => fans.includes(v.id) && v.at > simNow() && v.at <= simNow() + 21 * MIN)).toBe(true);
  });

  it('buyers may follow the store after a sale', () => {
    const before = store()!.followers.length;
    let followed = 0;
    for (let k = 0; k < 12; k++) {
      const L = myListing();
      const b = getBots().filter((x) => x.personality === 'collector' && !store()!.followers.includes(x.id))[k];
      createSale(L.id, b.id, L.price, 'bin', simNow());
      if (store()!.followers.includes(b.id)) followed++;
    }
    expect(followed).toBeGreaterThan(0);
    expect(followed).toBeLessThan(12);
    expect(store()!.followers.length).toBe(before + followed);
    expect(useGame.getState().notifications.some((n) => n.title.endsWith('followed your store'))).toBe(true);
  });

  it('featured items: up to 4 active listings', () => {
    const ls = [myListing(), myListing(), myListing(), myListing(), myListing()];
    expect(setFeatured(ls.map((l) => l.id)).ok).toBe(false);
    expect(setFeatured(ls.slice(0, 4).map((l) => l.id)).ok).toBe(true);
    expect(store()!.featured).toHaveLength(4);
    endListing(ls[0].id);
    processStore(simNow());
    expect(store()!.featured).toEqual(ls.slice(1, 4).map((l) => l.id));
  });

  it('renews each week while there’s money; if there isn’t, it just closes (nothing owed)', () => {
    const until = store()!.paidUntil;
    warp(until - simNow() + 1000);
    const w0 = wallet();
    processStore(simNow());
    expect(round2(w0 - wallet())).toBe(STORE_FEE);
    expect(store()!.paidUntil).toBe(until + STORE_PERIOD);
    // not enough money for the next week
    const keep = wallet();
    useGame.setState((s) => {
      s.wallet = 5;
    });
    warp(store()!.paidUntil - simNow() + 1000);
    processStore(simNow());
    expect(store()!.status).toBe('closed');
    expect(wallet()).toBe(5);
    expect(useGame.getState().notifications.some((n) => n.title === '🏪 Your store closed')).toBe(true);
    useGame.setState((s) => {
      s.wallet = keep;
    });
    // closed: no fee discount, no alerts; followers stay for when it reopens
    expect(fvfDiscountFor(false)).toBe(0);
    world().tick(simNow()); // a week went by: let the market catch up
    const L = myListing();
    expect(listingNow(L.id).pendingBuyers ?? []).toHaveLength(0);
    const fans = store()!.followers.length;
    expect(openStore('Retro Vault', '', 'teal').ok).toBe(true);
    expect(store()!.followers.length).toBe(fans);
    // turning renewal off closes it at the end of the week, with no more charges
    setAutoRenew(false);
    warp(store()!.paidUntil - simNow() + 1000);
    const w1 = wallet();
    processStore(simNow());
    expect(store()!.status).toBe('closed');
    expect(wallet()).toBe(w1);
  });
});

/* ───────────────────────── running low on money ───────────────────────── */

describe('auto-ship keeps your standing (needed for a store)', () => {
  it('a sale made during a time skip ships at the moment the bot paid, so it is never late', () => {
    useGame.setState((s) => {
      s.settings.autoShip = true;
    });
    const late0 = useGame.getState().stats.lateShipments;
    const L = myListing();
    const paidAt = simNow() - 40 * MIN; // well past its ship-by time by now
    const sid = createSale(L.id, getBots()[31].id, L.price, 'bin', paidAt)!;
    const sale = useGame.getState().sales.find((s) => s.id === sid)!;
    expect(sale.status).toBe('shipped');
    expect(sale.shippedAt).toBe(paidAt);
    expect(sale.shippedAt!).toBeLessThanOrEqual(sale.shipBy);
    expect(sale.late).toBeFalsy();
    expect(useGame.getState().stats.lateShipments).toBe(late0);
    useGame.setState((s) => {
      s.settings.autoShip = false;
    });
  });
});

describe('instant sell: money now, at a price', () => {
  const invNow = (id: string) => useGame.getState().inventory.find((i) => i.id === id)!;

  it('pays 35–50% of what an item is worth, straight into the balance', () => {
    const inv = addInventory({ condition: 'USED' });
    const value = inventoryValue(inv);
    const offer = instantOffer(inv);
    expect(offer).toBeGreaterThanOrEqual(round2(value * 0.35) - 0.01);
    expect(offer).toBeLessThanOrEqual(round2(value * 0.5) + 0.01);
    const w0 = wallet();
    expect(instantSell(inv.id)).toEqual({ ok: true, amount: offer });
    expect(round2(wallet() - w0)).toBe(offer);
    expect(invNow(inv.id)).toMatchObject({ instantSold: offer });
    expect(invNow(inv.id).soldAt).toBeTruthy();
    expect(useGame.getState().ledger[0]).toMatchObject({ type: 'instant_sale', amount: offer });
    // gone: can't sell, list or return it again
    expect(instantSell(inv.id).ok).toBe(false);
    expect(listableBlocker(inv.id)).toMatch(/already sold/);
  });

  it('won’t buy fakes, empty boxes, or items that are listed', () => {
    expect(instantBlocker(addInventory({ scam: 'knockoff' }))).toMatch(/counterfeit/);
    expect(instantBlocker(addInventory({ scam: 'bricks' }))).toMatch(/nothing/);
    const listed = addInventory();
    myListing({}, listed);
    expect(instantSell(listed.id).ok).toBe(false);
    // broken things fetch half as much
    const ok = addInventory({ condition: 'FAIR' });
    const broken = addInventory({ itemId: ok.itemId, condition: 'FAIR', broken: true });
    expect(instantOffer(broken)).toBeCloseTo(instantOffer(ok) * 0.5, 0);
  });

  it('can never be a money loop: it pays less than anything on the site sells for, even on sale', () => {
    const now = simNow();
    const cheap = pickListings((x) => x.format === 'bin' && !x.truth.scam && x.kind === 'bot', 400, 3);
    let checked = 0;
    for (const L of cheap) {
      const inv = { ...addInventory({ itemId: L.itemId, condition: L.condition }), condition: L.condition };
      // buy it at the listed price + shipping, sell it to BotBay: always a loss
      expect(instantOffer(inv, now)).toBeLessThan(L.price + L.shipping);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('Pay in 4', () => {
  const plansNow = () => useGame.getState().payPlans ?? [];
  const clearPlans = () =>
    useGame.setState((s) => {
      s.payPlans = [];
    });

  it('a quarter today, the rest in three hourly payments; the limit grows with sales', () => {
    clearPlans();
    const s = payLaterSchedule(100);
    expect(s.today).toBe(25);
    expect(s.later.map((l) => l.amount)).toEqual([25, 25, 25]);
    const odd = payLaterSchedule(99.99);
    expect(round2(odd.today + odd.later.reduce((a, l) => a + l.amount, 0))).toBe(99.99);
    expect(payLaterLimit()).toBeGreaterThanOrEqual(75);
    expect(payLaterLimit()).toBeLessThanOrEqual(PAY4_CAP);
    expect(payLaterBlocker(10)).toMatch(/or more/);
    expect(payLaterBlocker(PAY4_CAP + 1)).toMatch(/limit/);
  });

  it('checkout takes only the first payment; the rest come out on time, and you pay the full price in the end', () => {
    clearPlans();
    const L = botListing((x) => x.price + x.shipping > 30 && x.price + x.shipping < payLaterAvailable());
    const t = computeTotals([line(L)], false);
    const w0 = wallet();
    const r = placeOrder([line(L)], ADDRESS, '4242', false, {}, undefined, [], true);
    expect(r.ok).toBe(true);
    const plan = plansNow()[0];
    expect(plan).toMatchObject({ orderId: r.orderId, total: t.charge, status: 'active' });
    expect(round2(w0 - wallet())).toBeCloseTo(plan.installments[0].amount, 2);
    expect(useGame.getState().orders.find((o) => o.id === r.orderId)!.payPlan).toBe(plan.id);
    expect(payLaterOwed()).toBeCloseTo(round2(t.charge - plan.installments[0].amount), 2);
    // nothing is taken before it's due
    processPlans(simNow());
    expect(payLaterOwed()).toBeCloseTo(round2(t.charge - plan.installments[0].amount), 2);
    for (let k = 1; k <= 3; k++) {
      warp(plan.installments[k].due - simNow() + 1000);
      processPlans(simNow());
    }
    expect(plansNow()[0].status).toBe('paid');
    expect(payLaterOwed()).toBe(0);
    expect(round2(w0 - wallet())).toBeCloseTo(t.charge, 2);
    expect(plansNow()[0].installments.every((i) => !i.late)).toBe(true);
  });

  it('a missed payment is late: a capped fee, buying stops, and the next money in pays it first', () => {
    clearPlans();
    const L = botListing((x) => x.price + x.shipping > 40 && x.price + x.shipping < payLaterAvailable());
    const keep = wallet();
    const limit0 = payLaterLimit();
    expect(placeOrder([line(L)], ADDRESS, '4242', false, {}, undefined, [], true).ok).toBe(true);
    const plan = plansNow()[0];
    useGame.setState((s) => {
      s.wallet = 0;
    });
    warp(plan.installments[1].due - simNow() + 1000);
    processPlans(simNow());
    const ins = plansNow()[0].installments[1];
    expect(ins.late).toBe(true);
    expect(ins.fee).toBe(round2(Math.min(LATE_FEE, ins.amount * 0.25)));
    expect(plansNow()[0].status).toBe('overdue');
    expect(wallet()).toBe(0); // never negative
    expect(useGame.getState().notifications.some((n) => n.title.startsWith('⚠️ Pay in 4 payment missed'))).toBe(true);
    // buying is on hold, Pay in 4 too
    const other = botListing();
    useGame.setState((s) => {
      s.wallet = 0.01;
    });
    const blocked = placeOrder([line(other)], ADDRESS, '4242', false);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/overdue Pay in 4/);
    expect(payLaterBlocker(50)).toMatch(/overdue/);
    // money comes in (a sale): the overdue payment and its fee are taken first
    useGame.setState((s) => {
      s.wallet = 0;
    });
    const owedBefore = payLaterOverdue(simNow());
    addLedger('sale', 500, 'test sale');
    processPlans(simNow());
    expect(payLaterOverdue(simNow())).toBe(0);
    expect(wallet()).toBeCloseTo(round2(500 - owedBefore), 2);
    expect(useGame.getState().ledger.some((e) => e.type === 'late_fee')).toBe(true);
    // a late payment shrinks the limit
    expect(payLaterLimit()).toBeLessThan(limit0);
    useGame.setState((s) => {
      s.wallet = keep;
    });
    payOff(plansNow()[0].id);
    expect(plansNow()[0].status).toBe('paid');
  });

  it('returning the item cancels what you still owe before any money comes back', () => {
    clearPlans();
    const L = botListing((x) => x.price + x.shipping > 40 && x.price + x.shipping < payLaterAvailable());
    const r = placeOrder([line(L)], ADDRESS, '4242', false, {}, undefined, [], true);
    const p = useGame.getState().purchases.find((x) => x.orderId === r.orderId)!;
    const paid = plansNow()[0].installments[0].amount;
    const w0 = wallet();
    refundPurchaseMoney(p.id, round2(p.price + p.shipping), 'Refund (test)', p.id);
    expect(payLaterOwed()).toBe(0);
    expect(plansNow()[0].status).toBe('paid');
    // only what was actually paid comes back
    expect(round2(wallet() - w0)).toBeCloseTo(paid, 2);
  });

  it('time away doesn’t count against you', () => {
    clearPlans();
    const L = botListing((x) => x.price + x.shipping > 30 && x.price + x.shipping < payLaterAvailable());
    placeOrder([line(L)], ADDRESS, '4242', false, {}, undefined, [], true);
    const due = plansNow()[0].installments[1].due;
    shiftPlans(5 * 60 * MIN);
    expect(plansNow()[0].installments[1].due).toBe(due + 5 * 60 * MIN);
    payOff(plansNow()[0].id);
  });
});
