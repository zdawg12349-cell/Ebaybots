import { test, expect, startGame, openCheapListing, payWithTestData, type Page } from './fixtures';

/** Runs in the "mobile" project (Pixel 7 viewport, touch). */
test.describe('mobile', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  test('pages fit the screen without sideways scrolling', async ({ page }) => {
    for (const path of ['/', '/search?q=camera', '/my', '/my/settings', '/sh', '/sell', '/help', '/cart', '/deals']) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.locator('main h1')).toBeVisible();
        await noSideScroll(page);
      });
    }
  });

  test('menu drawer, search, filters drawer', async ({ page }) => {
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Close menu' }).click();
    await expect(menu).toBeHidden();
    const box = page.getByRole('combobox', { name: 'Search for anything' });
    await box.fill('headphones');
    await box.press('Enter');
    await expect(page.locator('main h1')).toContainText('results for');
    await page
      .getByRole('button', { name: /Filter/ })
      .first()
      .click();
    await expect(page.getByRole('dialog').filter({ hasText: 'Condition' })).toBeVisible();
  });

  test('listing and fake checkout on a phone', async ({ page }) => {
    await openCheapListing(page, 'headphones', 0);
    await noSideScroll(page);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await expect(page.getByRole('note', { name: 'Simulation warning' })).toBeVisible();
    await noSideScroll(page);
    await payWithTestData(page);
    await expect(page.getByRole('heading', { name: 'Thanks, your order is confirmed' })).toBeVisible();
    await noSideScroll(page);
  });
});
