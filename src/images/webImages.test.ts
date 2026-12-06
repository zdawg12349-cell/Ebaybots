import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { leafImages, holdNetwork } from './webImages';

afterEach(() => {
  holdNetwork(false);
  vi.unstubAllGlobals();
});

describe('stock-photo lookups', () => {
  it('send only the category search term, without credentials or referrer', async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const imgs = await leafImages('headphones');
    expect(imgs).toBeNull(); // nothing usable found → the app falls back to renders
    expect(fetchMock).toHaveBeenCalled();
    for (const [url, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      const u = new URL(url);
      expect(u.origin).toBe('https://commons.wikimedia.org');
      expect(u.searchParams.get('gsrsearch')).toMatch(/headphones/);
      expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
      expect(init.method ?? 'GET').toBe('GET');
      expect(init.body).toBeUndefined();
    }
  });

  it('wait while a checkout page is open and resume afterwards', async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    holdNetwork(true);
    const pending = leafImages('phones');
    await new Promise((r) => setTimeout(r, 1500)); // longer than the request spacing
    expect(fetchMock).not.toHaveBeenCalled();
    holdNetwork(false);
    await pending;
    expect(fetchMock).toHaveBeenCalled();
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('gsrsearch')).toMatch(/smartphone/);
  });
});
