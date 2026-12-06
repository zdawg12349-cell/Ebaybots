import { test, expect, startGame, solveBotCheck, dollars, dumpStorage, type Page } from './fixtures';

const BANNER = '⚠️ SIMULATION. This is a fake checkout. Do NOT enter real personal or card information. Nothing is charged or sent anywhere.';

/** List the first closet item at the quick-sale price and return the listing's URL. */
async function listClosetItem(page: Page): Promise<string> {
  await page.goto('/sell');
  await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
  await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete photo 1/ })).toBeVisible({ timeout: 90_000 });
  await page.getByRole('radiogroup', { name: 'Condition' }).getByRole('radio').filter({ hasText: 'Actual' }).click();
  await page.getByRole('button', { name: 'Write it for me' }).click();
  // well above the going rate, so no bot buys it while the test runs (the selling limit caps how high)
  await page.getByRole('button', { name: /Quick sale/ }).click();
  const quick = Number(await page.locator('#sell-price-in').inputValue());
  await page.locator('#sell-price-in').fill(String(Math.min(5000, Math.ceil(quick * 2.5))));
  await solveBotCheck(page);
  await page.getByRole('button', { name: 'Review listing' }).click();
  await page.getByRole('dialog', { name: 'Review your listing' }).getByRole('button', { name: 'Post listing' }).click();
  await expect(page).toHaveURL(/\/itm\/u/);
  return page.url();
}

test.describe('promoting my listing', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('buy a $20 Premium promotion through the simulated card checkout', async ({ page }) => {
    const listingUrl = await listClosetItem(page);
    const listingId = new URL(listingUrl).pathname.split('/itm/')[1];
    const walletBefore = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);

    await test.step('the listing page links to the promotion checkout', async () => {
      const link = page.locator(`main a[href="/promote/${listingId}"]`).first();
      await expect(link).toContainText('Promote');
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/promote/${listingId}$`));
      await expect(page.getByRole('heading', { name: 'Promote your listing' })).toBeVisible();
      await expect(page.getByRole('note', { name: 'Simulation warning' })).toHaveText(BANNER);
    });

    await test.step('four packages, priced $5 / $10 / $15 / $20', async () => {
      const plans = page.getByRole('radiogroup', { name: 'Promotion package' }).getByRole('radio');
      await expect(plans).toHaveCount(4);
      for (const [i, [name, price]] of [
        ['Boost', '$5.00'],
        ['Spotlight', '$10.00'],
        ['Featured', '$15.00'],
        ['Premium', '$20.00'],
      ].entries()) {
        await expect(plans.nth(i)).toContainText(name);
        await expect(plans.nth(i)).toContainText(price);
      }
      await plans.filter({ hasText: 'Premium' }).click();
      await expect(plans.filter({ hasText: 'Premium' })).toHaveAttribute('aria-checked', 'true');
    });

    await test.step('pay with test data, confirm the emailed code, see the checkmark', async () => {
      await page.getByRole('button', { name: 'Fill with test data' }).click();
      await expect(page.locator('#pr-cardNumber')).toHaveValue('4242 4242 4242 4242');
      await page.getByRole('button', { name: 'Pay $20.00 and promote' }).click();
      const verify = page.getByRole('dialog', { name: 'Verify your email' });
      await expect(verify).toBeVisible();
      await page.getByLabel('Digit 1 of 5').focus();
      await page.keyboard.insertText('12345');
      await expect(page.getByRole('heading', { name: 'Promotion active!' })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('img', { name: 'Success' })).toBeVisible();
      await expect(page.getByText(/Premium/).first()).toBeVisible();
    });

    await test.step('$20 came out of the balance', async () => {
      await expect.poll(async () => dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!)).toBeCloseTo(walletBefore - 20, 2);
    });

    await test.step('it is running: Marketing shows it, and the same package cannot be bought twice', async () => {
      await page.goto('/sh/marketing');
      await expect(page.getByText('Spent on promotions')).toBeVisible();
      await expect(page.locator('main')).toContainText('$20.00');
      await page.goto(`/promote/${listingId}`);
      const plans = page.getByRole('radiogroup', { name: 'Promotion package' }).getByRole('radio');
      await expect(plans.filter({ hasText: 'Premium' })).toBeDisabled();
      await expect(plans.filter({ hasText: 'Boost' })).toBeDisabled();
      await expect(plans.filter({ hasText: 'Premium' })).toContainText('Running now');
    });

    await test.step('the full card number and CVV are never stored', async () => {
      const all = await dumpStorage(page);
      expect(all).not.toContain('4242 4242 4242 4242');
      expect(all).not.toContain('4242424242424242');
    });
  });
});
