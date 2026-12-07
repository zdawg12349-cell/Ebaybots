import { getBot } from '../bots/botGen';
import type { Personality } from '../bots/botGen';
import { AUTH_THRESHOLD, getItem } from '../catalog';
import type { ItemType } from '../catalog/types';
import { isSaleEvent } from '../pricing/deals';
import { HOUR, round2 } from '../pricing/market';
import { rand01, WORLD_SEED } from '../lib/rng';
import { useGame } from '../store/game';
import { distanceKm } from '../bots/locations';
import type { Listing } from '../sim/types';
import { planShipment, postageCost } from './shipping';

/*
 * How an order gets to the player: the listing's own shipping, a paid upgrade to a faster
 * service, or local pickup from a seller nearby.
 *
 * Faster shipping: Expedited cuts the time in transit; One-day also has the seller hand it over
 * almost straight away. The upgrade is priced from the real postage for the heaviest item in the
 * package and the distance, and goes to the carrier. Big, heavy items only go standard freight,
 * and international sellers can't do One-day.
 *
 * Local pickup: some sellers within 100 km of the player's home let them collect the item for
 * free. Once the seller has it ready the player has a couple of hours to go and get it; if they
 * don't, the seller cancels and the money comes back. Scammers and sketchy sellers never offer
 * it (they don't want to meet), and, like the real thing, items that go through authentication
 * and items on a seller-run sale ship only.
 */

export type Delivery = 'standard' | 'expedited' | 'oneday' | 'pickup';
export type Speed = 'standard' | 'expedited' | 'oneday';

export const DELIVERY_LABEL: Record<Delivery, string> = {
  standard: 'Standard',
  expedited: 'Expedited',
  oneday: 'One-day',
  pickup: 'Local pickup',
};

export const PICKUP_KM = 100;
/** How long the player has to collect an item once it's ready. */
export const PICKUP_WINDOW = 2 * HOUR;

const PICKUP_OFFERS: Record<Personality, number> = {
  honest: 0.7,
  impatient: 0.65,
  collector: 0.6,
  bargain: 0.6,
  flipper: 0.55,
  lowballer: 0.5,
  premium: 0.45,
  sketchy: 0,
  scammer: 0,
};

export interface PickupInfo {
  km: number;
  place: string;
}

function homeKm(lat: number, lon: number): number {
  return distanceKm(useGame.getState().profile.home, { lat, lon });
}

/** Does this kind of seller let buyers collect in person at all? */
function offersPickup(sellerId: string): boolean {
  const b = getBot(sellerId);
  return !!b && rand01(WORLD_SEED, b.idx, 0x91c4) < PICKUP_OFFERS[b.personality];
}

/** Local pickup from this seller, if they offer it and live close enough to the player. */
export function sellerPickup(sellerId: string): PickupInfo | null {
  if (!offersPickup(sellerId)) return null;
  const b = getBot(sellerId)!;
  const km = homeKm(b.city.lat, b.city.lon);
  if (km > PICKUP_KM) return null;
  return { km: Math.round(km), place: `${b.city.name}${b.city.region ? ', ' + b.city.region : ''}` };
}

/** Why this listing can't be picked up (null if it can), at the price being paid. */
export function pickupBlocker(L: Listing, price = L.price): string | null {
  if (L.kind === 'user') return 'your own listing';
  if (!offersPickup(L.sellerId)) return 'the seller doesn’t offer local pickup';
  if (!sellerPickup(L.sellerId)) return `the seller is more than ${PICKUP_KM} km from you`;
  if (isSaleEvent(L)) return 'sale items ship only';
  if (getItem(L.itemId).authEligible && price >= AUTH_THRESHOLD) return 'items that go through authentication ship only';
  return null;
}

export function pickupOf(L: Listing, price = L.price): PickupInfo | null {
  return pickupBlocker(L, price) ? null : sellerPickup(L.sellerId);
}

/** Packages too big for anything but standard freight. */
export function freightOnly(item: ItemType): boolean {
  return item.weight > 15 || Math.max(...item.dims) > 90;
}

export interface SpeedFees {
  expedited: number;
  oneday: number;
}

/** What upgrading one package costs, from the postage of its heaviest item over the distance. */
export function upgradeFees(item: ItemType, km: number): SpeedFees {
  const base = postageCost(item, km);
  return { expedited: round2(Math.max(2.99, base * 0.6)), oneday: round2(Math.max(7.99, base * 1.6)) };
}

/** Roughly how many minutes from order to doorstep at each speed (for the checkout's labels). */
export function etaMinutes(item: ItemType, handlingMin: number, km: number, speed: Speed, intl = false): number {
  const home = useGame.getState().profile.home;
  // a point `km` east of home is close enough for an estimate
  const from = { lat: home.lat, lon: home.lon + km / (111 * Math.max(0.2, Math.cos((home.lat * Math.PI) / 180))), label: '' };
  const plan = planShipment({ seed: 'eta', placedAt: 0, handlingMin, speed, item, from, to: home, auth: false, intl });
  return Math.max(1, Math.round(plan.totalMin));
}
