import { describe, it, expect } from 'vitest';
import { generateCatalog } from './generator';
import { catalogStats, getCatalog, getSpecifics, findOtherModel } from './index';

describe('catalog', () => {
  it('generates at least 10,000 distinct item types, deterministically and fast', () => {
    const t0 = performance.now();
    const a = generateCatalog();
    const ms = performance.now() - t0;
    const b = generateCatalog();
    expect(a.items.length).toBe(b.items.length);
    expect(a.items[1234].name).toBe(b.items[1234].name);
    const names = new Set(a.items.map((i) => i.name));
    const stats = catalogStats();
    console.log('[catalog] item types:', a.items.length, 'unique names:', names.size, 'generated in', ms.toFixed(1), 'ms');
    console.log('[catalog] stats:', JSON.stringify(stats, null, 1));
    const perLeaf = [...a.byLeaf.entries()].map(([k, v]) => `${k}:${v.length}`).join(' ');
    console.log('[catalog] per leaf:', perLeaf);
    expect(a.items.length).toBeGreaterThanOrEqual(10000);
    expect(names.size).toBe(a.items.length);
    expect(ms).toBeLessThan(1500);
  });

  it('every item has sane fields', () => {
    const c = getCatalog();
    for (const it of c.items) {
      expect(it.msrp).toBeGreaterThan(0);
      expect(it.baseValue).toBeGreaterThan(0);
      expect(it.dims.every((d) => d > 0)).toBe(true);
      expect(it.weight).toBeGreaterThan(0);
      expect(it.recipe.primary).toMatch(/^#[0-9a-f]{6}$/);
    }
    const sample = c.items[500];
    const specs = getSpecifics(sample);
    expect(specs.find((r) => r[0] === 'Brand')?.[1]).toBe(sample.brand);
    console.log('[catalog] sample:', sample.name, sample.msrp, sample.baseValue, JSON.stringify(specs.slice(0, 6)));
    const phone = c.items.find((i) => i.categoryId === 'phones' && i.model.includes('14'))!;
    const other = findOtherModel(phone);
    expect(other).not.toBeNull();
    console.log('[catalog] wrong-model for', phone.name, '→', other?.name);
  });
});
