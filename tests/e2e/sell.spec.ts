import { test, expect, startGame, skipAhead, solveBotCheck, dollars } from './fixtures';

const CONDITIONS = ['New in box', 'New (other)', 'Like new', 'Used', 'Fair', 'Not working / For parts only'];

test.describe('selling', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('list a closet item, pass BotCheck, see the 13% fee, sell it to a bot and ship it', async ({ page }) => {
    await page.goto('/sell');
    await expect(page.locator('main h1')).toHaveText('What are you selling?');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
    await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();

    await test.step('the six conditions, in order, with an honesty warning', async () => {
      const radios = page.getByRole('radiogroup', { name: 'Condition' }).getByRole('radio');
      await expect(radios).toHaveCount(6);
      for (const [i, label] of CONDITIONS.entries()) await expect(radios.nth(i)).toContainText(label);
      const actual = radios.filter({ hasText: 'Actual' });
      await expect(actual).toHaveCount(1);
      const label = (await actual.textContent())!;
      const idx = CONDITIONS.findIndex((c) => label.startsWith(c));
      if (idx > 0) {
        // claiming it's better than it really is → an honesty warning
        await radios.nth(0).click();
        await expect(page.getByRole('alert').filter({ hasText: /Your item is really/ })).toBeVisible();
      }
      await actual.click();
      await expect(actual).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('alert').filter({ hasText: /Your item is really/ })).toHaveCount(0);
    });

    await test.step('photos and description', async () => {
      // an item from the closet is photographed in the 3D studio as soon as the form opens
      await expect(page.getByRole('button', { name: /Delete photo 1/ })).toBeVisible({ timeout: 90_000 });
      await expect(page.getByText(/photos added/).first()).toBeVisible();
      await page.getByRole('button', { name: 'Write it for me' }).click();
      expect((await page.locator('#sell-desc').inputValue()).length).toBeGreaterThan(40);
    });

    let price = 0;
    await test.step('suggested price and the fee breakdown', async () => {
      await page.getByRole('button', { name: /Quick sale/ }).click();
      price = Number(await page.locator('#sell-price-in').inputValue());
      expect(price).toBeGreaterThan(0);
      const shipInput = page.locator('#sell-ship'); // only there when the buyer pays shipping
      const ship = (await shipInput.count()) ? Number((await shipInput.inputValue()) || 0) : 0;
      const feeRow = page.getByText('Final value fee (13%)').locator('..');
      const fee = dollars((await feeRow.textContent())!);
      expect(fee).toBeCloseTo(Math.round((price + ship) * 0.13 * 100) / 100, 2);
    });

    await test.step('BotCheck is required for the first listing', async () => {
      await page.getByRole('button', { name: 'Review listing' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'BotCheck' })).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Review your listing' })).toHaveCount(0);
      await solveBotCheck(page);
    });

    await test.step('review, go back to edit, then post', async () => {
      await page.getByRole('button', { name: 'Review listing' }).click();
      const dialog = page.getByRole('dialog', { name: 'Review your listing' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(`Buy It Now, ${price.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`);
      await expect(dialog).toContainText('Final value fee (13%)');
      await expect(dialog.getByRole('button', { name: 'Post listing' })).toBeFocused();
      await dialog.getByRole('button', { name: 'Edit listing' }).click();
      await expect(dialog).toBeHidden();
      await expect(page).not.toHaveURL(/\/itm\//);
      await page.getByRole('button', { name: 'Review listing' }).click();
      await page.getByRole('dialog', { name: 'Review your listing' }).getByRole('button', { name: 'Post listing' }).click();
      await expect(page).toHaveURL(/\/itm\/u/);
    });

    const listingUrl = page.url();
    await test.step('it shows up in Seller Hub', async () => {
      await page.goto('/sh/listings');
      await expect(page.locator(`main a[href="${new URL(listingUrl).pathname}"]`).first()).toBeVisible();
    });

    await test.step('a bot buys it at a fair price', async () => {
      let sold = false;
      // small steps: once it sells there's a ship-by deadline, and a late seller gets cancelled on
      for (let i = 0; i < 40 && !sold; i++) {
        await skipAhead(page, '+5 min');
        await page.goto('/sh/orders');
        await expect(page.locator('main h1')).toHaveText('Orders');
        sold = (await page.locator('main a[href^="/sale/"]').count()) > 0;
      }
      expect(sold, 'a bot bought the listing').toBe(true);
    });

    await test.step('ship it: label, tracking, then delivery and buyer feedback', async () => {
      await page.locator('main a[href^="/sale/"]').first().click();
      await expect(page).toHaveURL(/\/sale\//);
      const saleUrl = page.url();
      const walletBefore = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
      const shipNow = page.getByRole('button', { name: /^Print label/ });
      await expect(shipNow).toBeVisible();
      await expect(page.getByText(/^Ship within /)).toBeVisible();
      await shipNow.click();
      const dlg = page.getByRole('dialog', { name: 'Print label & ship' });
      await expect(dlg).toContainText('BotPost');
      await dlg.getByRole('button', { name: /Buy label & ship/ }).click();
      await expect(page.getByRole('heading', { name: 'Tracking' })).toBeVisible();
      await skipAhead(page, '+30 min', 2);
      await page.goto(saleUrl);
      await expect(page.getByRole('heading', { name: 'Feedback' })).toBeVisible();
      const walletAfter = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
      expect(walletAfter).not.toBe(walletBefore); // paid out (minus the label)
    });
  });

  test('drafts survive a reload and can be continued', async ({ page }) => {
    await page.goto('/sell');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).nth(1).click();
    await page.locator('#sell-title-in').fill('Draft test listing title');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.waitForTimeout(800);
    await page.reload();
    await page.goto('/sell');
    await expect(page.getByRole('heading', { name: 'Continue a draft' })).toBeVisible();
    await expect(page.getByText('Draft test listing title')).toBeVisible();
    await page.getByRole('link', { name: 'Continue' }).first().click();
    await expect(page.locator('#sell-title-in')).toHaveValue('Draft test listing title');
    await page.goto('/sh/drafts');
    await expect(page.getByText('Draft test listing title')).toBeVisible();
  });
});
