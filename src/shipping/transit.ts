import { CONDITION_RANK } from '../catalog';
import type { Condition, ItemType } from '../catalog/types';
import { rand01 } from '../lib/rng';
import { round2 } from '../pricing/market';

/*
 * Things that go wrong on the way, as they do with real parcels: now and then a package is lost
 * in the network, or arrives with the item damaged. It's rare (about 1 in 100), more likely for
 * fragile items, international routes and sellers who pack badly.
 *
 * As a buyer, the Money Back Guarantee covers it: a lost package is refunded in full, and a
 * damaged item can be sent back for a full refund.
 *
 * As a seller, the player can add shipping insurance to a label. The premium is priced a little
 * above the expected cost of what it covers, so it is peace of mind and never a way to make
 * money: an insured lost or damaged parcel ends exactly like a normal sale (the insurer pays the
 * buyer back; the player keeps the sale), and an uninsured one costs the player the refund.
 */

export interface TransitOdds {
  lost: number;
  damaged: number;
}

export function transitOdds(item: ItemType, opts: { intl?: boolean; badPacker?: boolean; freight?: boolean } = {}): TransitOdds {
  const lost = opts.intl ? 0.02 : 0.008;
  let damaged = 0.008 * (0.5 + item.fragility) * (opts.freight ? 1.3 : 1);
  if (opts.badPacker) damaged *= 2;
  return { lost, damaged: Math.min(0.05, damaged) };
}

/** What happens to this parcel, from a hash the player can't see or steer. */
export function rollTransit(odds: TransitOdds, ...seed: number[]): 'lost' | 'damaged' | undefined {
  const u = rand01(...seed, 0x7a2b);
  if (u < odds.lost) return 'lost';
  if (u < odds.lost + odds.damaged) return 'damaged';
  return undefined;
}

/** Shipping insurance for a parcel worth `value`: 30% over the expected payout, at least $0.99. */
export function insurancePremium(value: number, odds: TransitOdds): number {
  return round2(Math.max(0.99, value * (odds.lost + odds.damaged) * 1.3));
}

const BY_RANK: Condition[] = ['PARTS', 'FAIR', 'USED', 'LIKE_NEW', 'NEW_OTHER', 'NEW_IN_BOX'];

/** The condition an item is in after being knocked about in transit (one step worse, two if fragile). */
export function damagedCondition(c: Condition, fragility: number): Condition {
  return BY_RANK[Math.max(0, CONDITION_RANK[c] - (fragility > 0.7 ? 2 : 1))];
}
