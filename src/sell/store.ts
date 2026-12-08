import { getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { DAY, MIN, round2 } from '../pricing/market';
import { useGame, simNow, addLedger, notify, money, gameSalt } from '../store/game';
import type { GameState, Store, StoreTheme } from '../store/types';
import { mySellerLevel } from '../sim/market';

/*
 * The player's store, like the store subscriptions on real marketplaces.
 *
 * How to get one: sell at least 3 items that reach their buyers (so you're no longer a "new"
 * seller) while staying in good standing, then open it in Seller Hub › Store. It costs a weekly
 * subscription, paid up front and renewed automatically while you have the money; turn renewal
 * off and it closes at the end of the paid week. Nothing is ever owed: if a renewal can't be paid
 * the store just closes, and you can reopen it later (your followers wait for you).
 *
 * What it gives you:
 *  - your own store page (/str/your-store): name, about text, a banner colour, featured items and
 *    all your listings with search and categories;
 *  - followers: some buyers follow your store after buying from you, and when you list something
 *    new they hear about it and come to look (they buy only if the price is right for them);
 *  - 5% off the final value fee while the store is open (on top of Top Rated Plus).
 * None of it makes money by itself: it brings buyers to look, at market prices.
 */

export const STORE_FEE = 9.95;
export const STORE_PERIOD = 7 * DAY;
export const STORE_FVF_DISCOUNT = 0.05;
export const STORE_MIN_SALES = 3;
export const MAX_FEATURED = 4;
/** the most followers who come to look at one new listing */
export const MAX_FOLLOWER_VISITS = 6;
export const STORE_THEMES: StoreTheme[] = ['teal', 'violet', 'orange', 'pink', 'slate'];

export function storeOpen(st: GameState = useGame.getState()): boolean {
  return st.store?.status === 'open';
}

/** Sales that reached their buyer (and weren't returned or cancelled). */
export function deliveredSales(st: GameState = useGame.getState()): number {
  return st.sales.filter((x) => x.status === 'completed' || x.status === 'delivered').length;
}

export interface StoreRequirements {
  sales: number;
  salesOk: boolean;
  standing: ReturnType<typeof mySellerLevel>;
  standingOk: boolean;
  moneyOk: boolean;
  met: boolean;
}

export function storeRequirements(): StoreRequirements {
  const st = useGame.getState();
  const sales = deliveredSales(st);
  const standing = mySellerLevel();
  const salesOk = sales >= STORE_MIN_SALES;
  const standingOk = standing === 'above' || standing === 'top';
  const moneyOk = st.wallet + 1e-6 >= STORE_FEE;
  return { sales, salesOk, standing, standingOk, moneyOk, met: salesOk && standingOk && moneyOk };
}

export function storeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'my-store'
  );
}

function checkDetails(name: string, about: string, theme: string): string | null {
  const n = name.trim();
  if (n.length < 3) return 'Give your store a name (at least 3 characters).';
  if (n.length > 30) return 'Store names can be up to 30 characters.';
  if (!/[a-z0-9]/i.test(n)) return 'Use some letters or numbers in the name.';
  if (about.trim().length > 300) return 'Keep the about text to 300 characters.';
  if (!STORE_THEMES.includes(theme as StoreTheme)) return 'Pick a banner colour.';
  return null;
}

/** Open (or reopen) the store: pays the first week. */
export function openStore(name: string, about: string, theme: StoreTheme): { ok: boolean; error?: string } {
  if (storeOpen()) return { ok: false, error: 'Your store is already open.' };
  const req = storeRequirements();
  if (!req.salesOk) return { ok: false, error: `Sell ${STORE_MIN_SALES - req.sales} more item${STORE_MIN_SALES - req.sales === 1 ? '' : 's'} that reach their buyers first.` };
  if (!req.standingOk) return { ok: false, error: 'Your seller standing needs to be good to open a store (fewer late shipments and claims).' };
  if (!req.moneyOk) return { ok: false, error: `The first week costs ${money(STORE_FEE)}.` };
  const bad = checkDetails(name, about, theme);
  if (bad) return { ok: false, error: bad };
  const now = simNow();
  useGame.setState((s) => {
    const prev = s.store;
    s.store = {
      name: name.trim(),
      slug: storeSlug(name),
      about: about.trim(),
      theme,
      openedAt: now,
      paidUntil: now + STORE_PERIOD,
      autoRenew: true,
      status: 'open',
      featured: (prev?.featured ?? []).filter((id) => s.listings.some((l) => l.id === id && l.status === 'active')),
      followers: prev?.followers ?? [],
    };
  });
  addLedger('store', -STORE_FEE, `Store subscription: ${name.trim()} (1 week)`);
  notify('system', '🏪 Your store is open', `${name.trim()} is live. Followers will hear about your new listings.`, `/str/${storeSlug(name)}`);
  return { ok: true };
}

