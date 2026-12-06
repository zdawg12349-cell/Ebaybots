import { useGame, simNow, addLedger, notify, money } from '../store/game';
import { HOUR, MIN } from '../pricing/market';
import type { UserListing } from '../sim/types';

/*
 * Promotion packages for the player's own listings (auctions or Buy It Now). A one-time
 * payment, made through the same simulated card checkout as purchases, buys a stretch of
 * extra visibility: more buyers see the listing and it ranks higher. It never makes anyone
 * pay more than the item is worth to them, so a bad price still won't sell.
 */

export type PromoPlanId = 'boost' | 'spotlight' | 'featured' | 'premium';

export interface PromoPlan {
  id: PromoPlanId;
  price: number;
  name: string;
  /** how long it lasts, in sim hours (or until the listing ends) */
  hours: number;
  /** multiplier on how many buyers find the listing */
  reach: number;
  /** added to its search ranking */
  rank: number;
  /** pinned among the sponsored results at the top of search */
  pinned: boolean;
  /** shown in the home page's sponsored row */
  home: boolean;
  /** highlighted card in results */
  highlight: boolean;
  tagline: string;
  perks: string[];
}

export const PROMO_PLANS: PromoPlan[] = [
  {
    id: 'boost',
    price: 5,
    name: 'Boost',
    hours: 24,
    reach: 1.3,
    rank: 0.15,
    pinned: false,
    home: false,
    highlight: false,
    tagline: 'A small nudge for a day',
    perks: ['About 30% more buyers see it', 'A little higher in search results', '“Sponsored” label in search', 'Lasts 1 day'],
  },
  {
    id: 'spotlight',
    price: 10,
    name: 'Spotlight',
    hours: 72,
    reach: 1.6,
    rank: 0.35,
    pinned: false,
    home: false,
    highlight: false,
    tagline: 'Steady extra traffic',
    perks: ['About 60% more buyers see it', 'Noticeably higher in search results', 'Shown with similar items on other listings', 'Lasts 3 days'],
  },
  {
    id: 'featured',
    price: 15,
    name: 'Featured',
    hours: 120,
    reach: 2.0,
    rank: 0.6,
    pinned: true,
    home: true,
    highlight: false,
    tagline: 'Top of search and the home page',
    perks: ['About twice as many buyers see it', 'Pinned in the sponsored spots at the top of search', 'Shown in “Sponsored items” on the home page', 'Lasts 5 days'],
  },
  {
    id: 'premium',
    price: 20,
    name: 'Premium',
    hours: 168,
    reach: 2.5,
    rank: 0.9,
    pinned: true,
    home: true,
    highlight: true,
    tagline: 'Everything, for a full week',
    perks: ['About 2.5× as many buyers see it', 'First of the sponsored spots at the top of search', 'Home page placement and a highlighted card', 'Lasts 7 days'],
  },
];

export function promoPlan(id: string | undefined): PromoPlan | undefined {
  return PROMO_PLANS.find((p) => p.id === id);
}

/** The listing's promotion if it's running right now. */
export function activePromo(L: Pick<UserListing, 'promo'>, t = simNow()): PromoPlan | null {
  if (!L.promo || t >= L.promo.until) return null;
  return promoPlan(L.promo.plan) ?? null;
}

/** How many more buyers find the listing right now because of its promotion. */
export function promoReach(L: Pick<UserListing, 'promo'>, t = simNow()): number {
  return activePromo(L, t)?.reach ?? 1;
}

/** Why this listing can't take this package right now (null = it can). */
export function promoBlocker(L: UserListing | undefined, planId: PromoPlanId, now = simNow()): string | null {
  if (!L || L.status !== 'active') return 'Only active listings can be promoted.';
  if (L.end - now < 2 * MIN) return 'This listing ends too soon to promote.';
  const plan = promoPlan(planId);
  if (!plan) return 'Pick a promotion package.';
  const cur = activePromo(L, now);
  if (cur && cur.price >= plan.price) return `This listing already has ${cur.name} running. You can upgrade to a bigger package.`;
  return null;
}

/** Pay for a promotion package from the BotBay balance (after the simulated card check). */
export function buyPromotion(listingId: string, planId: PromoPlanId, cardLast4: string): { ok: boolean; error?: string } {
  const now = simNow();
  const st = useGame.getState();
  const L = st.listings.find((l) => l.id === listingId);
  const blocked = promoBlocker(L, planId, now);
  if (blocked) return { ok: false, error: blocked };
  const plan = promoPlan(planId)!;
  if (st.wallet + 1e-6 < plan.price) return { ok: false, error: `Insufficient BotBay balance: ${plan.name} costs ${money(plan.price)} and you have ${money(st.wallet)}.` };
  addLedger('fee_promo', -plan.price, `Promotion: ${plan.name} (card •••• ${cardLast4.slice(-4)}) · ${L!.title}`, listingId);
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId)!;
    x.promo = { plan: plan.id, boughtAt: now, until: now + plan.hours * HOUR, paid: plan.price };
    x.promoted = true;
    x.promoRate = 0;
  });
  notify(
    'system',
    `${plan.name} promotion is live`,
    `${L!.title} · more buyers will see it for the next ${plan.hours >= 48 ? `${plan.hours / 24} days` : `${plan.hours} hours`}.`,
    `/itm/${listingId}`,
    {
      toast: false,
    },
  );
  return { ok: true };
}

/** End promotions whose time is up. */
export function expirePromotions(now: number): void {
  const due = useGame.getState().listings.filter((l) => l.promoted && (!l.promo || now >= l.promo.until));
  if (!due.length) return;
  useGame.setState((s) => {
    for (const d of due) {
      const x = s.listings.find((l) => l.id === d.id);
      if (x) x.promoted = false;
    }
  });
  for (const d of due)
    if (d.status === 'active' && d.promo) notify('system', 'Your promotion ended', `${promoPlan(d.promo.plan)?.name ?? 'Promotion'} on ${d.title} has finished.`, `/promote/${d.id}`, { toast: false });
}
