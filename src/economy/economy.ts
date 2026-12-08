import { getItem } from '../catalog';
import { fairValue, round2 } from '../pricing/market';
import { useGame, simNow, notify } from '../store/game';
import { startingWorth } from '../inventory/inventory';
import type { GameState, Sale } from '../store/types';
import { mySellerLevel } from '../sim/market';
import { gradeFactor } from '../pricing/grades';
import { storeOpen, STORE_FVF_DISCOUNT } from '../sell/store';
import { payLaterOwed } from '../checkout/payLater';
import { ME } from '../sim/auction';

/* ───────────────────────── fees ───────────────────────── */

export const FVF_RATE = 0.13;

export interface FeeBreakdown {
  gross: number;
  fvf: number;
  promo: number;
  net: number;
}

/** Top Rated Plus listings pay this much less final value fee. */
export const TRP_DISCOUNT = 0.1;

/**
 * Final value fee is charged on the total amount (item + shipping), like the real thing.
 * `fvfDiscount` is the Top Rated Plus discount (0.1 = 10% off the fee) when it applies.
 */
/** The player's final value fee discount: Top Rated Plus and an open store (5%) stack. */
export function fvfDiscountFor(trp: boolean): number {
  const store = storeOpen() ? STORE_FVF_DISCOUNT : 0;
  return Math.round((1 - (1 - (trp ? TRP_DISCOUNT : 0)) * (1 - store)) * 10000) / 10000;
}

/** "13%", "11.7%, Top Rated Plus", "12.4%, store" … */
export function fvfLabel(trp: boolean): string {
  const d = fvfDiscountFor(trp);
  const why = [trp && 'Top Rated Plus', storeOpen() && 'store'].filter(Boolean).join(' + ');
  return `${Math.round(FVF_RATE * 100 * (1 - d) * 10) / 10}%${why ? `, ${why}` : ''}`;
}

export function sellerFees(price: number, shipping: number, promoRate: number, fvfDiscount = 0): FeeBreakdown {
  const gross = round2(price + shipping);
  const fvf = round2(gross * FVF_RATE * (1 - fvfDiscount));
  const promo = round2(price * (promoRate / 100));
  return { gross, fvf, promo, net: round2(gross - fvf - promo) };
}

/* ───────────────────────── selling limits (new sellers start small) ───────────────────────── */

/** Selling limits by seller level: how many listings can be active at once, and their total asking value. */
export const SELLING_LIMITS: Record<'new' | 'below' | 'above' | 'top', { items: number; amount: number }> = {
  new: { items: 25, amount: 6000 },
  below: { items: 15, amount: 2500 },
  above: { items: 60, amount: 15000 },
  top: { items: 200, amount: 50000 },
};

export function sellingLimits(): { items: number; amount: number } {
  return SELLING_LIMITS[mySellerLevel()];
}

/* ───────────────────────── stats ───────────────────────── */

export interface Flip {
  title: string;
  cost: number;
  net: number;
  profit: number;
  saleId: string;
  itemId: number;
}

export function saleProfit(s: Sale): number {
  return round2(s.net - s.label - s.costBasis);
}