export function updateStore(name: string, about: string, theme: StoreTheme): { ok: boolean; error?: string } {
  if (!useGame.getState().store) return { ok: false, error: 'Open a store first.' };
  const bad = checkDetails(name, about, theme);
  if (bad) return { ok: false, error: bad };
  useGame.setState((s) => {
    Object.assign(s.store!, { name: name.trim(), slug: storeSlug(name), about: about.trim(), theme });
  });
  return { ok: true };
}

export function setAutoRenew(on: boolean): void {
  useGame.setState((s) => {
    if (s.store) s.store.autoRenew = on;
  });
}

/** Pick up to 4 of your active listings to show at the top of the store. */
export function setFeatured(ids: string[]): { ok: boolean; error?: string } {
  if (!useGame.getState().store) return { ok: false, error: 'Open a store first.' };
  if (ids.length > MAX_FEATURED) return { ok: false, error: `Feature up to ${MAX_FEATURED} items.` };
  const st = useGame.getState();
  const ok = ids.filter((id, i) => ids.indexOf(id) === i && st.listings.some((l) => l.id === id && l.status === 'active'));
  useGame.setState((s) => {
    s.store!.featured = ok;
  });
  return { ok: true };
}

/** Renewals: each paid week rolls over if renewal is on and there's money; otherwise the store closes. */
export function processStore(now = simNow()): void {
  for (let guard = 0; guard < 60; guard++) {
    const st = useGame.getState();
    const s = st.store;
    if (!s || s.status !== 'open' || s.paidUntil > now) break;
    if (s.autoRenew && st.wallet + 1e-6 >= STORE_FEE) {
      useGame.setState((g) => {
        g.store!.paidUntil += STORE_PERIOD;
      });
      addLedger('store', -STORE_FEE, `Store subscription renewed: ${s.name} (1 week)`);
      continue;
    }
    const at = s.paidUntil;
    useGame.setState((g) => {
      g.store!.status = 'closed';
      g.store!.closedAt = at;
    });
    notify(
      'system',
      '🏪 Your store closed',
      s.autoRenew
        ? `There wasn’t ${money(STORE_FEE)} for the next week, so ${s.name} closed. Reopen it any time in Seller Hub › Store.`
        : `${s.name} closed at the end of the paid week. Reopen it any time in Seller Hub › Store.`,
      '/sh/store',
    );
    break;
  }
  // featured items that sold or ended drop off
  const s = useGame.getState().store;
  if (s?.featured.length) {
    const live = s.featured.filter((id) => useGame.getState().listings.some((l) => l.id === id && l.status === 'active'));
    if (live.length !== s.featured.length)
      useGame.setState((g) => {
        g.store!.featured = live;
      });
  }
}

/** After a sale: a buyer who liked buying from you may follow the store. */
export function maybeFollow(buyerId: string, saleId: string): boolean {
  const st = useGame.getState();
  if (!storeOpen(st) || st.store!.followers.includes(buyerId)) return false;
  const b = getBot(buyerId);
  if (!b || b.personality === 'scammer') return false;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(saleId), gameSalt(), 0x5f0));
  if (!r.chance(b.personality === 'collector' ? 0.5 : 0.3)) return false;
  useGame.setState((s) => {
    if (s.store && !s.store.followers.includes(buyerId)) s.store.followers.push(buyerId);
  });
  notify(
    'system',
    `${b.handle} followed your store`,
    `They’ll hear about your new listings. ${useGame.getState().store!.followers.length} follower${useGame.getState().store!.followers.length === 1 ? '' : 's'} now.`,
    '/sh/store',
    { toast: false },
  );
  return true;
}

/**
 * A new listing while the store is open: followers interested in that kind of thing hear about it
 * and come to look over the next few minutes (they buy, offer or bid by the usual rules).
 */
export function alertFollowers(listingId: string): number {
  const st = useGame.getState();
  const L = st.listings.find((l) => l.id === listingId);
  if (!L || !storeOpen(st) || !st.store!.followers.length) return 0;
  const topId = getItem(L.itemId).topId;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(listingId), gameSalt(), 0xa1e));
  const now = simNow();
  const visits: { id: string; at: number }[] = [];
  for (const id of st.store!.followers) {
    if (visits.length >= MAX_FOLLOWER_VISITS) break;
    const b = getBot(id);
    if (!b) continue;
    if (r.chance(b.interests.includes(topId) ? 0.6 : 0.1)) visits.push({ id, at: now + round2(r.float(1, 20) * MIN) });
  }
  if (!visits.length) return 0;
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === listingId)!;
    x.pendingBuyers = [...(x.pendingBuyers ?? []).filter((p) => !visits.some((v) => v.id === p.id)), ...visits];
  });
  return visits.length;
}

/** The store, as anyone can see it. */
export function storeBySlug(slug: string): Store | null {
  const s = useGame.getState().store;
  return s && s.slug === slug ? s : null;
}
