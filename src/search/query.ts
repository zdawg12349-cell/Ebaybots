import { getCatalog, getItem } from '../catalog';
import type { Condition } from '../catalog/types';
import { AUTH_THRESHOLD, CONDITION_LABEL } from '../catalog/types';
import { getBot } from '../bots/botGen';
import { useGame, simNow } from '../store/game';
import type { SearchFilters, SortKey } from '../store/types';
import type { Listing, UserListing } from '../sim/types';
import { activePromo } from '../sell/promote';
import { world, isActive, currentPrice, isUserListing, distanceFromHome, sellerOf, auctionFor } from '../sim/market';
import { scoreItems, tokenize } from './textIndex';
import { SLOT_COUNT } from '../sim/world';
import { lowPriceOf } from '../pricing/lowPrice';
import { pickupOf } from '../shipping/delivery';

const MODIFIERS: Record<string, (L: Listing) => boolean> = {
  new: (L) => L.condition === 'NEW_IN_BOX' || L.condition === 'NEW_OTHER',
  nib: (L) => L.condition === 'NEW_IN_BOX',
  used: (L) => L.condition === 'USED' || L.condition === 'LIKE_NEW' || L.condition === 'FAIR',
  broken: (L) => L.condition === 'PARTS',
  parts: (L) => L.condition === 'PARTS',
  refurbished: (L) => L.refurbished,
  refurb: (L) => L.refurbished,
  tested: (L) => /tested/i.test(L.title),
  mint: (L) => L.condition === 'LIKE_NEW' || /mint/i.test(L.title),
  auction: (L) => L.format === 'auction',
};

let catTouched: Int32Array | null = null;
let passTouched: Int32Array | null = null;

export interface SearchResult {
  listings: Listing[];
  total: number;
  ms: number;
  corrected: string | null;
  partial: boolean;
  facets: {
    categories: { id: string; name: string; count: number }[];
    conditions: { id: Condition; label: string; count: number }[];
    brands: { value: string; count: number }[];
    specifics: { name: string; values: { value: string; count: number }[] }[];
    formats: { auction: number; bin: number; offers: number };
  };
  sponsoredIds: Set<string>;
}

function passesFilters(L: Listing, f: SearchFilters, now: number, price: number): boolean {
  if (f.conditions?.length && !f.conditions.includes(L.condition)) return false;
  if (f.formats?.length) {
    const ok = f.formats.some((x) => (x === 'auction' ? L.format === 'auction' : x === 'bin' ? L.format === 'bin' : L.acceptsOffers));
    if (!ok) return false;
  }
  const total = price + L.shipping;
  if (f.minPrice !== undefined && total < f.minPrice) return false;
  if (f.maxPrice !== undefined && total > f.maxPrice) return false;
  if (f.freeShipping && L.shipping > 0) return false;
  if (f.fastShipping && !(L.speed === 'expedited' || L.handlingMin <= 1)) return false;
  if (f.returns && L.returns !== '30d') return false;
  if (f.refurb && !L.refurbished) return false;
  if (f.sale && !(L.wasPrice > L.price)) return false;
  if (f.lowPrice && !lowPriceOf(L, now)) return false;
  if (f.pickup && !pickupOf(L)) return false;
  if (f.auth && !(getItem(L.itemId).authEligible && price >= AUTH_THRESHOLD)) return false;
  if (f.topRated || f.minSellerPct || (f.location && f.location !== 'any')) {
    const s = sellerOf(L);
    if (f.topRated && s.level !== 'top') return false;
    if (f.minSellerPct && s.positivePct < f.minSellerPct) return false;
    if (f.location === 'us' && s.city.cc !== 'US') return false;
    if (f.location === 'intl' && s.city.cc === 'US') return false;
    if (f.location === 'near' && distanceFromHome(s.city) > 400) return false;
  }
  void now;
  return true;
}

function specificsOk(L: Listing, f: SearchFilters): boolean {
  if (!f.specifics) return true;
  const item = getItem(L.itemId);
  for (const [k, vals] of Object.entries(f.specifics)) {
    if (!vals.length) continue;
    const v = k === 'Brand' ? item.brand : item.variant.find((x) => x[0] === k)?.[1];
    if (!v || !vals.includes(v)) return false;
  }
  return true;
}