export function computeStats(st: GameState = useGame.getState()) {
  const now = simNow();
  const invValue = st.inventory
    .filter((i) => !i.soldAt && !i.listingId)
    .reduce(
      (a, i) =>
        a +
        fairValue(getItem(i.wrongItemId ?? i.itemId), i.condition, now) * gradeFactor(i) * (i.scam === 'knockoff' ? 0.1 : i.scam === 'printout' || i.scam === 'bricks' || i.scam === 'empty' ? 0 : 1),
      0,
    );
  const listedValue = st.inventory
    .filter((i) => !i.soldAt && i.listingId)
    .reduce((a, i) => a + fairValue(getItem(i.wrongItemId ?? i.itemId), i.condition, now) * gradeFactor(i) * (i.scam ? 0.1 : 1), 0);
  // paid-for items not yet in inventory (on the way / awaiting a decision) count at their fair value when bought
  const pendingValue = st.purchases.filter((p) => !p.invId && p.status !== 'auth_failed' && p.decision !== 'refunded' && p.decision !== 'returned').reduce((a, p) => a + p.fairAtPurchase, 0);
  const spent = -st.ledger.filter((l) => l.type === 'purchase').reduce((a, l) => a + l.amount, 0);
  const refunds = st.ledger.filter((l) => l.type === 'refund_in').reduce((a, l) => a + l.amount, 0);
  const earned = st.ledger.filter((l) => l.type === 'sale').reduce((a, l) => a + l.amount, 0);
  const fees = -st.ledger.filter((l) => l.type === 'fee_fvf' || l.type === 'fee_promo' || l.type === 'label').reduce((a, l) => a + l.amount, 0);
  const valid = st.sales.filter((s) => s.status !== 'cancelled' && s.status !== 'returned');
  const flips: Flip[] = valid
    .filter((s) => s.invId)
    .map((s) => ({ title: s.title, cost: s.costBasis, net: round2(s.net - s.label), profit: saleProfit(s), saleId: s.id, itemId: s.itemId }))
    .sort((a, b) => b.profit - a.profit);
  const realized = round2(flips.reduce((a, f) => a + f.profit, 0));
  // what's still owed on Pay in 4 is money you don't have yet
  const netWorth = round2(st.wallet + st.botbucks + invValue + listedValue + pendingValue - payLaterOwed(st));
  // profit is measured from day one's net worth, so the closet you start with isn't counted as a gain
  const startWorth = st.stats.startWorth ?? startingWorth(st.inventory.filter((i) => i.source === 'closet'));
  const scamsAvoided = st.stats.scamsReported + st.purchases.filter((p) => p.status === 'auth_failed').length;
  return {
    netWorth,
    startWorth,
    pl: round2(netWorth - startWorth),
    wallet: st.wallet,
    invValue: round2(invValue + listedValue + pendingValue),
    pendingValue: round2(pendingValue),
    spent: round2(spent),
    refunds: round2(refunds),
    earned: round2(earned),
    fees: round2(fees),
    realized,
    flips,
    salesCount: valid.length,
    purchasesCount: st.purchases.length,
    scamsAvoided,
    scamsFallenFor: st.stats.scamsFallenFor,
    sellerLevel: mySellerLevel(),
    sellThrough: sellThroughRate(st),
  };
}

export function sellThroughRate(st: GameState = useGame.getState()): number {
  const ended = st.listings.filter((l) => l.status === 'sold' || l.status === 'unsold');
  if (!ended.length) return 0;
  return ended.filter((l) => l.status === 'sold').length / ended.length;
}

/** Wallet balance over time, reconstructed from the ledger (for the earnings chart). */
export function balanceSeries(st: GameState = useGame.getState()): { t: number; v: number }[] {
  const entries = [...st.ledger].reverse();
  let v = 0;
  const out: { t: number; v: number }[] = [];
  for (const e of entries) {
    v = round2(v + e.amount);
    out.push({ t: e.t, v });
  }
  return out;
}

