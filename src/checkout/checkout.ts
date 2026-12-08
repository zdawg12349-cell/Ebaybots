import { AUTH_THRESHOLD, getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import { locateAddress } from '../bots/locations';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { fairValue, MIN, round2 } from '../pricing/market';
import { planShipment } from '../shipping/shipping';
import { PICKUP_WINDOW } from '../shipping/delivery';
import { rollTransit, transitOdds } from '../shipping/transit';
import { priceOrder, type DeliveryChoices } from './pricing';
import { useGame, simNow, addLedger, money, notify, gameSalt } from '../store/game';
import { charityById, checkoutDonation } from '../sell/charity';
import type { Address, Purchase, Place, SavedCheckout } from '../store/types';
import { recordSales } from '../store/live';
import { dropSafetyCopy } from '../lib/persist';
import { getListing, isActive, isUserListing, sellerOf } from '../sim/market';
import { reserveForMe, botMessage, buyBlocker, stockOf } from '../sim/actions';
import { payLaterBlocker, payLaterOverdue, payLaterSchedule, startPlan } from './payLater';
import { ME } from '../sim/auction';

/*
 * ⚠️ The checkout is a SIMULATION. Everything here runs in the browser only: there are no
 * network requests, no analytics and no logging of form data. Payment is taken from the
 * in-game BotBay wallet; the card fields are validated for realism and then discarded.
 */

export const SIM_BANNER = '⚠️ SIMULATION. This is a fake checkout. Do NOT enter real personal or card information. Nothing is charged or sent anywhere.';

export const TEST_CARD = '4242 4242 4242 4242';

/* ───────────────────────── validation ───────────────────────── */

export function digitsOnly(s: string): string {
  return s.replace(/\D+/g, '');
}

export function luhnValid(num: string): boolean {
  const d = digitsOnly(num);
  if (d.length < 12 || d.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'discover' | 'unknown';

export function cardBrand(num: string): CardBrand {
  const d = digitsOnly(num);
  if (/^4/.test(d)) return 'visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(d)) return 'mastercard';
  if (/^3[47]/.test(d)) return 'amex';
  if (/^(6011|65|64[4-9])/.test(d)) return 'discover';
  return 'unknown';
}

export const BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'Amex',
  discover: 'Discover',
  unknown: 'Card',
};

/** Pretty-print a card number in groups (4-6-5 for Amex, 4-4-4-4 otherwise). */
export function formatCardNumber(raw: string): string {
  const d = digitsOnly(raw).slice(0, 19);
  if (cardBrand(d) === 'amex') return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  return d.replace(/(.{4})/g, '$1 ').trim();
}

export function formatExpiry(raw: string): string {
  const d = digitsOnly(raw).slice(0, 4);
  if (d.length <= 2) return d.length === 2 && raw.endsWith('/') ? d + '/' : d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

/** MM/YY in the future (the card is valid through the end of that month). */
export function expiryValid(exp: string, nowMs = Date.now()): boolean {
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(exp.trim());
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date(nowMs);
  const endOfMonth = new Date(year, month, 1).getTime();
  return endOfMonth > now.getTime() && year <= now.getFullYear() + 20;
}

export function cvvValid(cvv: string, brand: CardBrand): boolean {
  const d = cvv.trim();
  if (!/^\d+$/.test(d)) return false;
  return brand === 'amex' ? d.length === 4 || d.length === 3 : d.length === 3 || d.length === 4;
}

export function emailValid(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
}

export interface CheckoutForm extends Address {
  cardNumber: string;
  expiry: string;
  cvv: string;
  nameOnCard: string;
}

export type FormErrors = Partial<Record<keyof CheckoutForm, string>>;

export function validateAddress(a: Address): FormErrors {
  const e: FormErrors = {};
  if (!a.first.trim()) e.first = 'Enter your first name';
  if (!a.last.trim()) e.last = 'Enter your last name';
  if (!emailValid(a.email)) e.email = 'Enter a valid email address';
  if (a.street.trim().length < 4) e.street = 'Enter a street address';
  if (!a.city.trim()) e.city = 'Enter a city';
  if (!a.region.trim()) e.region = 'Enter a state / region';
  if (a.country === 'United States' ? !/^\d{5}(-\d{4})?$/.test(a.zip.trim()) : a.zip.trim().length < 3) e.zip = a.country === 'United States' ? 'Enter a 5-digit ZIP code' : 'Enter a postal code';
  if (!a.country.trim()) e.country = 'Choose a country';
  return e;
}

export function validateCard(f: Pick<CheckoutForm, 'cardNumber' | 'expiry' | 'cvv' | 'nameOnCard'>): FormErrors {
  const e: FormErrors = {};
  const brand = cardBrand(f.cardNumber);
  if (!luhnValid(f.cardNumber)) e.cardNumber = 'That card number isn’t valid (try the test card 4242 4242 4242 4242)';
  if (!expiryValid(f.expiry)) e.expiry = 'Enter a future expiry date as MM/YY';
  if (!cvvValid(f.cvv, brand)) e.cvv = 'Enter the 3- or 4-digit security code';
  if (f.nameOnCard.trim().length < 2) e.nameOnCard = 'Enter the name on the card';
  return e;
}

/* ───────────────────────── saved details (local only) ───────────────────────── */

export function saveCheckoutDetails(address: Address, cardNumber: string, expiry: string, nameOnCard: string): void {
  const d = digitsOnly(cardNumber);
  const saved: SavedCheckout = { address: { ...address }, cardLast4: d.slice(-4), cardBrand: BRAND_LABEL[cardBrand(d)], expiry, nameOnCard };
  useGame.setState((s) => {
    s.checkout.saved = saved;
    s.checkout.askedToSave = true;
  });
}

export function declineSaveDetails(): void {
  useGame.setState((s) => {
    s.checkout.askedToSave = true;
  });
}

export function forgetSavedDetails(): void {
  useGame.setState((s) => {
    s.checkout.saved = null;
    s.checkout.askedToSave = false;
    s.checkout.verifiedEmails = [];
  });
  // the session-start safety copy of the save still has them: remove it too
  void dropSafetyCopy('game');
}

export function isEmailVerified(email: string): boolean {
  return useGame.getState().checkout.verifiedEmails.includes(email.trim().toLowerCase());
}

export function markEmailVerified(email: string): void {
  const e = email.trim().toLowerCase();
  useGame.setState((s) => {
    if (!s.checkout.verifiedEmails.includes(e)) s.checkout.verifiedEmails.push(e);
  });
}

/** Any 5 digits pass (it's a simulation; no email is ever sent). */
export function verifyCode(code: string): boolean {
  return /^\d{5}$/.test(code);
}

/* ───────────────────────── totals ───────────────────────── */

export interface CheckoutLine {
  listingId: string;
  price: number;
  shipping: number;
}

export interface Totals {
  /** items at their listed (or agreed) prices */
  subtotal: number;
  /** what sellers' volume discounts took off the items */
  volumeSaved: number;
  /** what coupon codes took off the items */
  couponSaved: number;
  /** shipping after combined shipping and pickup, faster-shipping upgrades included */
  shipping: number;
  /** what combined shipping took off */
  combinedSaved: number;
  /** what local pickup saved */
  pickupSaved: number;
  /** faster-shipping upgrades (already in shipping) */
  speedFees: number;
  tax: number;
  botbucks: number;
  total: number;
  /** an optional donation added at checkout (a share of the order total, on top of it) */
  donation: number;
  charge: number;
}

/** "Give to charity" at checkout: a share of the order total, added on top. Donations are final. */
export interface CheckoutDonation {
  charityId: string;
  pct: number;
}

export function computeTotals(lines: CheckoutLine[], useBotBucks: boolean, choices: DeliveryChoices = {}, give?: CheckoutDonation, codes: string[] = []): Totals {
  const priced = priceOrder(lines, choices, codes);
  const subtotal = round2(lines.reduce((a, l) => a + l.price, 0));
  const items = round2(priced.lines.reduce((a, l) => a + l.price, 0));
  const shipping = round2(priced.lines.reduce((a, l) => a + l.shipping, 0));
  const tax = 0;
  const total = round2(items + shipping + tax);
  const bb = useBotBucks ? Math.min(useGame.getState().botbucks, total) : 0;
  const donation = checkoutDonation(total, give?.charityId, give?.pct);
  return {
    subtotal,
    volumeSaved: priced.volumeSaved,
    couponSaved: priced.couponSaved,
    shipping,
    combinedSaved: priced.combinedSaved,
    pickupSaved: priced.pickupSaved,
    speedFees: priced.speedFees,
    tax,
    botbucks: round2(bb),
    total,
    donation,
    charge: round2(total - bb + donation),
  };
}

export { AUTH_THRESHOLD };

export function needsAuthentication(itemId: number, price: number): boolean {
  return getItem(itemId).authEligible && price >= AUTH_THRESHOLD;
}

/* ───────────────────────── placing the order ───────────────────────── */

export interface PlaceResult {
  ok: boolean;
  error?: string;
  orderId?: string;
}

function placeOf(seller: ReturnType<typeof sellerOf>): Place {
  return { lat: seller.city.lat, lon: seller.city.lon, label: `${seller.city.name}${seller.city.region ? ', ' + seller.city.region : ''}${seller.city.cc !== 'US' ? ', ' + seller.city.country : ''}` };
}

export function placeOrder(
  lines: CheckoutLine[],
  address: Address,
  cardLast4: string,
  useBotBucks: boolean,
  choices: DeliveryChoices = {},
  give?: CheckoutDonation,
  codes: string[] = [],
  payLater = false,
): PlaceResult {
  const now = simNow();
  const st = useGame.getState();
  if (!lines.length) return { ok: false, error: 'Your order is empty.' };
  const overdue = payLaterOverdue(now);
  if (overdue > 0) return { ok: false, error: `You have an overdue Pay in 4 payment of ${money(overdue)}. Pay it first (My BotBay › Wallet).` };
  // re-validate every line against the live market
  for (const ln of lines) {
    const L = getListing(ln.listingId);
    if (!L) return { ok: false, error: 'An item in your order no longer exists.' };
    const locked = st.cart.find((c) => c.listingId === L.id)?.lockedPrice !== undefined;
    if (!locked && !isActive(L, now)) return { ok: false, error: `“${L.title}” is no longer available.` };
    if (L.sellerId === ME) return { ok: false, error: 'You can’t buy your own listing.' };
    const blocked = locked ? null : buyBlocker(L, now);
    if (blocked) return { ok: false, error: `“${L.title}”: ${blocked}` };
  }
  const totals = computeTotals(lines, useBotBucks, choices, give, codes);
  // Pay in 4 splits the order (not the donation, which is paid now)
  const financed = round2(totals.charge - totals.donation);
  if (payLater) {
    const why = payLaterBlocker(financed, now);
    if (why) return { ok: false, error: why };
  }
  const dueNow = payLater ? round2(payLaterSchedule(financed, now).today + totals.donation) : totals.charge;
  if (dueNow > st.wallet + 1e-6)
    return {
      ok: false,
      error: `Insufficient BotBay balance. You need ${money(dueNow)} but have ${money(st.wallet)}. Sell something first${payLater ? '' : ', use Instant Sell, or try Pay in 4'}!`,
    };

  const geo = locateAddress(address.city, address.region, address.country);
  const to: Place = geo ?? st.profile.home;
  const orderSeq = st.counters.order + 1;
  const r = new Rng(hashInts(WORLD_SEED, orderSeq, Math.floor(now / 1000)));
  const orderNumber = `${String(new Date(now).getUTCFullYear()).slice(2)}-${String(r.int(10000, 99999))}-${String(r.int(10000, 99999))}`;
  const orderId = `ord${orderSeq}`;
  const purchases: Purchase[] = [];
  const live: { itemId: number; ev: { t: number; price: number; cond: Purchase['condition']; src: 'me' } }[] = [];
  // items in one package (combined shipping, or one trip to collect) share its plan and tracking number
  const priced = priceOrder(lines, choices, codes);
  const packages = new Map<string, ReturnType<typeof planShipment>>();
  const fates = new Map<string, 'lost' | 'damaged' | undefined>();

  for (const ln of priced.lines) {
    const L = getListing(ln.listingId)!;
    const item = getItem(L.itemId);
    const seller = sellerOf(L);
    const from = placeOf(seller);
    const auth = needsAuthentication(L.itemId, ln.price);
    const reason = st.cart.find((c) => c.listingId === L.id)?.reason;
    const via: Purchase['via'] = reason === 'offer' || reason === 'auction' ? reason : 'bin';
    const pid = `p${orderSeq}_${purchases.length + 1}`;
    const together = priced.lines.filter((x) => x.pkg === ln.pkg).map((x) => getListing(x.listingId)!);
    const heavy = together.map((x) => getItem(x.itemId)).reduce((a, b) => (b.weight > a.weight ? b : a));
    const asListed = together.every((x) => x.speed === 'expedited') ? 'expedited' : 'standard';
    const pickup = ln.delivery === 'pickup';
    const plan =
      packages.get(ln.pkg) ??
      planShipment({
        seed: together.length > 1 ? `${orderId}:${ln.pkg}` : pid + L.id,
        placedAt: now,
        // the package leaves when the slowest item in it is ready
        handlingMin: Math.max(...together.map((x) => x.handlingMin)),
        speed: ln.delivery === 'oneday' ? 'oneday' : ln.delivery === 'expedited' ? 'expedited' : asListed,
        // the heaviest item sets the pace
        item: heavy,
        from,
        to,
        auth,
        slowSeller: seller.bot?.personality === 'sketchy',
        intl: seller.city.cc !== 'US',
      });
    packages.set(ln.pkg, plan);
    // now and then a parcel goes missing (the whole package) or an item gets knocked about on the way
    const odds = transitOdds(item, { intl: seller.city.cc !== 'US', badPacker: seller.bot?.personality === 'sketchy' || seller.bot?.personality === 'scammer' });
    if (!fates.has(ln.pkg)) fates.set(ln.pkg, pickup ? undefined : rollTransit({ lost: odds.lost, damaged: 0 }, hashStr(orderId), hashStr(ln.pkg), gameSalt()));
    const transit = pickup ? undefined : (fates.get(ln.pkg) ?? rollTransit({ lost: 0, damaged: odds.damaged }, hashStr(pid), gameSalt(), 0xda));
    let timeline = { ...plan.timeline };
    let pickupInfo: Purchase['pickup'];
    if (pickup) {
      // ready to collect once the seller has it packed; the player then has a couple of hours
      const readyAt = now + (Math.max(...together.map((x) => x.handlingMin)) + 0.3) * MIN;
      const by = readyAt + PICKUP_WINDOW;
      timeline = { placed: now, shipped: readyAt, inTransit: readyAt, outForDelivery: readyAt, delivered: by };
      const info = priced.sellers.find((x) => x.sellerId === L.sellerId)?.pickup;
      pickupInfo = { place: info?.place ?? from.label, km: info?.km ?? 0, readyAt, by };
    }
    purchases.push({
      id: pid,
      orderId,
      listingId: L.id,
      itemId: L.itemId,
      title: L.title,
      condition: L.condition,
      price: ln.price,
      shipping: ln.shipping,
      ...(ln.combined && ln.combined.with > 1 ? { combined: { with: ln.combined.with, saved: ln.combined.saved } } : {}),
      ...(ln.volume ? { volume: ln.volume } : {}),
      ...(ln.coupon ? { coupon: ln.coupon } : {}),
      delivery: ln.delivery,
      ...(ln.speedFee ? { speedFee: ln.speedFee } : {}),
      ...(pickupInfo ? { pickup: pickupInfo } : {}),
      ...(transit ? { transit } : {}),
      sellerId: L.sellerId,
      returns: L.returns,
      photos: L.photos,
      stockPhoto: L.stockPhoto,
      disclosed: [...L.disclosed],
      truth: JSON.parse(JSON.stringify(L.truth)),
      auth,
      timeline,
      status: 'processing',
      notified: [],
      unboxed: false,
      decision: 'none',
      carrier: pickup ? 'Local pickup' : plan.carrier,
      tracking: pickup ? '' : plan.tracking,
      from,
      to,
      fairAtPurchase: fairValue(item, L.condition, now),
      via: via === 'offer' ? 'offer' : via === 'auction' ? 'auction' : 'bin',
      descSeed: L.descSeed,
      vague: L.vague,
    });
    live.push({ itemId: L.itemId, ev: { t: now, price: ln.price, cond: L.condition, src: 'me' } });
    // a seller-run sale stays up for other buyers until its last unit goes
    const stock = stockOf(L, now);
    if (!stock || stock.left <= 1) reserveForMe(L);
  }

  // BotBucks per line: 2% earned on the item price, and this line's share of any BotBucks spent
  let usedLeft = totals.botbucks;
  purchases.forEach((p, i) => {
    p.bbEarned = round2(p.price * 0.02);
    const share = i === purchases.length - 1 ? usedLeft : round2((totals.botbucks * (p.price + p.shipping)) / Math.max(0.01, totals.total));
    p.bbUsed = round2(Math.min(usedLeft, share));
    usedLeft = round2(usedLeft - p.bbUsed);
  });
  const earned = round2(purchases.reduce((a, p) => a + (p.bbEarned ?? 0), 0));
  useGame.setState((s) => {
    s.counters.order = orderSeq;
    s.purchases.unshift(...purchases);
    s.orders.unshift({
      id: orderId,
      number: orderNumber,
      createdAt: now,
      purchaseIds: purchases.map((p) => p.id),
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      ...(totals.combinedSaved ? { combinedSaved: totals.combinedSaved } : {}),
      ...(totals.volumeSaved ? { volumeSaved: totals.volumeSaved } : {}),
      ...(totals.couponSaved ? { couponSaved: totals.couponSaved } : {}),
      ...(totals.speedFees ? { speedFees: totals.speedFees } : {}),
      tax: totals.tax,
      total: totals.total,
      botbucksUsed: totals.botbucks,
      ...(totals.donation > 0 && give ? { donation: { charity: give.charityId, pct: give.pct, amount: totals.donation } } : {}),
      address: { ...address },
      cardLast4,
    });
    const ids = new Set(lines.map((l) => l.listingId));
    s.cart = s.cart.filter((c) => !ids.has(c.listingId));
    for (const o of s.offers) if (ids.has(o.listingId) && (o.status === 'accepted' || o.status === 'countered' || o.status === 'pending')) o.status = 'purchased';
    s.botbucks = round2(s.botbucks - totals.botbucks + earned);
  });
  addLedger(
    'purchase',
    -round2(totals.charge - totals.donation),
    `Order ${orderNumber} (${purchases.length} item${purchases.length > 1 ? 's' : ''})${totals.botbucks ? ` · ${money(totals.botbucks)} BotBucks applied` : ''}`,
    orderId,
  );
  if (totals.donation > 0 && give) addLedger('donation', -totals.donation, `Donation to ${charityById(give.charityId)!.name} (${Math.round(give.pct * 100)}% of order ${orderNumber})`, orderId);
  if (payLater) startPlan(orderId, orderNumber, financed, now);
  recordSales(live);
  if (earned > 0) notify('system', `You earned ${money(earned)} in BotBucks`, 'BotBucks are applied automatically at your next checkout if you choose.', '/my/wallet', { toast: false });

  // friendly sellers send a thank-you note
  for (const p of purchases) {
    const b = getBot(p.sellerId);
    if (!b) continue;
    const rr = new Rng(hashInts(WORLD_SEED, b.idx, hashStr(p.id)));
    if ((b.personality === 'honest' || b.personality === 'premium') && rr.chance(0.55)) {
      const L = getListing(p.listingId);
      setTimeout(
        () => {
          botMessage(
            b.id,
            rr.pick([
              'Thanks so much for your purchase! I’ll get it packed up and out the door right away.',
              'Thank you for buying! Shipping shortly — tracking will update automatically.',
              'Appreciate your order! It’s being packed with care.',
            ]),
            L && !isUserListing(L) ? L.id : undefined,
            `Order: ${p.title}`,
            { notify: false },
          );
        },
        2500 + rr.int(0, 4000),
      );
    }
  }
  return { ok: true, orderId };
}
