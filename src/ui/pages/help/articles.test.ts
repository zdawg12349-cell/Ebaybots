import { describe, expect, it } from 'vitest';
import { ARTICLES, ARTICLE_BY_ID, GROUPS, POPULAR, blockText, searchHelp } from './articles';

// routes the app actually serves (see App.tsx, MyBotBay tabs and Seller Hub tabs)
const MY_TABS = ['summary', 'recent', 'bids', 'watchlist', 'purchases', 'inventory', 'saved', 'returns', 'messages', 'notifications', 'feedback', 'wallet', 'stats', 'settings'];
const SH_TABS = ['overview', 'orders', 'active', 'unsold', 'drafts', 'offers', 'questions', 'performance', 'research', 'marketing', 'store'];
const STATIC = ['/', '/cart', '/sell', '/sh', '/my', '/deals', '/auth-center', '/help', '/search', '/sell/bulk'];

function routeExists(path: string): boolean {
  const p = path.split(/[?#]/)[0];
  if (STATIC.includes(p)) return true;
  const help = /^\/help\/([\w-]+)$/.exec(p);
  if (help) return !!ARTICLE_BY_ID[help[1]];
  const my = /^\/my\/([\w-]+)$/.exec(p);
  if (my) return MY_TABS.includes(my[1]);
  const sh = /^\/sh\/([\w-]+)$/.exec(p);
  if (sh) return SH_TABS.includes(sh[1]);
  return false;
}

describe('help center content', () => {
  it('has unique ids, a valid group and resolvable related articles', () => {
    const ids = ARTICLES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ARTICLES) {
      expect(GROUPS.some((g) => g.id === a.group)).toBe(true);
      expect(a.sections.length).toBeGreaterThan(0);
      for (const r of a.related) expect(ARTICLE_BY_ID[r], `${a.id} → related ${r}`).toBeDefined();
      expect(a.related).not.toContain(a.id);
    }
    for (const f of POPULAR) expect(ARTICLE_BY_ID[f.id]).toBeDefined();
  });

  it('covers every topic linked from the footer', () => {
    for (const t of ['buying', 'bidding', 'guarantee', 'selling', 'fees', 'safety', 'returns', 'checkout', 'privacy', 'botcheck', 'about', 'bots', 'shortcuts', 'accessibility'])
      expect(ARTICLE_BY_ID[t], t).toBeDefined();
  });

  it('only links to routes that exist', () => {
    const links = ARTICLES.flatMap((a) => a.sections.flatMap((s) => s.blocks.flatMap((b) => [...blockText(b).matchAll(/\]\((\/[^)]*)\)/g)].map((m) => [a.id, m[1]]))));
    expect(links.length).toBeGreaterThan(30);
    for (const [id, href] of links) expect(routeExists(href), `${id}: ${href}`).toBe(true);
  });

  it('quotes the real game rules', () => {
    const text = (id: string) => ARTICLE_BY_ID[id].sections.flatMap((s) => s.blocks.map(blockText)).join(' ');
    expect(text('fees')).toContain('13%');
    expect(text('fees')).toContain('$14.30'); // 13% of $110 in the worked example
    expect(text('checkout')).toContain('4242 4242 4242 4242');
    expect(text('bidding')).toContain('$2.50'); // increment for $100–$249.99
    expect(text('seller-levels')).toContain('200 listings');
  });

  it('finds the right article for common questions', () => {
    const top = (q: string) => searchHelp(q)[0]?.article.id;
    expect(top('test card number')).toBe('checkout');
    expect(top('how long does shipping take')).toBe('shipping');
    expect(top('selling fees promoted')).toBe('fees');
    expect(top('captcha')).toBe('botcheck');
    expect(top('proxy bid increments')).toBe('bidding');
    expect(top('I received bricks instead of a phone')).toBe('guarantee');
    expect(top('counteroffer')).toBe('offers');
    expect(searchHelp('xyzzy plugh')).toHaveLength(0);
  });
});

describe('help for stores, grading and money', () => {
  const top = (q: string) => searchHelp(q, 1)[0]?.article.id;
  it('finds the new articles', () => {
    expect(top('how do I get a shop')).toBe('stores');
    expect(top('out of money')).toBe('money');
    expect(top('pay in 4')).toBe('money');
    expect(top('instant sell')).toBe('money');
    expect(top('grading')).toBe('grading');
    expect(top('coupon code')).toBe('buying');
  });
});