/* ───────────────────────── achievements ───────────────────────── */

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string;
  test: (s: GameState) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_purchase', title: 'First Find', desc: 'Buy your first item.', icon: 'ShoppingBag', test: (s) => s.purchases.length >= 1 },
  { id: 'first_unbox', title: 'Unboxer', desc: 'Unbox your first package.', icon: 'PackageOpen', test: (s) => s.stats.unboxed >= 1 },
  { id: 'first_sale', title: 'Open for Business', desc: 'Make your first sale.', icon: 'BadgeDollarSign', test: (s) => s.sales.length >= 1 },
  { id: 'haggler', title: 'Haggler', desc: 'Get an offer accepted.', icon: 'Handshake', test: (s) => s.stats.offersAccepted >= 1 },
  { id: 'sniper', title: 'Last-Second Hero', desc: 'Win an auction with a bid in the final 10 seconds.', icon: 'Crosshair', test: (s) => s.stats.snipes >= 1 },
  {
    id: 'flip',
    title: 'Flip Master',
    desc: 'Sell an item for at least 30% profit over what you paid.',
    icon: 'TrendingUp',
    test: (s) => s.sales.some((x) => x.invId && x.costBasis > 0 && x.status !== 'returned' && x.status !== 'cancelled' && saleProfit(x) >= x.costBasis * 0.3),
  },
  { id: 'scam_spotter', title: 'Scam Spotter', desc: 'Report a listing that turns out to be a scam.', icon: 'ShieldAlert', test: (s) => s.stats.scamsReported >= 1 },
  { id: 'lesson', title: 'Lesson Learned', desc: 'Fall for a scam. It happens to the best of us.', icon: 'Frown', test: (s) => s.stats.scamsFallenFor >= 1 },
  { id: 'protected', title: 'Protected', desc: 'Win a BotBay Guarantee case.', icon: 'ShieldCheck', test: (s) => s.stats.casesWon >= 1 },
  {
    id: 'authenticated',
    title: 'Authenticated',
    desc: 'Receive an item verified by the Authenticity Guarantee.',
    icon: 'BadgeCheck',
    test: (s) => s.purchases.some((p) => p.auth && p.status === 'delivered'),
  },
  {
    id: 'caught',
    title: 'Caught in the Act',
    desc: 'The authentication center catches a fake before it reaches you.',
    icon: 'Siren',
    test: (s) => s.purchases.some((p) => p.status === 'auth_failed'),
  },
  { id: 'power_seller', title: 'Power Seller', desc: 'Complete 10 sales.', icon: 'Store', test: (s) => s.sales.filter((x) => x.status === 'completed').length >= 10 },
  { id: 'top_rated', title: 'Top Rated', desc: 'Reach Top Rated seller status.', icon: 'Award', test: () => mySellerLevel() === 'top' },
  { id: 'high_roller', title: 'High Roller', desc: 'Buy a single item over $1,000.', icon: 'Gem', test: (s) => s.purchases.some((p) => p.price >= 1000) },
  { id: 'collector', title: 'Collector', desc: 'Keep 10 items in your inventory at once.', icon: 'Boxes', test: (s) => s.inventory.filter((i) => !i.soldAt).length >= 10 },
  { id: 'window_shopper', title: 'Window Shopper', desc: 'Watch 10 items.', icon: 'Eye', test: (s) => s.watchlist.length >= 10 },
  { id: 'five_stars', title: 'Five Stars', desc: 'Receive 5 positive feedback ratings.', icon: 'Star', test: (s) => s.feedback.filter((f) => f.to === ME && f.rating === 'positive').length >= 5 },
  {
    id: 'chatterbox',
    title: 'Chatterbox',
    desc: 'Send 20 messages to other members.',
    icon: 'MessagesSquare',
    test: (s) => s.threads.reduce((a, t) => a + t.messages.filter((m) => m.from === ME).length, 0) >= 20,
  },
  {
    id: 'four_figures',
    title: 'Four Figures',
    desc: 'Earn $1,000 in realized flip profit.',
    icon: 'Trophy',
    test: (s) => s.sales.filter((x) => x.invId && x.status !== 'returned' && x.status !== 'cancelled').reduce((a, x) => a + saleProfit(x), 0) >= 1000,
  },
  {
    id: 'double_up',
    title: 'Double Up',
    desc: 'Double the net worth you started with.',
    icon: 'Rocket',
    test: (s) => {
      const c = computeStats(s);
      return c.netWorth >= 2 * c.startWorth;
    },
  },
];

export function checkAchievements(): void {
  const s = useGame.getState();
  const unlocked: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (s.achievements[a.id]) continue;
    try {
      if (a.test(s)) unlocked.push(a);
    } catch {
      /* ignore */
    }
  }
  if (!unlocked.length) return;
  const t = simNow();
  useGame.setState((st) => {
    for (const a of unlocked) st.achievements[a.id] = t;
  });
  for (const a of unlocked) notify('achievement', `🏆 Achievement unlocked: ${a.title}`, a.desc, '/my/stats');
}
