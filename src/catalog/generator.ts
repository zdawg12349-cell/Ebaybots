import { Rng, hashStr, hashInts, clamp, lerp, WORLD_SEED } from '../lib/rng';
import { colorHex, mixHex } from './colors';
import { LEAVES, TOP_CATEGORIES, EXTRA_MODELS, type LeafSpec } from './taxonomy';
import type { CategoryNode, ItemType, ModelRecipe } from './types';

export interface ExpandedModel {
  name: string;
  /** the model string with {n} left in, used to find sibling generations */
  base: string;
  genIdx: number;
  genCount: number;
  gen?: number;
  priceOverride?: number;
}

export function expandModels(spec: LeafSpec): ExpandedModel[] {
  const out: ExpandedModel[] = [];
  for (const raw of spec.models) {
    let str = raw;
    let priceOverride: number | undefined;
    const at = str.lastIndexOf('@');
    if (at > 0) {
      priceOverride = Number(str.slice(at + 1));
      str = str.slice(0, at);
    }
    const [base, genList] = str.split('|');
    if (base.includes('{n}')) {
      const gens = genList ? genList.split(',').map(Number) : (spec.gens ?? [1]);
      gens.forEach((g, i) => out.push({ name: base.replace('{n}', String(g)), base, genIdx: i, genCount: gens.length, gen: g, priceOverride }));
    } else {
      out.push({ name: base, base, genIdx: 0, genCount: 1, priceOverride });
    }
  }
  return out;
}

const COLORISH = new Set(['Color', 'Finish', 'Graphic', 'Housing']);
const COLOR_AXES = ['Color', 'Colorway', 'Finish', 'Material', 'Frame', 'Dial', 'Housing', 'Graphic', 'Metal'];

const TWO_TONE: Record<string, [string, string]> = {
  Bred: ['Black', 'Bred'],
  Panda: ['White', 'Black'],
  'University Blue': ['White', 'University Blue'],
  Mocha: ['Sail', 'Mocha'],
  'Sail/Gum': ['Sail', 'Gum'],
  Infrared: ['White', 'Infrared'],
  'Forest Green': ['Sail', 'Forest Green'],
  Volt: ['Black', 'Volt'],
  'Triple Black': ['Triple Black', 'Black'],
  'Triple White': ['Triple White', 'White'],
  Pink: ['White', 'Pink'],
  Lavender: ['White', 'Lavender'],
  Mint: ['White', 'Mint'],
  Peach: ['Sail', 'Peach'],
  'Red/Blue': ['Red', 'Blue'],
};

const ACCENTS = ['#ff6a3d', '#2fb8a6', '#f2c14e', '#5b7cfa', '#e84a6f', '#8bd450', '#c084fc', '#ffffff', '#111111'];

function keywordMult(name: string): number {
  let m = 1;
  if (/\bPro Max\b/.test(name)) m *= 1.42;
  else if (/\bPro\b/.test(name)) m *= 1.25;
  if (/\bUltra\b/.test(name)) m *= 1.35;
  if (/\bElite\b/.test(name)) m *= 1.55;
  if (/\bLite\b/.test(name)) m *= 0.68;
  if (/\bMini\b/.test(name)) m *= 0.75;
  if (/\bSlim\b/.test(name)) m *= 0.92;
  if (/\bTi\b/.test(name)) m *= 1.25;
  if (/\bXTX\b/.test(name)) m *= 1.3;
  if (/\bFold\b/.test(name)) m *= 1.45;
  if (/\bFlip\b/.test(name)) m *= 1.1;
  if (/Tourbillon/.test(name)) m *= 2.2;
  if (/\bOLED\b/.test(name)) m *= 1.3;
  if (/Combo/.test(name)) m *= 1.25;
  return m;
}

function niceRound(v: number): number {
  if (v < 20) return Math.round(v * 100) / 100;
  if (v < 100) return Math.round(v) - 0.01;
  if (v < 1000) return Math.round(v / 5) * 5 - 0.01;
  return Math.round(v / 50) * 50 - 0.01;
}

function resolveShape(spec: LeafSpec, model: string): string {
  if (!spec.shapes) return 'default';
  for (const key of Object.keys(spec.shapes)) {
    if (key === '_') continue;
    if (model.includes(key)) return spec.shapes[key];
  }
  return spec.shapes._ ?? 'default';
}

export interface CatalogData {
  categories: Map<string, CategoryNode>;
  topIds: string[];
  leafIds: string[];
  items: ItemType[];
  byLeaf: Map<string, number[]>;
  byTop: Map<string, number[]>;
  byGroup: Map<string, number[]>;
  byModelKey: Map<string, number[]>;
  leafSpec: Map<string, LeafSpec>;
  /** genIdx per item, for "older model" lookups */
  genIdx: Int16Array;
  /** items before this id are the original catalog; later ones are newer additions */
  baseCount: number;
}

