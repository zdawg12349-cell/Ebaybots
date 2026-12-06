import { describe, it, expect } from 'vitest';
import { searchListings } from './query';
import { autocomplete, getTextIndex } from './textIndex';
import { world } from '../sim/market';

describe('search', () => {
  it('searches 30k+ listings in under 100ms with typo tolerance', () => {
    world();
    getTextIndex();
    searchListings({ q: 'warmup' });
    const queries = ['aurion pulse 13 pro', 'consle', 'station 5 disc', 'sneakers', 'gpu rx', 'pgs 10 ember drake', 'morgan silver dollar', 'hoodie', 'vintage camera', 'labtop'];
    for (const q of queries) {
      const r = searchListings({ q, sort: 'price_asc' });
      console.log(`[search] "${q}" → ${r.total} results in ${r.ms.toFixed(1)}ms${r.corrected ? ` (did you mean "${r.corrected}")` : ''}`);
      expect(r.ms).toBeLessThan(100);
    }
    const all = searchListings({ q: '' });
    console.log(`[search] empty query → ${all.total} listings in ${all.ms.toFixed(1)}ms`);
    expect(all.total).toBeGreaterThan(30000);
    expect(searchListings({ q: 'consle' }).total).toBeGreaterThan(0);
    expect(searchListings({ q: 'labtop' }).total).toBeGreaterThan(0);
    const ac = autocomplete('aur');
    console.log('[search] autocomplete aur:', ac.map((x) => x.text).join(' | '));
    expect(ac.length).toBeGreaterThan(0);
  });
});
