import { test, expect, startGame, buyCheapItem, skipAhead, deliver, unboxToInspection } from './fixtures';

const ARRIVED = '📦 Your package has arrived! Unbox it now.';

test.describe('after you buy', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('tracking, delivery notification, 3D unboxing, keep, inventory and resell', async ({ page }) => {
    // the full WebGL unboxing runs on a software GPU here and shares the CPU with other workers
    test.slow();
    const { purchaseId, title } = await buyCheapItem(page, 'headphones', 0);

    await test.step('tracking page before delivery', async () => {
      await page.goto(`/order/${purchaseId}`);
      await expect(page.locator('main h1')).toHaveText(title);
      await expect(page.getByRole('list', { name: 'Shipping progress' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Tracking history' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Copy tracking number' })).toBeVisible();
      await expect(page.getByText(ARRIVED)).toHaveCount(0);
      // the unboxing page waits for the package
      await page.goto(`/unbox/${purchaseId}`);
      await expect(page.locator('main h1')).toContainText(/on its way|hasn’t arrived|not arrived|in transit/i);
    });

    await test.step('delivery raises a notification', async () => {
      await deliver(page, purchaseId);
      await page.getByRole('button', { name: /^Notifications/ }).click();
      const n = page.getByRole('button', { name: new RegExp(ARRIVED.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first();
      await expect(n).toBeVisible();
      await n.click();
      await expect(page).toHaveURL(new RegExp(`/(unbox|order)/${purchaseId}`));
    });

    await test.step('unbox it step by step', async () => {
      await page.goto(`/unbox/${purchaseId}`);
      const steps = await unboxToInspection(page);
      expect(steps.length).toBeGreaterThanOrEqual(2);
      // inspection tools
      await page.getByRole('button', { name: /^Flashlight/ }).click();
      await expect(page.getByRole('button', { name: /^Flashlight/ })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: /^Spin the turntable/ }).click();
      await page.getByRole('button', { name: /^Zoom in/ }).click();
      await page.getByRole('button', { name: /^Reset the view/ }).click();
    });

    await test.step('a screenshot of the inspection can be attached to a return', async () => {
      await page.getByRole('button', { name: /^Take a screenshot/ }).click();
      await expect(page.getByText('Screenshot saved')).toBeVisible();
      await expect(page.getByRole('button', { name: /^Take a screenshot/ })).toContainText('1');
      await page.goto(`/return/${purchaseId}`);
      const shot = page.getByRole('radiogroup', { name: 'Screenshots from your 3D inspection' }).getByRole('radio', { name: 'Inspection screenshot 1' });
      await expect(shot).toBeVisible();
      await expect(shot.locator('img')).toBeVisible();
      await shot.click();
      await expect(shot).toHaveAttribute('aria-checked', 'true');
      // back to the item (it opens straight to the inspection now)
      await page.goto(`/unbox/${purchaseId}`);
      await expect(page.getByRole('button', { name: 'Keep it' })).toBeVisible({ timeout: 60_000 });
    });

    await test.step('keep it: it goes to inventory with its true condition and cost', async () => {
      await page.getByRole('button', { name: 'Keep it' }).click();
      await page.goto('/my/inventory');
      // inventory names the item itself (not the seller's listing title) and shows what you paid
      const bought = page.locator('main article').filter({ hasText: /Bought / });
      await expect(bought).toHaveCount(1);
      await expect(bought).toContainText('True condition:');
      await expect(bought).toContainText(/Cost\s*\$\d/);
    });

    await test.step('resell it from inventory', async () => {
      await page
        .locator('main article')
        .filter({ hasText: /Bought / })
        .getByRole('link', { name: /Sell this/ })
        .or(
          page
            .locator('main article')
            .filter({ hasText: /Bought / })
            .getByRole('button', { name: /Sell this/ }),
        )
        .first()
        .click();
      await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
      await expect(page.getByText(/When you unboxed it, this item was/)).toBeVisible();
      // the form starts with studio photos of the item in its true condition
      await expect(page.getByRole('button', { name: /Delete photo 1/ })).toBeVisible({ timeout: 90_000 });
    });
  });

  test('return a purchase and follow the case', async ({ page }) => {
    const { purchaseId } = await buyCheapItem(page, 'speaker', 1);
    await page.goto(`/return/${purchaseId}`);
    // can't return before it arrives
    await expect(page.getByRole('heading', { name: 'Return an item' })).toHaveCount(0);
    await deliver(page, purchaseId);

    await page.goto(`/return/${purchaseId}`);
    await expect(page.getByRole('heading', { name: 'Return an item' })).toBeVisible();
    await page.getByRole('button', { name: 'Send return request' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible(); // a reason is required
    await page
      .getByRole('radiogroup', { name: 'Return reason' })
      .getByRole('radio', { name: /Item is not as described/ })
      .click();
    await page.locator('#ret-details').fill('The listing said it was in great shape but it has heavy scratches on the grille.');
    await page.getByRole('button', { name: 'Send return request' }).click();
    await expect(page).toHaveURL(/\/case\//);
    const caseUrl = page.url();
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
    await expect(page.getByText('heavy scratches on the grille')).toBeVisible();

    // the seller bot answers within minutes
    await skipAhead(page, '+5 min', 2);
    await page.goto(caseUrl);
    await expect(page.getByRole('heading', { name: 'What’s next' })).toBeVisible();
    const next = page.getByRole('button', { name: /Print label & ship return|Accept \$|Ask BotBay to step in|Escalate/ }).first();
    await expect(next).toBeVisible();
    await page.goto('/my/returns');
    await expect(
      page
        .getByRole('link')
        .filter({ hasText: /Item is not as described|return|case/i })
        .first(),
    ).toBeVisible();
  });
});