export function generateCatalog(): CatalogData {
  const categories = new Map<string, CategoryNode>();
  const topIds: string[] = [];
  const leafIds: string[] = [];
  const leafSpec = new Map<string, LeafSpec>();
  for (const t of TOP_CATEGORIES) {
    categories.set(t.id, { id: t.id, name: t.name, parentId: null, children: [], icon: t.icon });
    topIds.push(t.id);
  }
  for (const l of LEAVES) {
    const parent = categories.get(l.parent);
    if (!parent) throw new Error(`Unknown parent ${l.parent} for ${l.id}`);
    if (categories.has(l.id)) throw new Error(`Duplicate category id ${l.id}`);
    parent.children.push(l.id);
    categories.set(l.id, { id: l.id, name: l.name, parentId: l.parent, children: [], icon: parent.icon, family: l.family });
    leafIds.push(l.id);
    leafSpec.set(l.id, l);
  }

  const items: ItemType[] = [];
  const genIdxArr: number[] = [];
  const byLeaf = new Map<string, number[]>();
  const byTop = new Map<string, number[]>();
  const byGroup = new Map<string, number[]>();
  const byModelKey = new Map<string, number[]>();
  const push = (m: Map<string, number[]>, k: string, v: number) => {
    const a = m.get(k);
    if (a) a.push(v);
    else m.set(k, [v]);
  };

  /** One model from one brand, in all its variants. */
  const emit = (spec: LeafSpec, brand: string, m: ExpandedModel) => {
    const brandHash = hashStr(brand);
    const brandTier = 0.82 + (hashInts(brandHash, 7) / 4294967296) * 0.42;
    const brandAccent = ACCENTS[brandHash % ACCENTS.length];
    const modelSeed = hashInts(WORLD_SEED, brandHash, hashStr(spec.id + '|' + m.name));
    const mr = new Rng(modelSeed);
    const pos = mr.next();
    const genBoost = m.genCount > 1 ? (m.genIdx / (m.genCount - 1)) * 0.25 : 0;
    const baseMsrp =
      m.priceOverride !== undefined
        ? m.priceOverride * (0.88 + (brandTier - 0.82) * 0.55) * (m.genCount > 1 ? 1 - (m.genCount - 1 - m.genIdx) * 0.1 : 1) * mr.float(0.95, 1.05)
        : lerp(spec.price[0], spec.price[1], clamp(pos * 0.85 + genBoost, 0, 1)) * brandTier * keywordMult(m.name);
    const valueRange = spec.value ?? [0.75, 0.9];
    let valueFactor = lerp(valueRange[0], valueRange[1], mr.next());
    if (valueRange[1] <= 1.1 && m.genCount > 1) valueFactor *= 1 - (m.genCount - 1 - m.genIdx) * 0.1;
    const dimJ: [number, number, number] = [mr.float(0.9, 1.1), mr.float(0.9, 1.1), mr.float(0.9, 1.1)];
    const wPos = mr.next();
    const popularity = mr.float(0.55, 1.25);
    const p: [number, number, number, number] = [mr.next(), mr.next(), mr.next(), mr.next()];
    const fragility = clamp(spec.fragility + mr.float(-0.05, 0.05), 0, 1);
    let year: number;
    const yr = spec.years ?? [2018, 2026];
    if (m.gen && m.gen > 1000) year = m.gen;
    else if (m.genCount > 1) year = Math.round(lerp(yr[0] + (yr[1] - yr[0]) * 0.4, yr[1], m.genIdx / (m.genCount - 1)));
    else year = Math.round(lerp(yr[0], yr[1], mr.next()));

    // Variants: cartesian product, then a deterministic subset.
    let combos: number[][] = [[]];
    for (const ax of spec.axes) {
      const next: number[][] = [];
      for (const c of combos) for (let i = 0; i < ax.values.length; i++) next.push([...c, i]);
      combos = next;
    }
    const maxV = spec.maxVariants ?? combos.length;
    if (combos.length > maxV) {
      const vr = new Rng(hashInts(modelSeed, 99));
      vr.shuffle(combos);
      combos = combos.slice(0, maxV);
      combos.sort((a, b) => {
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return 0;
      });
    }
    const modelKey = `${spec.id}|${brand}|${m.base}`;
    const groupKey = `${spec.id}|${brand}|${m.name}`;
    for (const combo of combos) {
      const vmap: Record<string, string> = {};
      const variant: [string, string][] = [];
      let mult = 1;
      let sizeScale = 1;
      let weightScale: number | null = null;
      combo.forEach((vi, ai) => {
        const ax = spec.axes[ai];
        const val = ax.values[vi];
        vmap[ax.name] = val;
        variant.push([ax.name, val]);
        mult *= ax.mult?.[vi] ?? 1;
        sizeScale *= ax.size?.[vi] ?? 1;
        if (ax.weight) weightScale = (weightScale ?? 1) * ax.weight[vi];
      });
      let name: string;
      if (spec.title) name = spec.title(brand, m.name, vmap);
      else {
        const parts: string[] = [];
        let colorPart = '';
        spec.axes.forEach((ax) => {
          const v = vmap[ax.name];
          if (COLORISH.has(ax.name)) colorPart = v;
          else parts.push(ax.fmt ? ax.fmt(v) : v);
        });
        name = `${brand} ${m.name}${parts.length ? ' ' + parts.join(' ') : ''}${colorPart ? ' - ' + colorPart : ''}`;
      }
      const msrp = niceRound(baseMsrp * mult);
      const baseValue = Math.max(1, Math.round(msrp * valueFactor * 100) / 100);
      const dims: [number, number, number] = [
        Math.max(0.1, +(spec.dims[0] * dimJ[0] * sizeScale).toFixed(1)),
        Math.max(0.1, +(spec.dims[1] * dimJ[1] * sizeScale).toFixed(1)),
        Math.max(0.1, +(spec.dims[2] * dimJ[2] * sizeScale).toFixed(1)),
      ];
      const baseW = lerp(spec.weight[0], spec.weight[1], wPos);
      const weight = +(baseW * (weightScale ?? sizeScale * sizeScale)).toFixed(3);

      // Colors for the 3D recipe
      let colorName: string | undefined;
      let colorAxis: string | undefined;
      for (const k of COLOR_AXES)
        if (vmap[k]) {
          colorName = vmap[k];
          colorAxis = k;
          break;
        }
      let primary: string;
      let secondary: string;
      // two-tone names ("Panda", "Forest Green") describe sneaker colourways only; a
      // "Forest Green" hoodie is simply green
      if (colorName && colorAxis === 'Colorway' && TWO_TONE[colorName]) {
        primary = colorHex(TWO_TONE[colorName][0]);
        secondary = colorHex(TWO_TONE[colorName][1]);
      } else if (colorName) {
        primary = colorHex(colorName);
        secondary = mixHex(primary, '#000000', 0.35);
      } else {
        const pal = spec.palette ?? ['Black', 'Gray', 'White', 'Navy'];
        primary = colorHex(pal[brandHash % pal.length]);
        secondary = mixHex(primary, '#000000', 0.4);
      }
      const recipe: ModelRecipe = {
        family: spec.family,
        shape: resolveShape(spec, m.name),
        primary,
        secondary,
        accent: brandAccent,
        p,
        label: brand,
        seed: modelSeed,
      };
      const id = items.length;
      const item: ItemType = {
        id,
        name,
        categoryId: spec.id,
        topId: spec.parent,
        brand,
        model: m.name,
        variant,
        msrp,
        baseValue,
        dims,
        weight,
        fragility,
        scamRisk: clamp(spec.scam * (0.75 + Math.min(0.5, baseValue / 4000)), 0, 1),
        demand: clamp(spec.demand * popularity * (m.genCount > 1 ? 0.75 + 0.25 * (m.genIdx / (m.genCount - 1)) : 1), 0.05, 1.2),
        year,
        authEligible: !!spec.auth && baseValue >= spec.auth,
        recipe,
        modelKey,
        groupKey,
      };
      items.push(item);
      genIdxArr.push(m.genIdx);
      push(byLeaf, spec.id, id);
      push(byTop, spec.parent, id);
      push(byGroup, groupKey, id);
      push(byModelKey, modelKey, id);
    }
  };

  for (const spec of LEAVES) {
    const models = expandModels(spec);
    const leafRng = Rng.from(hashStr(spec.id));
    for (const brand of spec.brands) {
      const brandHash = hashStr(brand);
      const brandRng = new Rng(hashInts(WORLD_SEED, brandHash, hashStr(spec.id)));
      let chosen = models;
      if (spec.partition) {
        const bi = spec.brands.indexOf(brand);
        chosen = models.filter((_, i) => i % spec.brands.length === bi);
      } else if (spec.modelsPerBrand && spec.modelsPerBrand < models.length) {
        chosen = brandRng.pickN(models, spec.modelsPerBrand);
        // keep stable order by original index for nicer browsing
        chosen.sort((a, b) => models.indexOf(a) - models.indexOf(b));
      }
      for (const m of chosen) emit(spec, brand, m);
    }
    void leafRng;
  }

  // newer models, after every original item so existing ids never move
  const baseCount = items.length;
  for (const spec of LEAVES) {
    const extra = EXTRA_MODELS[spec.id];
    if (!extra?.length) continue;
    extra.forEach((raw, ri) => {
      const models = expandModels({ ...spec, models: [raw] });
      // a new model line comes from one or two of the category's brands
      const k = spec.partition ? 1 : Math.min(2, spec.brands.length);
      const brands = spec.partition
        ? [spec.brands[ri % spec.brands.length]]
        : [...spec.brands]
            .sort((a, b) => hashInts(hashStr(spec.id + raw), hashStr(a)) - hashInts(hashStr(spec.id + raw), hashStr(b)))
            .slice(0, k)
            .sort((a, b) => spec.brands.indexOf(a) - spec.brands.indexOf(b));
      for (const brand of brands) for (const m of models) emit(spec, brand, m);
    });
  }

  return {
    categories,
    topIds,
    leafIds,
    items,
    byLeaf,
    byTop,
    byGroup,
    byModelKey,
    leafSpec,
    genIdx: Int16Array.from(genIdxArr),
    baseCount,
  };
}
