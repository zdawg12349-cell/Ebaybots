import { generateCatalog, type CatalogData } from './generator';
import { Rng, hashStr, hashInts, WORLD_SEED } from '../lib/rng';
import type { CategoryNode, ItemType } from './types';

export * from './types';

let _catalog: CatalogData | null = null;

export function getCatalog(): CatalogData {
  if (!_catalog) _catalog = generateCatalog();
  return _catalog;
}

export function getItem(id: number): ItemType {
  return getCatalog().items[id];
}

export function getCategory(id: string): CategoryNode | undefined {
  return getCatalog().categories.get(id);
}

export function categoryPath(id: string): CategoryNode[] {
  const out: CategoryNode[] = [];
  let cur = getCategory(id);
  while (cur) {
    out.unshift(cur);
    cur = cur.parentId ? getCategory(cur.parentId) : undefined;
  }
  return out;
}

export function itemsInCategory(id: string): number[] {
  const c = getCatalog();
  return c.byLeaf.get(id) ?? c.byTop.get(id) ?? [];
}

const COUNTRIES = ['China', 'Vietnam', 'Japan', 'South Korea', 'Taiwan', 'Mexico', 'United States', 'Germany', 'Italy', 'Malaysia', 'Thailand', 'India'];

/** Item specifics table (computed lazily, deterministic per item). */
export function getSpecifics(item: ItemType): [string, string][] {
  const spec = getCatalog().leafSpec.get(item.categoryId)!;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(item.groupKey), 5));
  const rows: [string, string][] = [];
  rows.push(['Brand', item.brand]);
  rows.push(['Model', item.model]);
  for (const [k, v] of item.variant) rows.push([k, v]);
  for (const [k, vals] of spec.specs ?? []) {
    if (rows.some((x) => x[0] === k)) continue;
    rows.push([k, r.pick(vals)]);
  }
  const mpnBase = item.brand
    .replace(/[^A-Z]/gi, '')
    .slice(0, 3)
    .toUpperCase();
  const mpnNum = (hashInts(item.id, 77) % 90000) + 10000;
  rows.push(['MPN', `${mpnBase}-${mpnNum}`]);
  rows.push(['Type', spec.name.replace(/s?( & .*)?$/, '').replace(/ies$/, 'y')]);
  rows.push([item.year < 1990 ? 'Year' : 'Release Year', String(item.year)]);
  const [w, h, d] = item.dims;
  rows.push(['Item Dimensions', `${w} x ${h} x ${d} cm (${(w / 2.54).toFixed(1)} x ${(h / 2.54).toFixed(1)} x ${(d / 2.54).toFixed(1)} in)`]);
  rows.push([
    'Item Weight',
    item.weight < 1 ? `${Math.round(item.weight * 1000)} g (${(item.weight * 35.274).toFixed(1)} oz)` : `${item.weight.toFixed(2)} kg (${(item.weight * 2.2046).toFixed(1)} lb)`,
  ]);
  if (item.year > 1990) rows.push(['Country of Origin', COUNTRIES[hashInts(hashStr(item.brand), 3) % COUNTRIES.length]]);
  const upc = String(hashInts(item.id, 11)).padStart(10, '0').slice(0, 10);
  rows.push(['UPC', item.year > 1975 ? `0${upc}${(hashInts(item.id, 13) % 10).toString()}` : 'Does not apply']);
  return rows;
}

/** An older/different generation of the same model line (for "wrong model" scams). */
export function findOtherModel(item: ItemType): ItemType | null {
  const c = getCatalog();
  const siblings = c.byModelKey.get(item.modelKey) ?? [];
  const myGen = c.genIdx[item.id];
  const older = siblings.filter((id) => c.genIdx[id] < myGen);
  const pool = older.length ? older : siblings.filter((id) => getItem(id).groupKey !== item.groupKey);
  if (pool.length) return getItem(pool[hashInts(item.id, 5) % pool.length]);
  // fall back to another brand model in the same leaf, cheaper
  const leaf = (c.byLeaf.get(item.categoryId) ?? []).filter((id) => id < c.baseCount);
  const cheaper = leaf.filter((id) => getItem(id).baseValue < item.baseValue * 0.7 && getItem(id).brand !== item.brand);
  if (cheaper.length) return getItem(cheaper[hashInts(item.id, 9) % cheaper.length]);
  return null;
}

export function variantsOf(item: ItemType): number[] {
  return getCatalog().byGroup.get(item.groupKey) ?? [item.id];
}

export function colorOf(item: ItemType): string | undefined {
  for (const [k, v] of item.variant) if (['Color', 'Colorway', 'Finish', 'Material', 'Frame', 'Dial', 'Housing', 'Graphic', 'Metal'].includes(k)) return v;
  return undefined;
}

export function catalogStats() {
  const c = getCatalog();
  const perTop: Record<string, number> = {};
  for (const t of c.topIds) perTop[t] = c.byTop.get(t)?.length ?? 0;
  const brands = new Set(c.items.map((i) => i.brand));
  const families = new Set(c.items.map((i) => i.recipe.family));
  return {
    itemTypes: c.items.length,
    topCategories: c.topIds.length,
    leafCategories: c.leafIds.length,
    brands: brands.size,
    families: families.size,
    perTop,
  };
}