const qCache = new WeakMap<Listing, number>();
function qualityScore(L: Listing): number {
  const hit = qCache.get(L);
  if (hit !== undefined) return hit;
  const q = qualityScoreRaw(L);
  if (!isUserListing(L)) qCache.set(L, q);
  return q;
}

function qualityScoreRaw(L: Listing): number {
  if (isUserListing(L)) return 1 + (activePromo(L)?.rank ?? 0) + Math.min(0.2, L.photoIds.length * 0.04);
  const b = getBot(L.sellerId)!;
  let q = 1;
  q += b.sellerLevel === 'top' ? 0.25 : b.sellerLevel === 'new' ? -0.1 : 0;
  q += Math.min(0.2, L.photos * 0.025);
  q += L.returns === '30d' ? 0.08 : 0;
  q += L.shipping === 0 ? 0.08 : 0;
  q += L.promoted ? 0.15 + L.promoRate * 0.02 : 0;
  return q;
}

export function searchListings(f: SearchFilters, opts: { limit?: number } = {}): SearchResult {
  const t0 = performance.now();
  const now = simNow();
  const c = getCatalog();
  const rawTokens = tokenize(f.q ?? '');
  const mods: ((L: Listing) => boolean)[] = [];
  const tokens: string[] = [];
  const idx = rawTokens;
  for (const t of idx) {
    if (MODIFIERS[t]) mods.push(MODIFIERS[t]);
    else tokens.push(t);
  }
  let itemScores: Map<number, number> | null = null;
  let corrected: string | null = null;
  let partial = false;
  if (tokens.length) {
    const r = scoreItems(tokens);
    itemScores = r.scores;
    corrected = r.corrected;
    partial = r.partial;
  }
  let catItems: Set<number> | null = null;
  if (f.cat) {
    const ids = c.byLeaf.get(f.cat) ?? c.byTop.get(f.cat);
    if (ids) catItems = new Set(ids);
  }

  const w = world();
  const s = useGame.getState();
  const candidates: Listing[] = [];
  const consider = (L: Listing) => {
    if (itemScores && !itemScores.has(L.itemId)) return;
    if (catItems && !catItems.has(L.itemId)) return;
    for (const m of mods) if (!m(L)) return;
    candidates.push(L);
  };
  if (f.sold) {
    for (const L of w.completed(now, (x) => (!itemScores || itemScores.has(x.itemId)) && (!catItems || catItems.has(x.itemId)), 6000)) consider(L);
    for (const L of s.listings) if (L.status === 'sold') consider(L);
  } else {
    for (let i = 0; i < SLOT_COUNT; i++) {
      const L = w.current[i];
      if (itemScores && !itemScores.has(L.itemId)) continue;
      if (catItems && !catItems.has(L.itemId)) continue;
      if (!w.isActive(L, now)) continue;
      consider(L);
    }
    for (const L of s.listings) if (isActive(L, now)) consider(L);
  }

  // facets are computed before the condition/specific filters so users can widen again.
  // Counting happens per item type (typed arrays), then aggregates over distinct items.
  const nItems = c.items.length;
  if (!catTouched || catTouched.length !== nItems) {
    catTouched = new Int32Array(nItems);
    passTouched = new Int32Array(nItems);
  }
  const catTouchedArr = catTouched!;
  const passTouchedArr = passTouched!;
  const touchedIds: number[] = [];
  const passIds: number[] = [];
  const condArr = [0, 0, 0, 0, 0, 0];
  const condIndex: Record<Condition, number> = { NEW_IN_BOX: 0, NEW_OTHER: 1, LIKE_NEW: 2, USED: 3, FAIR: 4, PARTS: 5 };
  const formats = { auction: 0, bin: 0, offers: 0 };
  const priceArr: number[] = [];
  const filtered: Listing[] = [];
  const fNoCond: SearchFilters = { ...f, conditions: undefined };
  const needsFilter = !!(
    f.formats?.length ||
    f.minPrice !== undefined ||
    f.maxPrice !== undefined ||
    f.freeShipping ||
    f.fastShipping ||
    f.returns ||
    f.refurb ||
    f.sale ||
    f.lowPrice ||
    f.pickup ||
    f.auth ||
    f.topRated ||
    f.minSellerPct ||
    (f.location && f.location !== 'any')
  );
  const hasSpecifics = !!f.specifics && Object.values(f.specifics).some((v) => v.length);
  const condFilter = f.conditions?.length ? new Set(f.conditions) : null;
  for (let ci = 0; ci < candidates.length; ci++) {
    const L = candidates[ci];
    const price = f.sold ? L.soldPrice || L.price : L.format === 'bin' ? L.price : currentPrice(L, now);
    const iid = L.itemId;
    if (catTouchedArr[iid]++ === 0) touchedIds.push(iid);
    if (needsFilter && !passesFilters(L, fNoCond, now, price)) continue;
    if (hasSpecifics && !specificsOk(L, f)) continue;
    condArr[condIndex[L.condition]]++;
    if (condFilter && !condFilter.has(L.condition)) continue;
    if (passTouchedArr[iid]++ === 0) passIds.push(iid);
    if (L.format === 'auction') formats.auction++;
    else formats.bin++;
    if (L.acceptsOffers) formats.offers++;
    filtered.push(L);
    priceArr.push(price);
  }
  const catCount = new Map<string, number>();
  for (const iid of touchedIds) {
    const cat = c.items[iid].categoryId;
    catCount.set(cat, (catCount.get(cat) ?? 0) + catTouchedArr[iid]);
    catTouchedArr[iid] = 0;
  }
  const brandCount = new Map<string, number>();
  const specCount = new Map<string, Map<string, number>>();
  for (const iid of passIds) {
    const n = passTouchedArr[iid];
    passTouchedArr[iid] = 0;
    const item = c.items[iid];
    brandCount.set(item.brand, (brandCount.get(item.brand) ?? 0) + n);
    for (const [k, v] of item.variant) {
      let m = specCount.get(k);
      if (!m) specCount.set(k, (m = new Map()));
      m.set(v, (m.get(v) ?? 0) + n);
    }
  }
  const condCount = new Map<Condition, number>();
  (Object.keys(condIndex) as Condition[]).forEach((k) => condCount.set(k, condArr[condIndex[k]]));

  // sorting (precompute keys into a flat array; no Map lookups inside the comparator)
  const sort: SortKey = f.sort ?? 'best';
  const keyed: { L: Listing; k: number }[] = new Array(filtered.length);
  for (let i = 0; i < filtered.length; i++) {
    const L = filtered[i];
    let k: number;
    if (sort === 'ending') k = f.sold ? -L.end : L.end;
    else if (sort === 'newest') k = -L.start;
    else if (sort === 'price_asc') k = priceArr[i] + L.shipping;
    else if (sort === 'price_desc') k = -(priceArr[i] + L.shipping);
    else if (sort === 'distance') k = distanceFromHome(sellerOf(L).city);
    else {
      const item = getItem(L.itemId);
      const rel = itemScores ? (itemScores.get(L.itemId) ?? 0) : 1;
      const endBoost = L.format === 'auction' && L.end - now < 3600000 ? 0.15 : 0;
      const freshBoost = now - L.start < 3600000 ? 0.1 : 0;
      k = -(rel * 2 + qualityScore(L) + item.demand * 0.3 + endBoost + freshBoost + ((L.slot * 2654435761) % 1000) / 9000);
    }
    keyed[i] = { L, k };
  }
  keyed.sort((a, b) => a.k - b.k);
  const sorted: Listing[] = keyed.map((x) => x.L);

  // sponsored: lift up to 2 promoted listings into the top of page 1 (best match only)
  const sponsoredIds = new Set<string>();
  if (sort === 'best' && !f.sold) {
    // the player's Featured / Premium listings take the sponsored spots first
    const pinned = sorted.filter((L) => isUserListing(L) && activePromo(L)?.pinned).sort((a, b) => (activePromo(b as UserListing)?.rank ?? 0) - (activePromo(a as UserListing)?.rank ?? 0));
    const promos = [...pinned, ...sorted.filter((L) => L.promoted && !pinned.includes(L))].slice(0, 2);
    for (const p of promos) {
      sponsoredIds.add(p.id);
      const i = sorted.indexOf(p);
      sorted.splice(i, 1);
    }
    sorted.splice(Math.min(2, sorted.length), 0, ...promos);
  }

  const categories = [...catCount.entries()].map(([id, count]) => ({ id, name: c.categories.get(id)!.name, count })).sort((a, b) => b.count - a.count);
  const conditions = (['NEW_IN_BOX', 'NEW_OTHER', 'LIKE_NEW', 'USED', 'FAIR', 'PARTS'] as Condition[]).map((id) => ({ id, label: CONDITION_LABEL[id], count: condCount.get(id) ?? 0 }));
  const brands = [...brandCount.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  const specifics = [...specCount.entries()]
    .filter(([, m]) => m.size > 1 && m.size <= 40)
    .map(([name, m]) => ({ name, values: [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count) }))
    .sort((a, b) => b.values.reduce((x, y) => x + y.count, 0) - a.values.reduce((x, y) => x + y.count, 0))
    .slice(0, 5);

  const limit = opts.limit ?? sorted.length;
  return {
    listings: sorted.slice(0, limit),
    total: sorted.length,
    ms: performance.now() - t0,
    corrected,
    partial,
    facets: { categories, conditions, brands, specifics, formats },
    sponsoredIds,
  };
}

/** Quick helpers for home page rails. */
export function pickListings(pred: (L: Listing) => boolean, limit: number, seed = 0): Listing[] {
  const w = world();
  const now = simNow();
  const out: Listing[] = [];
  const step = 7919;
  // user listings have slot −1, so the seed can be negative: keep the index in range
  let i = (((Math.trunc(seed) * 104729) % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT;
  for (let n = 0; n < SLOT_COUNT && out.length < limit; n++) {
    i = (i + step) % SLOT_COUNT;
    const L = w.current[i];
    if (!L || !w.isActive(L, now)) continue;
    if (pred(L)) out.push(L);
  }
  return out;
}

export function endingSoon(limit: number, maxMs = 15 * 60000): Listing[] {
  const w = world();
  const now = simNow();
  const out: Listing[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const L = w.current[i];
    if (L.format !== 'auction' || !w.isActive(L, now)) continue;
    if (L.end - now > maxMs || L.end - now < 30000) continue;
    out.push(L);
  }
  out.sort((a, b) => auctionFor(b, now).bidCount - auctionFor(a, now).bidCount);
  return out.slice(0, limit);
}

const matchCache = new Map<string, { items: Map<number, number> | null; mods: ((L: Listing) => boolean)[] }>();

/** Does a single listing match a saved search? (Used for "new listing" alerts.) */
export function listingMatches(L: Listing, f: SearchFilters): boolean {
  const key = (f.q ?? '').trim().toLowerCase();
  let m = matchCache.get(key);
  if (!m) {
    const mods: ((L: Listing) => boolean)[] = [];
    const toks: string[] = [];
    for (const t of tokenize(key)) {
      if (MODIFIERS[t]) mods.push(MODIFIERS[t]);
      else toks.push(t);
    }
    const r = toks.length ? scoreItems(toks) : null;
    m = { items: r && !r.partial ? r.scores : r ? new Map() : null, mods };
    if (matchCache.size > 200) matchCache.clear();
    matchCache.set(key, m);
  }
  if (m.items && !m.items.has(L.itemId)) return false;
  for (const mod of m.mods) if (!mod(L)) return false;
  if (f.cat) {
    const item = getItem(L.itemId);
    if (item.categoryId !== f.cat && item.topId !== f.cat) return false;
  }
  if (f.conditions?.length && !f.conditions.includes(L.condition)) return false;
  const price = L.format === 'bin' ? L.price : currentPrice(L);
  if (!passesFilters(L, { ...f, conditions: undefined }, simNow(), price)) return false;
  return specificsOk(L, f);
}
