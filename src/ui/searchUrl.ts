import type { Condition } from '../catalog/types';
import type { SearchFilters, SortKey } from '../store/types';

/** Search filters <-> URL query string (so every search is linkable and back-button friendly). */

const CONDS: Condition[] = ['NEW_IN_BOX', 'NEW_OTHER', 'LIKE_NEW', 'USED', 'FAIR', 'PARTS'];
const SORTS: SortKey[] = ['best', 'ending', 'newest', 'price_asc', 'price_desc', 'distance'];

export function filtersToParams(f: SearchFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.cat) p.set('cat', f.cat);
  if (f.conditions?.length) p.set('cond', f.conditions.join(','));
  if (f.formats?.length) p.set('fmt', f.formats.join(','));
  if (f.minPrice !== undefined) p.set('min', String(f.minPrice));
  if (f.maxPrice !== undefined) p.set('max', String(f.maxPrice));
  if (f.freeShipping) p.set('free', '1');
  if (f.fastShipping) p.set('fast', '1');
  if (f.returns) p.set('ret', '1');
  if (f.topRated) p.set('top', '1');
  if (f.minSellerPct) p.set('pct', String(f.minSellerPct));
  if (f.location && f.location !== 'any') p.set('loc', f.location);
  if (f.sold) p.set('sold', '1');
  if (f.auth) p.set('auth', '1');
  if (f.refurb) p.set('refurb', '1');
  if (f.sale) p.set('sale', '1');
  if (f.lowPrice) p.set('low', '1');
  if (f.pickup) p.set('pickup', '1');
  if (f.sort && f.sort !== 'best') p.set('sort', f.sort);
  if (f.specifics) {
    const parts = Object.entries(f.specifics)
      .filter(([, v]) => v.length)
      .map(([k, v]) => `${k}:${v.join('|')}`);
    if (parts.length) p.set('spec', parts.join(';'));
  }
  return p;
}

export function paramsToFilters(p: URLSearchParams): SearchFilters {
  const num = (k: string) => {
    const v = p.get(k);
    if (v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const f: SearchFilters = { q: p.get('q') ?? '' };
  const cat = p.get('cat');
  if (cat) f.cat = cat;
  const cond = p.get('cond');
  if (cond) f.conditions = cond.split(',').filter((c): c is Condition => CONDS.includes(c as Condition));
  const fmt = p.get('fmt');
  if (fmt) f.formats = fmt.split(',').filter((x): x is 'auction' | 'bin' | 'offers' => x === 'auction' || x === 'bin' || x === 'offers');
  f.minPrice = num('min');
  f.maxPrice = num('max');
  if (p.get('free')) f.freeShipping = true;
  if (p.get('fast')) f.fastShipping = true;
  if (p.get('ret')) f.returns = true;
  if (p.get('top')) f.topRated = true;
  const pct = num('pct');
  if (pct) f.minSellerPct = pct;
  const loc = p.get('loc');
  if (loc === 'us' || loc === 'intl' || loc === 'near') f.location = loc;
  if (p.get('sold')) f.sold = true;
  if (p.get('auth')) f.auth = true;
  if (p.get('refurb')) f.refurb = true;
  if (p.get('sale')) f.sale = true;
  if (p.get('low')) f.lowPrice = true;
  if (p.get('pickup')) f.pickup = true;
  const sort = p.get('sort') as SortKey | null;
  if (sort && SORTS.includes(sort)) f.sort = sort;
  const spec = p.get('spec');
  if (spec) {
    f.specifics = {};
    for (const part of spec.split(';')) {
      const i = part.indexOf(':');
      if (i <= 0) continue;
      f.specifics[part.slice(0, i)] = part
        .slice(i + 1)
        .split('|')
        .filter(Boolean);
    }
  }
  return f;
}

export function searchHref(f: Partial<SearchFilters>): string {
  const s = filtersToParams({ q: '', ...f }).toString();
  return `/search${s ? `?${s}` : ''}`;
}

export function activeFilterCount(f: SearchFilters): number {
  let n = 0;
  if (f.conditions?.length) n++;
  if (f.formats?.length) n++;
  if (f.minPrice !== undefined || f.maxPrice !== undefined) n++;
  if (f.freeShipping) n++;
  if (f.fastShipping) n++;
  if (f.returns) n++;
  if (f.topRated) n++;
  if (f.minSellerPct) n++;
  if (f.location && f.location !== 'any') n++;
  if (f.sold) n++;
  if (f.auth) n++;
  if (f.refurb) n++;
  if (f.sale) n++;
  if (f.lowPrice) n++;
  if (f.pickup) n++;
  if (f.specifics) n += Object.values(f.specifics).filter((v) => v.length).length;
  return n;
}
