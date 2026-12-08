import { test, expect, startGame, payWithTestData, skipAhead, dollars, resultLinks } from './fixtures';

const wallet = async (page: import('@playwright/test').Page) => dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);

test.describe('Low price! label', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('search shows only low-price listings, with the label and how far under the usual price', async ({ page }) => {
    await page.goto('/search?low=1&fmt=bin');
    await expect(page.getByRole('button', { name: /Low price/ }).first()).toBeVisible();
    const cards = page.locator('article');
    await expect(cards.first()).toBeVisible();
    const n = Math.min(6, await cards.count());
    for (let i = 0; i < n; i++) await expect(cards.nth(i).getByTestId('low-price')).toBeVisible();
    const [href] = await resultLinks(page);
    await page.goto(href);
    const note = page.getByTestId('low-price-note');
    await expect(note).toContainText('Low price!');
    await expect(note).toContainText(/\d+% below/);
    await expect(note).toContainText(/can also be a scam/);
  });
});

test.describe('Local pickup', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('pick a nearby seller, collect it for free, then unbox it', async ({ page }) => {
    test.slow();
    const budget = await wallet(page);
    await page.goto(`/search?pickup=1&fmt=bin&sort=price_asc&max=${Math.floor(budget / 2)}`);
    const [href] = await resultLinks(page);
    await page.goto(href);
    await expect(page.getByTestId('pickup-info')).toContainText('Local pickup available');
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    const pick = page.getByRole('radio', { name: /^Local pickup from / });
    await expect(pick).toBeVisible();
    await pick.check();
    await expect(page.getByText('Local pickup · free')).toBeVisible();
    await expect(page.getByText('Shipping', { exact: true }).locator('..')).toContainText('Free');
    const total = dollars((await page.getByText('Order total', { exact: true }).locator('..').textContent())!);
    const before = await wallet(page);
    await payWithTestData(page);
    await expect.poll(async () => wallet(page)).toBeCloseTo(before - total, 1);
    await page
      .getByRole('link', { name: /Track package/ })
      .first()
      .click();
    const order = page.getByTestId('pickup-order');
    await expect(order).toContainText('Local pickup from');
    const url = page.url();
    await skipAhead(page, '+5 min', 2);
    await page.goto(url);
    await expect(order).toContainText('Ready for pickup');
    await page.getByRole('button', { name: 'I picked it up' }).click();
    await expect(order).toContainText('You picked it up! Unbox it now.');
    await expect(page.getByRole('button', { name: /Unbox it now/ })).toBeVisible();
  });
});

test.describe('Faster shipping', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('choose Expedited at checkout: the fee is added once and shown on the order', async ({ page }) => {
    test.slow();
    // a cheap listing that ships standard and can be upgraded (its checkout offers Expedited)
    const exp = page.getByRole('radio', { name: /^Expedited from / });
    let found = false;
    for (const q of ['book', 'cards', 'shirt', 'lego', 'camera', 'watch']) {
      await page.goto(`/search?q=${q}&fmt=bin&sort=price_asc&max=150`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(500);
      if (!(await page.locator('article a[href^="/itm/"]').count())) continue;
      for (const href of (await resultLinks(page)).slice(0, 5)) {
        await page.goto(href);
        const line = page.getByText('Faster shipping at checkout:').locator('..');
        await expect(line).toBeVisible();
        if (!/Expedited \+\$/.test((await line.textContent())!)) continue;
        await page.goto(`/checkout?buy=${href.split('/itm/')[1]}`);
        await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
        await expect(page.locator('fieldset[data-testid^="delivery-"]').first()).toBeVisible();
        if (await exp.count()) {
          found = true;
          break;
        }
      }
      if (found) break;
    }
    expect(found).toBe(true);
    const before = dollars((await page.getByText('Order total', { exact: true }).locator('..').textContent())!);
    await exp.check();
    const feeRow = page.getByText('incl. faster shipping').locator('..');
    await expect(feeRow).toBeVisible();
    const fee = dollars((await feeRow.textContent())!);
    expect(fee).toBeGreaterThan(0);
    const after = dollars((await page.getByText('Order total', { exact: true }).locator('..').textContent())!);
    expect(after).toBeCloseTo(before + fee, 2);
    await payWithTestData(page);
    await page
      .getByRole('link', { name: /Track package/ })
      .first()
      .click();
    await expect(page.getByText(/Expedited shipping \(\+\$/)).toBeVisible();
  });
});

test.describe('Seller tools: insurance, order discount and charity', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('turn on insurance for every label and an order discount', async ({ page }) => {
    await page.goto('/sh/orders');
    await page.getByText('Add shipping insurance to every label').click();
    await expect(page.getByRole('switch', { name: /Add shipping insurance to every label/ })).toBeChecked();
    await page.goto('/sh/marketing');
    const chip = page.getByRole('button', { name: 'Buy 2+, save 10%', exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  });

  test('the Sell form can give a share to charity, and the fee preview shows the donation', async ({ page }) => {
    await page.goto('/sell');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
    await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
    await page.getByRole('button', { name: /Quick sale/ }).click();
    const price = Number(await page.locator('#sell-price-in').inputValue());
    await page.locator('#sell-charity').selectOption({ index: 1 });
    await page.locator('#sell-charityPct').selectOption('0.25');
    const row = page.getByText('Donation (25%)').first().locator('..');
    await expect(row).toBeVisible();
    expect(dollars((await row.textContent())!)).toBeCloseTo(Math.round(price * 0.25 * 100) / 100, 2);
    await expect(page.getByText(/At this price you’d give \$/)).toBeVisible();
  });
});
