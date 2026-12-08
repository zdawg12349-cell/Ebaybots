import { getBot } from '../bots/botGen';
import type { Personality } from '../bots/botGen';
import { hashStr, rand01, WORLD_SEED } from '../lib/rng';
import { round2 } from '../pricing/market';
import { addLedger, useGame } from '../store/game';
import type { Sale } from '../store/types';
import type { Listing, UserListing } from '../sim/types';

/*
 * Charity listings, like the giving programs on real marketplaces: the seller picks a charity and
 * a share of the sale price (10–100%) that goes to it when the item sells.
 *
 * The share is taken from the sale price when the item sells (shipping isn't shared), the final
 * value fee is credited on the donated part, and buyers like it: the listing gets more views and
 * buyers will pay a little more (2% at 10%, up to 5% at 100%). The bump is always smaller than
 * the donation, so giving to charity never makes money; it just sells a bit faster and does some
 * good. If the order is refunded, the donation comes back in proportion.
 *
 * The charities are made up for the game.
 */

export interface Charity {
  id: string;
  name: string;
  cause: string;
}

export const CHARITIES: Charity[] = [
  { id: 'paws', name: 'Botville Animal Rescue', cause: 'shelters and rehomes stray cats and dogs' },
  { id: 'readers', name: 'Little Coders Reading Fund', cause: 'books and reading clubs for kids' },
  { id: 'pantry', name: 'Gearwood Community Pantry', cause: 'groceries for families in need' },
  { id: 'rivers', name: 'Bluewater River Cleanup', cause: 'cleans up rivers and shorelines' },
  { id: 'repair', name: 'Second Life Repair Café', cause: 'free repair workshops that keep things out of landfill' },
];

/** Shares of the sale price a seller can give. */
export const CHARITY_PCTS = [0.1, 0.25, 0.5, 1];

/** What a buyer can add at checkout, as a share of the order total. */
export const CHECKOUT_DONATION_PCTS = [0.1, 0.15, 0.2, 0.25, 0.5, 0.75, 1];

/** A checkout donation: `pct` of the order total, on top of it. 0 if the choice isn't valid. */
export function checkoutDonation(orderTotal: number, charityId: string | undefined, pct: number | undefined): number {
  if (!charityId || !charityById(charityId) || !pct || !CHECKOUT_DONATION_PCTS.includes(pct)) return 0;
  return round2(Math.max(0, orderTotal) * pct);
}

export function charityById(id: string): Charity | undefined {
  return CHARITIES.find((c) => c.id === id);
}

/** How much more buyers will pay for a charity listing (always less than the share donated). */
export function charityBoost(pct: number): number {
  return pct > 0 ? round2((0.02 + 0.03 * Math.min(1, pct)) * 1000) / 1000 : 0;
}

const BOT_RATE: Record<Personality, number> = {
  honest: 0.06,
  premium: 0.05,
  collector: 0.05,
  impatient: 0.02,
  bargain: 0.02,
  flipper: 0.015,
  lowballer: 0.01,
  sketchy: 0,
  scammer: 0,
};

/** The charity a listing supports, if any (the player's from the Sell form; some bot sellers' too). */
export function listingCharity(L: Listing): { id: string; pct: number } | null {
  if (L.kind === 'user') {
    const c = (L as UserListing).charity;
    return c && c.pct > 0 && charityById(c.id) ? c : null;
  }
  const b = getBot(L.sellerId);
  if (!b) return null;
  const h = hashStr(L.id);
  if (rand01(WORLD_SEED, h, 0xc4a1) >= BOT_RATE[b.personality]) return null;
  const c = CHARITIES[Math.floor(rand01(WORLD_SEED, h, 0xc4a2) * CHARITIES.length)];
  const pct = CHARITY_PCTS[Math.floor(rand01(WORLD_SEED, h, 0xc4a3) * CHARITY_PCTS.length)];
  return { id: c.id, pct };
}

/** The donation and the final value fee once the donated part is credited. */
export function charitySplit(price: number, shipping: number, fvf: number, pct: number): { donation: number; fvf: number } {
  const donation = round2(price * Math.min(1, Math.max(0, pct)));
  const gross = Math.max(0.01, price + shipping);
  return { donation, fvf: round2(fvf * (1 - donation / gross)) };
}

/** A refunded order takes back the matching share of its donation (never more than was given). */
export function reverseDonation(sale: Sale, frac: number, ref: string): void {
  const d = sale.donation;
  if (!d || d.amount <= 0) return;
  const cur = useGame.getState().sales.find((x) => x.id === sale.id)?.donation;
  const already = cur?.reversed ?? 0;
  const back = round2(Math.min(d.amount - already, d.amount * Math.min(1, frac)));
  if (back <= 0) return;
  useGame.setState((s) => {
    const x = s.sales.find((y) => y.id === sale.id);
    if (x?.donation) x.donation.reversed = round2(already + back);
  });
  addLedger('donation', back, `Donation returned for refunded order · ${sale.title}`, ref);
}

/** Total the player has given to charity (net of refunds). */
export function totalDonated(): number {
  return round2(
    -useGame
      .getState()
      .ledger.filter((e) => e.type === 'donation')
      .reduce((a, e) => a + e.amount, 0),
  );
}
