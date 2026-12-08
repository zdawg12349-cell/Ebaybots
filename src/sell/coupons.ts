import { round2 } from '../pricing/market';
import { useGame, simNow, addLedger, money } from '../store/game';
import { codeError, couponText, couponVisible, fitCouponText, normalizeCode, stripCouponText, COUPON_MAX_PCT, buyerPrice } from '../pricing/coupons';
import type { UserListing } from '../sim/types';

/*
 * The player's coupons on their own listings (see pricing/coupons.ts for the idea).
 *
 * Money: the coupon's amount is paid when it's made. When a buyer uses it, that money pays for
 * their discount (the sale is at the lower price and the coupon money is credited back), so the
 * player pays for the discount exactly once. If the listing ends, is sold another way (an offer,
 * an auction) or the coupon is removed, the money comes back.
 */

function activeBin(id: string): UserListing | null {
  const L = useGame.getState().listings.find((l) => l.id === id);
  return L && L.status === 'active' && L.format === 'bin' && simNow() < L.end ? L : null;
}

export function createCoupon(listingId: string, rawCode: string, offIn: number): { ok: boolean; error?: string } {
  const L = activeBin(listingId);
  if (!L) return { ok: false, error: 'Coupons are for active Buy It Now listings.' };
  if (L.coupon && !L.coupon.used) return { ok: false, error: 'This listing already has a coupon. Remove it first to make a new one.' };
  const code = normalizeCode(rawCode);
  const bad = codeError(code);
  if (bad) return { ok: false, error: bad };
  const off = round2(offIn);
  if (!(off >= 1)) return { ok: false, error: 'A coupon takes at least $1 off.' };
  const max = Math.floor(L.price * COUPON_MAX_PCT * 100) / 100;
  if (off > max) return { ok: false, error: `A coupon can take at most 30% off (${money(max)} on this listing).` };
  if (off > useGame.getState().wallet + 1e-6) return { ok: false, error: `You need ${money(off)} to make this coupon.` };
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId)!;
    x.coupon = { code, off, paid: off, createdAt: simNow() };
  });
  addLedger('coupon', -off, `Coupon ${code} for ${money(off)} off · ${stripCouponText(L.title)}`, listingId);
  return { ok: true };
}

/** "Auto add": put "(Use coupon CODE for $X off)" at the end of the title. */
export function addCouponToTitle(listingId: string): { ok: boolean; error?: string; shortened?: boolean } {
  const L = activeBin(listingId);
  if (!L?.coupon || L.coupon.used) return { ok: false, error: 'Make a coupon first.' };
  const { title, shortened } = fitCouponText(L.title, couponText(L.coupon.code, L.coupon.off, 'coupon'));
  useGame.setState((s) => {
    s.listings.find((l) => l.id === listingId)!.title = title;
  });
  return { ok: true, shortened };
}

function refund(L: UserListing, why: string): void {
  const c = L.coupon;
  if (!c || c.used) return;
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === L.id);
    if (x?.coupon) x.coupon.used = true;
  });
  if (c.paid) addLedger('coupon', c.paid, `Coupon ${c.code} ${why}: ${money(c.paid)} back`, L.id);
}

/** Take the coupon off (and out of the title); its money comes back. */
export function removeCoupon(listingId: string): { ok: boolean; error?: string } {
  const L = useGame.getState().listings.find((l) => l.id === listingId);
  if (!L?.coupon || L.coupon.used) return { ok: false, error: 'There’s no coupon to remove.' };
  refund(L, 'removed');
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId)!;
    x.title = stripCouponText(x.title);
    x.coupon = undefined;
  });
  return { ok: true };
}

/** Unused coupons on listings that are no longer up: the money comes back. */
export function settleEndedCoupons(): void {
  for (const L of useGame.getState().listings) if (L.status !== 'active' && L.coupon && !L.coupon.used) refund(L, 'wasn’t used');
}

/**
 * A sale of one of the player's listings: the price the buyer pays once a visible coupon is
 * applied (Buy It Now at the listed price only), and what happens to the coupon.
 */
export function couponAtSale(L: UserListing, price: number, via: string): { price: number; used?: { code: string; off: number } } {
  const c = L.coupon;
  if (!c || c.used || !c.paid) return { price };
  if (via === 'bin' && couponVisible(L) && price >= L.price - 0.005) {
    const pays = buyerPrice(L);
    return { price: pays, used: { code: c.code, off: round2(L.price - pays) } };
  }
  return { price };
}

/** After the sale is recorded: the coupon money pays the buyer's discount, or comes back. */
export function settleCouponAfterSale(listingId: string, used: { code: string; off: number } | undefined, buyer: string): void {
  const L = useGame.getState().listings.find((l) => l.id === listingId);
  if (!L?.coupon || L.coupon.used || !L.coupon.paid) return;
  if (!used) return refund(L, 'wasn’t used (sold another way)');
  const paid = L.coupon.paid;
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId);
    if (x?.coupon) x.coupon.used = true;
  });
  // the money paid for the coupon covers the buyer's discount; any part not needed comes back
  addLedger('coupon', paid, `Coupon ${used.code} paid ${buyer}’s ${money(used.off)} discount${paid > used.off + 0.005 ? ` (and ${money(paid - used.off)} unused came back)` : ''}`, listingId);
}
