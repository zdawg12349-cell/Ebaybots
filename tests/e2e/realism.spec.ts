import { test, expect, startGame, payWithTestData, dollars, type Page } from './fixtures';

/** Pay again with the test data: the email is verified already and the save question was answered. */
async function payAgain(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
  await page.getByRole('button', { name: 'Fill with test data' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/checkout\/done\//, { timeout: 20_000 });
}

/** The wallet balance shown in the header. */
async function wallet(page: Page): Promise<number> {
  return dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
}

test.describe('Daily Deals', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('sales have stock and a limit of 2 per buyer; the deal stays up after you buy one', async ({ page }) => {
    const budget = await wallet(page);
    await page.goto('/deals');
    await expect(page.getByRole('heading', { name: 'Daily Deals' })).toBeVisible();
    await expect(page.getByText(/limit of 2 per buyer/)).toBeVisible();

    // a sale with at least 3 units left that two of fit the budget
    const cards = page.locator('main div.relative').filter({ hasText: / left · \d+ sold/ });
    await expect(cards.first()).toBeVisible();
    let href = '';
    for (let i = 0; i < (await cards.count()) && !href; i++) {
      const text = (await cards.nth(i).textContent())!;
      const left = Number(/(\d+) left/.exec(text)?.[1] ?? 0);
      const price = dollars(text);
      if (left >= 3 && price * 2 + 40 < budget) href = (await cards.nth(i).locator('a[href^="/itm/"]').first().getAttribute('href'))!;
    }
    expect(href).not.toBe('');

    await page.goto(href);
    const stock = page.getByLabel('Deal stock');
    await expect(stock).toContainText('Limit 2 per buyer');
    await expect(stock).toContainText(/available|left/);
    // sale items don't take offers (no way to push a deal lower still)
    await expect(page.getByRole('button', { name: 'Make offer' })).toHaveCount(0);

    await test.step('buy one: the deal is still there, with one more allowed', async () => {
      await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
      await payWithTestData(page);
      await page.goto(href);
      await expect(page.getByLabel('Deal stock')).toContainText('You bought 1 · you can buy 1 more');
      await expect(page.getByRole('button', { name: 'Buy It Now', exact: true })).toBeVisible();
    });

    await test.step('buy a second: that is the limit', async () => {
      await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
      await payAgain(page);
      await page.goto(href);
      await expect(page.getByText(/that’s the limit of 2 per buyer/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Buy It Now', exact: true })).toHaveCount(0);
    });
  });
});

test.describe('Buy It Now on auctions', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('take the Buy It Now price before anyone bids, and the auction ends', async ({ page }) => {
    const budget = await wallet(page);
    let href = '';
    for (const q of ['', 'camera', 'watch', 'cards', 'lego', 'headphones', 'console', 'guitar', 'sneakers', 'bag', 'drill', 'lens']) {
      await page.goto(`/search?q=${q}&fmt=auction&sort=newest`);
      await expect(page.locator('article a[href^="/itm/"]').first()).toBeVisible();
      const cards = page.locator('article').filter({ hasText: /or Buy It Now \$/ });
      for (let i = 0; i < (await cards.count()) && !href; i++) {
        const text = (await cards.nth(i).textContent())!;
        const bn = dollars(/or Buy It Now (\$[\d,.]+)/.exec(text)![1]);
        // 10+ minutes left, so it doesn't end while the test clicks
        if (bn + 40 < budget && /\b\d+[dh] \d+[hm]|\b[1-5]\dm \d\ds/.test(text)) href = (await cards.nth(i).locator('a[href^="/itm/"]').first().getAttribute('href'))!;
      }
      if (href) break;
    }
    expect(href).not.toBe('');
    await page.goto(href);
    const box = page.getByRole('region', { name: 'Buy It Now' });
    await expect(box).toContainText('Available until the first bid');
    const price = dollars((await box.textContent())!);
    await box.getByRole('button', { name: 'Buy It Now' }).click();
    await expect(page).toHaveURL(/\/checkout\?buy=/);
    await expect(page.locator('main')).toContainText(price.toFixed(2));
    await payWithTestData(page);
    await page.goto(href);
    await expect(page.getByText(new RegExp(`You bought this item for \\$${price.toFixed(2)}`))).toBeVisible();
  });
});

test.describe('selling: auction Buy It Now and Top Rated Plus', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('the sell form checks the 30% rule, and Top Rated Plus is explained', async ({ page }) => {
    await page.goto('/sell');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
    await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
    await page.getByRole('tab', { name: 'Auction' }).click();
    await page.locator('#sell-startPrice').fill('100');
    await page.locator('#sell-buyNow').fill('110');
    await expect(page.getByRole('note', { name: 'Top Rated Plus' })).toContainText('Top Rated Plus is for Top Rated sellers');
    await page.getByRole('button', { name: 'Review listing' }).click();
    await expect(page.getByText(/Buy It Now must be at least 30% above the starting bid/).first()).toBeVisible();
    await page.locator('#sell-buyNow').fill('130');
    await page.getByRole('button', { name: 'Review listing' }).click();
    await expect(page.getByText(/Buy It Now must be at least 30% above the starting bid/)).toHaveCount(0);

    await page.goto('/sh/performance');
    const trp = page.getByRole('region', { name: 'Top Rated Plus' });
    await expect(trp).toContainText('10% less final value fee');
    await expect(trp).toContainText('Reach Top Rated');
  });
});
