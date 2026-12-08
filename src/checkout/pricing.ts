import { getItem } from '../catalog';
import { distanceKm } from '../bots/locations';
import { round2 } from '../pricing/market';
import { volumeEligible, volumePolicy, volumeRate } from '../pricing/volume';
import { combineShipping } from '../shipping/combined';
import { etaMinutes, freightOnly, pickupBlocker, pickupOf, upgradeFees, type Delivery, type PickupInfo, type Speed } from '../shipping/delivery';
import { getListing, sellerOf } from '../sim/market';
import { useGame } from '../store/game';
import { couponOff, normalizeCode } from '../pricing/coupons';

/*
 * What an order costs, line by line, in this order:
 *  0. coupon codes the buyer entered: a code from a listing's title takes its amount off that
 *     listing (Buy It Now at the listed price only, and it doesn't combine with a volume discount);
 *  1. volume discounts: two or more eligible items from a seller who runs one get its % off the
 *     item price (never shipping);
 *  2. local pickup: the seller's items cost nothing to ship;
 *  3. combined shipping on what still ships;
 *  4. faster shipping: the upgrade fee for each package, shared by the items in it.
 * Every step only ever lowers the item price or prices a real service, and each line records
 * what was really paid for it, so a refund can never give back more than went out.
 */

export interface OrderLine {
  listingId: string;
  price: number;
  shipping: number;
}

export interface PricedLine extends OrderLine {
  /** item price before any volume discount */
  listPrice: number;
  /** shipping as listed */
  listShipping: number;
  volume?: { rate: number; saved: number; with: number };
  coupon?: { code: string; saved: number };
  combined?: { with: number; saved: number };
  delivery: Delivery;
  /** this line's share of its package's faster-shipping fee (already in shipping) */
  speedFee: number;
  /** the package it travels in */
  pkg: string;
}

export interface DeliveryOption {
  kind: Delivery;
  /** extra cost for this seller's items (0 = included) */
  fee: number;
  /** about how long, in minutes: to the door, or until it's ready to collect */
  etaMin: number;
}

export interface SellerDelivery {
  sellerId: string;
  handle: string;
  listingIds: string[];
  /** what the listings ship with at no extra cost */
  asListed: Speed;
  options: DeliveryOption[];
  /** options the seller can't do for these items, and why */
  unavailable: { kind: Delivery; why: string }[];
  chosen: Delivery;
  pickup: PickupInfo | null;
  /** what pickup saves (the shipping it skips) */
  pickupSaves: number;
}

export interface PricedOrder {
  lines: PricedLine[];
  sellers: SellerDelivery[];
  combinedGroups: ReturnType<typeof combineShipping>['groups'];
  volumeGroups: { sellerId: string; listingIds: string[]; rate: number; saved: number }[];
  volumeSaved: number;
  couponSaved: number;
  combinedSaved: number;
  pickupSaved: number;
  speedFees: number;
}

export type DeliveryChoices = Record<string, Delivery>;

function isLocked(listingId: string): boolean {
  return useGame.getState().cart.find((c) => c.listingId === listingId)?.lockedPrice !== undefined;
}

