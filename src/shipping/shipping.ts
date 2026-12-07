import { Rng, hashInts, hashStr, WORLD_SEED, clamp } from '../lib/rng';
import type { ItemType } from '../catalog/types';
import { distanceKm } from '../bots/locations';
import type { Place, Purchase, ShipStatus, Timeline } from '../store/types';
import { MIN } from '../pricing/market';

export const CARRIERS = {
  ground: 'BotPost Ground',
  express: 'BotPost Express',
  oneday: 'BotPost One-Day',
  freight: 'Bay Freight',
  intl: 'BotPost International',
};

export interface ShipPlan {
  timeline: Timeline;
  carrier: string;
  tracking: string;
  totalMin: number;
}

/**
 * Real-minute shipping. Total time (order → doorstep) lands in roughly 2–15 minutes,
 * driven by handling time, distance, speed and package size.
 */
export function planShipment(opts: {
  seed: string;
  placedAt: number;
  handlingMin: number;
  speed: 'standard' | 'expedited' | 'oneday';
  item: ItemType;
  from: Place;
  to: Place;
  auth: boolean;
  slowSeller?: boolean;
  intl?: boolean;
}): ShipPlan {
  const r = new Rng(hashInts(WORLD_SEED, hashStr(opts.seed), 0x5419));
  const km = distanceKm(opts.from, opts.to);
  const big = opts.item.weight > 15 || Math.max(...opts.item.dims) > 90;
  const sizeMin = big ? 2.2 : opts.item.weight > 4 ? 1 : 0.3;
  let handling = opts.handlingMin + (opts.slowSeller ? r.float(0.5, 2.5) : r.float(0, 0.4));
  let transit = 1.2 + Math.min(7, km / 1100) + sizeMin + r.float(0, 1.2);
  if (opts.speed === 'expedited') transit *= 0.6;
  // one-day: the seller hands it over almost straight away and it flies
  if (opts.speed === 'oneday') {
    handling = Math.min(handling, 0.5);
    transit *= 0.35;
  }
  let total = handling + transit + (opts.auth ? 2.2 : 0);
  const cap = opts.auth ? 16 : 15;
  if (total > cap) {
    const k = cap / total;
    handling *= k;
    transit *= k;
    total = cap;
  }
  const floor = opts.speed === 'oneday' ? 1 : opts.speed === 'expedited' ? 1.5 : 2;
  if (total < floor) {
    transit += floor - total;
    total = floor;
  }
  const t0 = opts.placedAt;
  const shipped = t0 + handling * MIN;
  const inTransit = shipped + Math.min(0.6, transit * 0.15) * MIN;
  const delivered = t0 + total * MIN;
  const out = delivered - clamp(transit * 0.22, 0.4, 1.6) * MIN;
  const timeline: Timeline = { placed: t0, shipped, inTransit, outForDelivery: out, delivered };
  if (opts.auth) timeline.auth = inTransit + (out - inTransit) * 0.45;
  const carrier = big ? CARRIERS.freight : opts.intl ? CARRIERS.intl : opts.speed === 'oneday' ? CARRIERS.oneday : opts.speed === 'expedited' ? CARRIERS.express : CARRIERS.ground;
  const tracking = `BB${String(hashInts(hashStr(opts.seed), 1)).padStart(10, '0')}${String(hashInts(hashStr(opts.seed), 2) % 1000000).padStart(6, '0')}`;
  return { timeline, carrier, tracking, totalMin: total };
}

export function statusAt(tl: Timeline, now: number): ShipStatus {
  if (now >= tl.delivered) return 'delivered';
  if (now >= tl.outForDelivery) return 'out_for_delivery';
  if (tl.auth && now >= tl.auth) return 'auth_center';
  if (now >= tl.inTransit) return 'in_transit';
  if (now >= tl.shipped) return 'shipped';
  return 'processing';
}

export const STATUS_LABEL: Record<ShipStatus, string> = {
  processing: 'Order placed',
  shipped: 'Seller shipped',
  in_transit: 'In transit',
  auth_center: 'At authentication center',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  auth_failed: 'Failed authentication',
  cancelled: 'Cancelled',
  ready_for_pickup: 'Ready for pickup',
  lost: 'Lost in transit',
};

/**
 * Where a purchase is right now, for display: the timeline for a shipped order, the pickup state
 * for local pickup, and a stalled "In transit" for a package that is being lost on the way.
 */
export function liveStatus(p: Pick<Purchase, 'status' | 'timeline' | 'pickup' | 'transit'>, now: number): ShipStatus {
  if (p.status === 'auth_failed' || p.status === 'cancelled' || p.status === 'lost') return p.status;
  if (p.pickup) {
    if (p.pickup.pickedUpAt !== undefined || p.status === 'delivered') return 'delivered';
    return now >= p.pickup.readyAt ? 'ready_for_pickup' : 'processing';
  }
  const s = statusAt(p.timeline, now);
  if (p.transit === 'lost' && (s === 'out_for_delivery' || s === 'delivered')) return 'in_transit';
  return s;
}

