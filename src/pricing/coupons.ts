import type { Listing, ListingCoupon } from '../sim/types';
import { isSaleEvent } from './deals';

/*
 * Listing coupons: a code in the listing's title, "(Use code SAVE5 for $5 off)", that takes a
 * fixed amount off that one listing's Buy It Now price at checkout. Not a store-wide coupon: a
 * code only works on the listing it's in.
 *
 * Bot sellers: some put one on a fixed-price listing (never on a seller-run sale, a listing
 * they've already cut the price of, or one that would end up under ~90% of the going rate, so a
 * code is a small saving, not a flip).
 *
 * The player: on their own active Buy It Now listing they name a code, pick an amount, and pay
 * that amount up front. It funds the buyer's discount: when a buyer uses it the player still
 * gets their full price, so the coupon is only ever paid for once; if the listing ends without
 * the coupon being used the money comes back. Buyers only see a coupon that's in the title
 * ("Auto add" puts it there), and a visible one makes them more likely to buy.
 */

export const TITLE_MAX = 80;
/** A player coupon can take at most this share off the price. */
export const COUPON_MAX_PCT = 0.3;

const TEXT_RE = /\s*\(Use (?:code|coupon) [A-Z0-9]{3,12} for \$\d+(?:\.\d{1,2})? off\)/gi;

function amount(off: number): string {
  return Number.isInteger(off) ? String(off) : off.toFixed(2);
}

/** "(Use coupon SAVE5 for $5 off)" */
export function couponText(code: string, off: number, word: 'code' | 'coupon' = 'coupon'): string {
  return `(Use ${word} ${code} for $${amount(off)} off)`;
}

/** The title without any coupon text. */
export function stripCouponText(title: string): string {
  return title.replace(TEXT_RE, '').trim();
}

/** Put coupon text at the end of a title, shortening the title (at a word) if it wouldn't fit. */
export function fitCouponText(title: string, text: string, max = TITLE_MAX): { title: string; shortened: boolean } {
  const base = stripCouponText(title);
  if (base.length + 1 + text.length <= max) return { title: `${base} ${text}`, shortened: false };
  let cut = base.slice(0, Math.max(0, max - text.length - 1));
  const sp = cut.lastIndexOf(' ');
  if (sp > 10) cut = cut.slice(0, sp);
  cut = cut.replace(/[\s,;:–—-]+$/, '');
  return { title: `${cut} ${text}`, shortened: true };
}

/** Upper-case letters and digits only. */
export function normalizeCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Why a code name isn't allowed (null if it's fine). */
export function codeError(code: string): string | null {
  if (code.length < 3) return 'Use at least 3 letters or numbers.';
  if (code.length > 12) return 'Use at most 12 letters or numbers.';
  return null;
}

/** The listing's coupon, while it can still be used. */
export function listingCoupon(L: Listing): ListingCoupon | null {
  const c = L.coupon;
  if (!c || c.used || L.format !== 'bin' || isSaleEvent(L)) return null;
  return c;
}

/** Can buyers see the coupon? (It has to be in the title.) */
export function couponVisible(L: Listing): boolean {
  const c = listingCoupon(L);
  return !!c && new RegExp(`\\b${c.code}\\b`, 'i').test(L.title);
}

/** What a buyer who uses the visible coupon pays for the item. */
export function buyerPrice(L: Listing): number {
  const c = couponVisible(L) ? listingCoupon(L)! : null;
  return c ? Math.max(0.99, Math.round((L.price - c.off) * 100) / 100) : L.price;
}

/** The amount a code takes off this listing (0 if it doesn't match). */
export function couponOff(L: Listing, code: string): number {
  const c = listingCoupon(L);
  return c && c.code === normalizeCode(code) ? c.off : 0;
}
