import { test as base, expect, type Page, type Request } from '@playwright/test';

/** One request the page made, as the network layer saw it. */
export interface SeenRequest {
  url: string;
  method: string;
  resourceType: string;
  postData: string | null;
  /** the page (SPA route) that was showing when the request started */
  pageUrl: string;
}

/** Console noise that comes from headless Chromium's software GPU or from blocked external images, not from BotBay. */
const BENIGN = [/Failed to load resource/i, /ERR_BLOCKED_BY_CLIENT/i, /GPU stall/i, /GL Driver/i, /WebGL/i, /swiftshader/i, /ReadPixels/i, /THREE\.Clock/i, /software WebGL/i];

const isLocal = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === 'data:' || u.protocol === 'blob:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

type Fixtures = {
  /** Every request the page made. External ones are recorded, then blocked so runs are hermetic. */
  net: { all: SeenRequest[]; external: SeenRequest[]; sockets: string[] };
  /** Page errors and console errors/warnings. The test fails if any are left at the end. */
  errors: string[];
};

export const test = base.extend<Fixtures>({
  net: async ({ context, page }, use) => {
    const all: SeenRequest[] = [];
    const external: SeenRequest[] = [];
    const sockets: string[] = [];
    const frameUrl = (r: Request) => {
      try {
        return r.frame().url();
      } catch {
        return ''; // service-worker requests have no frame
      }
    };
    const rec = (r: Request): SeenRequest => ({ url: r.url(), method: r.method(), resourceType: r.resourceType(), postData: r.postData(), pageUrl: frameUrl(r) });
    context.on('request', (r) => all.push(rec(r)));
    page.on('websocket', (ws) => sockets.push(ws.url()));
    await context.route('**/*', (route) => {
      const r = route.request();
      if (isLocal(r.url())) return route.continue();
      external.push(rec(r));
      return route.abort('blockedbyclient');
    });
    await use({ all, external, sockets });
  },
  errors: [
    async ({ page, net }, use, info) => {
      void net; // make sure network recording is set up before the first navigation
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        const text = m.text();
        if (BENIGN.some((re) => re.test(text))) return;
        errors.push(`${m.type()}: ${text.slice(0, 500)}`);
      });
      await use(errors);
      if (info.status === info.expectedStatus) expect(errors, 'console errors / page errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect, type Page };

/* ───────────────────────── helpers ───────────────────────── */

/** Open BotBay in a fresh profile and dismiss the welcome screen. */
export async function startGame(page: Page): Promise<void> {
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start trading' });
  await expect(start).toBeVisible({ timeout: 90_000 });
  await start.click();
  await expect(page.getByRole('heading', { name: 'Welcome to BotBay' })).toBeHidden();
}

/** Parse "$1,234.56" → 1234.56 */
export function dollars(s: string): number {
  const m = s.replace(/,/g, '').match(/\$(\d+(?:\.\d+)?)/);
  if (!m) throw new Error(`no price in "${s}"`);
  return Number(m[1]);
}

/** hrefs of the result cards on a search page, in order */
export async function resultLinks(page: Page): Promise<string[]> {
  await expect(page.locator('article a[href^="/itm/"]').first()).toBeVisible();
  return page.locator('article a[href^="/itm/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))]);
}

/** Open the first cheap Buy It Now listing for a query. */
export async function openCheapListing(page: Page, q = 'headphones', index = 0, max = 150): Promise<string> {
  await page.goto(`/search?q=${encodeURIComponent(q)}&fmt=bin&max=${max}&sort=price_asc`);
  const links = await resultLinks(page);
  const href = links[Math.min(index, links.length - 1)];
  await page.goto(href);
  await expect(page.getByRole('button', { name: 'Buy It Now', exact: true })).toBeVisible();
  return href;
}

/** Fill the checkout form with the built-in test data and pay, verifying the email the first time. */
export async function payWithTestData(page: Page, opts: { save?: boolean } = {}): Promise<string> {
  await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
  await page.getByRole('button', { name: 'Fill with test data' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  const verify = page.getByRole('dialog', { name: 'Verify your email' });
  await expect(verify).toBeVisible();
  await page.getByLabel('Digit 1 of 5').focus();
  await page.keyboard.insertText('12345');
  await expect(page.getByText('Payment successful!')).toBeVisible({ timeout: 15_000 });
  const saveDialog = page.getByRole('dialog', { name: 'Save your details for next time?' });
  await expect(saveDialog).toBeVisible({ timeout: 8_000 });
  await saveDialog.getByRole('button', { name: opts.save ? 'Save details' : 'Not now' }).click();
  await expect(page).toHaveURL(/\/checkout\/done\//);
  return page.url().split('/checkout/done/')[1];
}

/** Buy a cheap item end to end and return its purchase id (from the "Track package" link). */
export async function buyCheapItem(page: Page, q = 'headphones', index = 0): Promise<{ purchaseId: string; title: string }> {
  await openCheapListing(page, q, index);
  const title = (await page.locator('h1').first().textContent())!.trim();
  await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
  await payWithTestData(page);
  const track = page.getByRole('link', { name: /Track package/ }).first();
  await expect(track).toBeVisible();
  const href = (await track.getAttribute('href'))!;
  return { purchaseId: href.split('/order/')[1], title };
}

/** Skip the sim clock ahead with the Settings page controls (the same buttons a player uses). */
export async function skipAhead(page: Page, label: '+1 min' | '+5 min' | '+30 min' | '+3 hours', times = 1): Promise<void> {
  if (!page.url().includes('/my/settings')) await page.goto('/my/settings#clock');
  for (let i = 0; i < times; i++) {
    await page.getByRole('button', { name: label, exact: true }).click();
    // give the engine a couple of ticks to catch up
    await page.waitForTimeout(1200);
  }
}

/** Every value stored in this origin's IndexedDB and localStorage, as one string. */
export async function dumpStorage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) out.push(localStorage.getItem(localStorage.key(i)!) ?? '');
    for (const d of await indexedDB.databases()) {
      if (!d.name) continue;
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open(d.name!);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      for (const st of Array.from(db.objectStoreNames)) {
        const all = await new Promise<unknown[]>((res) => {
          const r = db.transaction(st, 'readonly').objectStore(st).getAll();
          r.onsuccess = () => res(r.result);
          r.onerror = () => res([]);
        });
        for (const v of all) {
          try {
            const s = typeof v === 'string' ? v : JSON.stringify(v);
            if (s) out.push(s);
          } catch {
            /* binary photo blobs */
          }
        }
      }
      db.close();
    }
    return out.join('\n');
  });
}

/** Pass the "I'm not a bot" check like a person would: tick the box, then pick the matching tiles if asked. */
export async function solveBotCheck(page: Page): Promise<void> {
  // a little human-looking pointer movement first
  for (let i = 0; i < 30; i++) await page.mouse.move(120 + i * 11, 140 + (i % 6) * 17);
  await page.getByRole('checkbox', { name: "I'm not a bot" }).click();
  for (let tries = 0; tries < 4; tries++) {
    const done = page.getByText('Verified: you’re a human');
    const grid = page.getByRole('group', { name: /^Select all squares with / });
    await expect(done.or(grid)).toBeVisible({ timeout: 10_000 });
    if (await done.isVisible()) return;
    const target = (await grid.getAttribute('aria-label'))!.replace('Select all squares with ', '');
    for (const tile of await grid.getByRole('button', { name: target, exact: true }).all()) await tile.click();
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await page.waitForTimeout(1200);
  }
  await expect(page.getByText('Verified: you’re a human')).toBeVisible();
}

/** Skip the clock until a purchase is delivered (shipping takes 2–15 sim minutes after the seller ships). */
export async function deliver(page: Page, purchaseId: string): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await skipAhead(page, '+30 min');
    await page.goto(`/order/${purchaseId}`);
    await expect(page.getByRole('heading', { name: 'Tracking history' })).toBeVisible();
    if (await page.getByText('📦 Your package has arrived! Unbox it now.').isVisible()) return;
    await page.goto('/my/settings#clock');
  }
  throw new Error(`purchase ${purchaseId} was never delivered`);
}

/** Click through every unboxing step until the inspection stage. Returns the step labels clicked. */
export async function unboxToInspection(page: Page): Promise<string[]> {
  const stage = page.getByRole('region', { name: 'Unboxing' });
  await expect(stage.locator('canvas')).toBeVisible({ timeout: 60_000 });
  const inspect = page.getByRole('button', { name: /^Flashlight/ });
  const steps: string[] = [];
  for (let n = 0; n < 14 && !(await inspect.isVisible()); n++) {
    const cta = stage.locator('.btn-primary:not([disabled])');
    await expect(cta.or(inspect)).toBeVisible({ timeout: 30_000 });
    if (await inspect.isVisible()) break;
    const label = ((await cta.textContent()) ?? '').trim();
    await cta.click({ timeout: 5_000 }).catch(() => {}); // the button can disappear as the step starts
    steps.push(label);
    await page.waitForTimeout(300);
  }
  await expect(inspect).toBeVisible({ timeout: 30_000 });
  return steps;
}