/** Progress along the route (0..1) for the animated map. */
export function routeProgress(tl: Timeline, now: number): number {
  if (now <= tl.shipped) return 0;
  if (now >= tl.delivered) return 1;
  return (now - tl.shipped) / (tl.delivered - tl.shipped);
}

/* ───────── packaging (drives the 3D unboxing box size) ───────── */

export type PackageKind = 'bubble_mailer' | 'padded_mailer' | 'box' | 'shoebox_in_box' | 'tube' | 'flat_box' | 'crate';

export interface PackageSpec {
  kind: PackageKind;
  /** outer dimensions, cm (w, h, d) */
  outer: [number, number, number];
  /** inner retail box dimensions if any, cm */
  retail: [number, number, number] | null;
  filler: 'paper' | 'bubble' | 'peanuts' | 'none';
  tapeStrips: number;
  reused: boolean;
  crushed: boolean;
}

export function packageFor(item: ItemType, opts: { newRetail: boolean; seller: 'premium' | 'honest' | 'flipper' | 'sketchy' | 'scammer' | 'other'; seed: number }): PackageSpec {
  const r = new Rng(hashInts(WORLD_SEED, opts.seed, 0xb0c5));
  const [w, h, d] = item.dims;
  const fam = item.recipe.family;
  const sketchy = opts.seller === 'sketchy' || opts.seller === 'scammer';
  const reused = !opts.newRetail && (opts.seller === 'honest' || opts.seller === 'other' || sketchy) && r.chance(sketchy ? 0.85 : 0.55);
  const crushed = sketchy && r.chance(0.6);
  const tapeBase = opts.seller === 'premium' ? 1 : 1 + (r.chance(0.4) ? 1 : 0);
  const tapeStrips = sketchy ? r.int(3, 5) : tapeBase;
  // flat, small stuff → mailers
  if (fam === 'cardslab' || fam === 'coin' || (fam === 'book' && item.categoryId === 'comics')) {
    return { kind: 'bubble_mailer', outer: [Math.max(w, 10) + 8, Math.max(h, 14) + 8, 3], retail: null, filler: 'none', tapeStrips: 1, reused: false, crushed: false };
  }
  if (fam === 'garment') {
    return { kind: 'padded_mailer', outer: [w + 8, d + 10, Math.max(4, h + 2)], retail: null, filler: 'none', tapeStrips: 1, reused: false, crushed: false };
  }
  if ((fam === 'phone' || fam === 'earbuds' || fam === 'watch' || fam === 'ring' || fam === 'necklace' || fam === 'sunglasses') && !opts.newRetail && r.chance(0.5)) {
    return { kind: 'padded_mailer', outer: [Math.max(w, 8) + 12, Math.max(h, 8) + 12, Math.max(d, 2) + 3], retail: null, filler: 'bubble', tapeStrips: 1, reused: false, crushed: false };
  }
  if (fam === 'frame' && Math.max(w, h) > 60) {
    return { kind: 'flat_box', outer: [w + 8, h + 8, Math.max(d, 3) + 6], retail: null, filler: 'bubble', tapeStrips, reused, crushed };
  }
  if (fam === 'frame' && item.categoryId === 'prints') {
    return { kind: 'tube', outer: [8, Math.max(w, h) + 6, 8], retail: null, filler: 'none', tapeStrips: 0, reused: false, crushed: false };
  }
  // retail box sized a little bigger than the product
  const retail: [number, number, number] | null = opts.newRetail || fam === 'sneaker' ? [w + 2, h + 2, d + 2] : null;
  const inner = retail ?? [w, h, d];
  const pad = Math.max(3, Math.min(10, Math.max(...inner) * 0.12));
  const outer: [number, number, number] = [inner[0] + pad * 2, inner[1] + pad * 2, inner[2] + pad * 2];
  const filler: PackageSpec['filler'] = item.fragility > 0.7 ? 'bubble' : r.pick(['paper', 'paper', 'peanuts', 'bubble'] as const);
  return { kind: fam === 'sneaker' ? 'shoebox_in_box' : 'box', outer, retail, filler, tapeStrips, reused, crushed };
}

/** Postage a seller pays for a label (BotPost rate table, simulated). */
export function postageCost(item: ItemType, km: number, speed: 'standard' | 'expedited' = 'standard'): number {
  const [w, h, d] = item.dims;
  const dimWeight = (w * h * d) / 5000; // kg
  const billable = Math.max(item.weight, dimWeight);
  let cost = 4.2 + billable * 1.15 + Math.min(9, km / 650);
  if (billable > 20) cost += 18;
  if (item.recipe.family === 'cardslab' || item.recipe.family === 'coin') cost = 4.5 + Math.min(3, km / 1500);
  if (speed === 'expedited') cost *= 1.6;
  return Math.round(cost * 100) / 100;
}
