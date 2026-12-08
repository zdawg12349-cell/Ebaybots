import AxeBuilder from '@axe-core/playwright';
import { test, expect, startGame, openCheapListing, buyCheapItem, type Page } from './fixtures';

/**
 * Automated accessibility checks (axe-core, WCAG 2.1 A/AA rules) on every route, in light and
 * dark mode. The 3D canvas is excluded: it's decorative to axe and has its own labelled
 * controls, which are covered. Each page is a soft assertion, so one run reports every page
 * with a problem instead of stopping at the first.
 */
async function audit(page: Page, label: string) {
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
  const problems = res.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 6).map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n').slice(1, 2).join(' ').trim()}`),
  }));
  expect.soft(problems, `${label}: ${JSON.stringify(problems, null, 2)}`).toEqual([]);
}

async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('main h1').first()).toBeAttached();
  await page.waitForTimeout(500); // let skeletons and fades settle
}

const MY_TABS = ['summary', 'recent', 'bids', 'watchlist', 'purchases', 'inventory', 'saved', 'returns', 'messages', 'notifications', 'feedback', 'wallet', 'stats', 'settings'];
const SH_TABS = ['overview', 'orders', 'active', 'unsold', 'drafts', 'offers', 'questions', 'performance', 'research', 'marketing', 'store'];
const PAGES = [
  '/',
  '/search?q=headphones',
  '/search?q=zzzzqqq', // no results
  '/b/electronics',
  '/deals',
  '/cart',
  '/sell',
  '/sell/bulk',
  '/help',
  '/help/conditions',
  '/help/money',
  '/str/no-such-store',
  '/auth-center',
  '/this-page-does-not-exist',
  ...MY_TABS.map((t) => `/my/${t}`),
  ...SH_TABS.map((t) => `/sh/${t}`),
];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${theme})`, () => {
    test.beforeEach(async ({ page }) => {
      await startGame(page);
      if (theme === 'dark') {
        await page.goto('/my/settings');
        await page.getByRole('button', { name: 'dark', exact: true }).click();
        await expect(page.locator('html')).toHaveClass(/dark/);
      }
    });

    test('every route', async ({ page }) => {
      test.slow();
      for (const path of PAGES) {
        await test.step(path, async () => {
          await visit(page, path);
          await audit(page, path);
        });
      }
    });

    test('listing, seller profile, checkout and the sell form with errors', async ({ page }) => {
      await openCheapListing(page, 'headphones', 0);
      await audit(page, 'listing');

      const seller = page.locator('main a[href^="/usr/"]').first();
      const profile = (await seller.getAttribute('href'))!;

      await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
      await expect(page.getByRole('note', { name: 'Simulation warning' })).toBeVisible();
      await audit(page, 'checkout');
      await page.getByRole('button', { name: 'Place order' }).click(); // empty form: every field shows its error
      await expect(page.getByRole('alert').first()).toBeVisible();
      // each error is tied to its field, so it's read out when the field is focused
      await expect(page.locator('#co-email')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#co-email')).toHaveAccessibleDescription(/email/i);
      await audit(page, 'checkout with errors');

      await visit(page, profile);
      await audit(page, 'seller profile');

      await visit(page, '/sell');
      await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
      await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
      await page.getByRole('button', { name: 'Review listing', exact: true }).click();
      await expect(page.getByRole('alert').first()).toBeVisible();
      // the keyboard focus moves to the first field that needs fixing
      await expect
        .poll(() => page.evaluate(() => !!document.activeElement?.closest('section[id^="sell-"]')?.querySelector('[role="alert"]')), { message: 'focus is in the first section with an error' })
        .toBe(true);
      await audit(page, 'sell form with errors');
    });

    test('order confirmation, order tracking and a filled cart', async ({ page }) => {
      test.slow();
      const { purchaseId } = await buyCheapItem(page, 'headphones', 1);
      await audit(page, 'order confirmation');
      await visit(page, `/order/${purchaseId}`);
      await audit(page, 'order tracking');
      await openCheapListing(page, 'headphones', 3);
      await page.getByRole('button', { name: 'Add to cart' }).first().click();
      await visit(page, '/cart');
      await audit(page, 'cart with an item');
    });
  });
}