export function priceOrder(input: OrderLine[], choices: DeliveryChoices = {}, codes: string[] = []): PricedOrder {
  const lines: PricedLine[] = input.map((l) => ({ ...l, listPrice: l.price, listShipping: l.shipping, delivery: 'standard', speedFee: 0, pkg: `l:${l.listingId}` }));
  const home = useGame.getState().profile.home;

  // 0. coupon codes: each one only on its own listing, at the listed Buy It Now price
  let couponSaved = 0;
  if (codes.length)
    lines.forEach((l) => {
      const L = getListing(l.listingId);
      if (!L || isLocked(L.id) || l.price < L.price - 0.005) return;
      const hit = codes.map((c) => ({ c: normalizeCode(c), off: couponOff(L, c) })).find((x) => x.off > 0);
      if (!hit) return;
      const after = round2(Math.max(0.99, l.price - hit.off));
      l.coupon = { code: hit.c, saved: round2(l.price - after) };
      l.price = after;
      couponSaved = round2(couponSaved + l.coupon.saved);
    });

  // 1. volume discounts: only items bought at their listed Buy It Now price
  const volBy = new Map<string, number[]>();
  lines.forEach((l, i) => {
    const L = getListing(l.listingId);
    if (!L || !volumeEligible(L) || isLocked(L.id) || l.coupon || l.price < L.price - 0.005) return;
    volBy.set(L.sellerId, [...(volBy.get(L.sellerId) ?? []), i]);
  });
  const volumeGroups: PricedOrder['volumeGroups'] = [];
  let volumeSaved = 0;
  for (const [sellerId, idx] of volBy) {
    const rate = volumeRate(volumePolicy(sellerId)!, idx.length);
    if (!rate) continue;
    let g = 0;
    for (const i of idx) {
      const after = round2(lines[i].price * (1 - rate));
      const saved = round2(lines[i].price - after);
      lines[i].price = after;
      lines[i].volume = { rate, saved, with: idx.length };
      g = round2(g + saved);
    }
    volumeSaved = round2(volumeSaved + g);
    volumeGroups.push({ sellerId, listingIds: idx.map((i) => lines[i].listingId), rate, saved: g });
  }

  // sellers in the order they first appear
  const bySeller = new Map<string, number[]>();
  lines.forEach((l, i) => {
    const L = getListing(l.listingId);
    if (!L) return;
    bySeller.set(L.sellerId, [...(bySeller.get(L.sellerId) ?? []), i]);
  });

  // 2. local pickup, for a seller whose every item in the order can be collected
  const pickupFor = new Map<string, PickupInfo | null>();
  let pickupSaved = 0;
  for (const [sellerId, idx] of bySeller) {
    const infos = idx.map((i) => pickupOf(getListing(lines[i].listingId)!, lines[i].price));
    const info = infos.every(Boolean) ? infos[0] : null;
    pickupFor.set(sellerId, info);
    if (info && choices[sellerId] === 'pickup') {
      for (const i of idx) {
        pickupSaved = round2(pickupSaved + lines[i].shipping);
        lines[i].shipping = 0;
        lines[i].delivery = 'pickup';
        lines[i].pkg = `p:${sellerId}`;
      }
    }
  }

  // 3. combined shipping on everything that still ships
  const shipIdx = lines.map((l, i) => (l.delivery === 'pickup' ? -1 : i)).filter((i) => i >= 0);
  const combined = combineShipping(shipIdx.map((i) => lines[i]));
  shipIdx.forEach((i, k) => {
    const after = combined.lines[k].shipping;
    if (after < lines[i].shipping) lines[i].combined = { with: 0, saved: round2(lines[i].shipping - after) };
    lines[i].shipping = after;
  });
  for (const g of combined.groups) {
    for (const id of g.listingIds) {
      const l = lines.find((x) => x.listingId === id)!;
      l.pkg = `c:${g.sellerId}`;
      l.combined = { with: g.listingIds.length, saved: l.combined?.saved ?? 0 };
    }
  }

  // 4. faster shipping, priced per package
  const sellers: SellerDelivery[] = [];
  let speedFees = 0;
  for (const [sellerId, idx] of bySeller) {
    const L0 = getListing(lines[idx[0]].listingId)!;
    const seller = sellerOf(L0);
    const km = distanceKm({ lat: seller.city.lat, lon: seller.city.lon }, home);
    const intl = seller.city.cc !== 'US';
    const pickup = pickupFor.get(sellerId) ?? null;
    const pkgs = new Map<string, number[]>();
    for (const i of idx) {
      const key = lines[i].delivery === 'pickup' ? `c:${sellerId}` : lines[i].pkg;
      pkgs.set(key, [...(pkgs.get(key) ?? []), i]);
    }
    let asListed: Speed = 'expedited';
    let expFee = 0;
    let oneFee = 0;
    let etaStd = 0;
    let etaExp = 0;
    let etaOne = 0;
    let freight = false;
    for (const ii of pkgs.values()) {
      const listings = ii.map((i) => getListing(lines[i].listingId)!);
      const heavy = listings.map((x) => getItem(x.itemId)).reduce((a, b) => (b.weight > a.weight ? b : a));
      const handling = Math.max(...listings.map((x) => x.handlingMin));
      const base: Speed = listings.every((x) => x.speed === 'expedited') ? 'expedited' : 'standard';
      if (base === 'standard') asListed = 'standard';
      const fees = upgradeFees(heavy, km);
      if (freightOnly(heavy)) freight = true;
      expFee += base === 'expedited' ? 0 : fees.expedited;
      oneFee += round2(fees.oneday - (base === 'expedited' ? fees.expedited : 0));
      etaStd = Math.max(etaStd, etaMinutes(heavy, handling, km, base, intl));
      etaExp = Math.max(etaExp, etaMinutes(heavy, handling, km, 'expedited', intl));
      etaOne = Math.max(etaOne, etaMinutes(heavy, handling, km, 'oneday', intl));
    }
    const options: DeliveryOption[] = [{ kind: 'standard', fee: 0, etaMin: etaStd }];
    const unavailable: SellerDelivery['unavailable'] = [];
    if (freight) unavailable.push({ kind: 'expedited', why: 'Too big for faster services: ships by freight' });
    else if (asListed === 'standard') options.push({ kind: 'expedited', fee: round2(expFee), etaMin: etaExp });
    if (freight) unavailable.push({ kind: 'oneday', why: 'Too big for faster services: ships by freight' });
    else if (intl) unavailable.push({ kind: 'oneday', why: 'Not available from sellers outside the US' });
    else options.push({ kind: 'oneday', fee: round2(oneFee), etaMin: etaOne });
    const handlingAll = Math.max(...idx.map((i) => getListing(lines[i].listingId)!.handlingMin));
    if (pickup) options.push({ kind: 'pickup', fee: 0, etaMin: Math.max(1, Math.round(handlingAll + 0.3)) });
    else unavailable.push({ kind: 'pickup', why: pickupWhy(idx.map((i) => lines[i])) });
    const want = choices[sellerId] ?? 'standard';
    const chosen = options.some((o) => o.kind === want) ? want : 'standard';
    if (chosen === 'expedited' || chosen === 'oneday') {
      // each package pays its own upgrade, shared evenly by the items in it
      for (const ii of pkgs.values()) {
        const listings = ii.map((i) => getListing(lines[i].listingId)!);
        const heavy = listings.map((x) => getItem(x.itemId)).reduce((a, b) => (b.weight > a.weight ? b : a));
        const base: Speed = listings.every((x) => x.speed === 'expedited') ? 'expedited' : 'standard';
        const fees = upgradeFees(heavy, km);
        const fee = round2(chosen === 'expedited' ? (base === 'expedited' ? 0 : fees.expedited) : fees.oneday - (base === 'expedited' ? fees.expedited : 0));
        let left = fee;
        ii.forEach((i, k) => {
          const share = k === ii.length - 1 ? left : round2(fee / ii.length);
          left = round2(left - share);
          lines[i].speedFee = share;
          lines[i].shipping = round2(lines[i].shipping + share);
        });
        speedFees = round2(speedFees + fee);
      }
    }
    if (chosen !== 'pickup') for (const i of idx) lines[i].delivery = chosen;
    const pickupSaves = round2(idx.reduce((a, i) => a + lines[i].listShipping, 0));
    sellers.push({ sellerId, handle: seller.handle, listingIds: idx.map((i) => lines[i].listingId), asListed, options, unavailable, chosen, pickup, pickupSaves });
  }

  return { lines, sellers, combinedGroups: combined.groups, volumeGroups, volumeSaved, couponSaved, combinedSaved: combined.saved, pickupSaved, speedFees };
}

function pickupWhy(lines: OrderLine[]): string {
  for (const l of lines) {
    const b = pickupBlocker(getListing(l.listingId)!, l.price);
    if (b) return b.charAt(0).toUpperCase() + b.slice(1);
  }
  return 'Not offered';
}
