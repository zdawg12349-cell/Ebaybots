import type { Locator, Page } from '@playwright/test';
import { test, expect, startGame, resultLinks, openCheapListing } from './fixtures';

/**
 * Typing must never be interrupted. The game clock re-renders pages every half second, and
 * that once made pop-ups pull the cursor back to their first field mid-word. Each check types
 * slowly (across many clock ticks), then makes sure every letter landed and the field still
 * has the cursor.
 */
const TEXT = 'Typing slowly across ticks';

async function typeSlowly(field: Locator, text = TEXT): Promise<void> {
  await field.click();
  await field.pressSequentially(text, { delay: 110 }); // about 3 seconds: 6 or more clock ticks
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(text);
}

/** Type into a numeric field: value and focus must hold just the same. */
async function typeNumber(field: Locator, digits: string): Promise<void> {
  await field.click();
  await field.fill('');
  await field.pressSequentially(digits, { delay: 350 });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(digits);
}

async function openOfferListing(page: Page): Promise<void> {
  await page.goto('/search?q=watch&fmt=offers&min=50&max=400');
  const [href] = await resultLinks(page);
  await page.goto(href);
}

test.describe('typing is never interrupted', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('Make an offer: the amount and the message to the seller', async ({ page }) => {
    await openOfferListing(page);
    await page.getByRole('button', { name: 'Make offer' }).click();
    const dlg = page.getByRole('dialog', { name: 'Make an offer' });
    await expect(dlg.locator('#offer-amt')).toBeFocused();
    await typeNumber(dlg.locator('#offer-amt'), '65');
    await typeSlowly(dlg.locator('#offer-msg'));
    // the amount typed earlier is still there
    await expect(dlg.locator('#offer-amt')).toHaveValue('65');
    // and the cursor still stays put a few more ticks after typing stops
    await page.waitForTimeout(1500);
    await expect(dlg.locator('#offer-msg')).toBeFocused();
  });

  test('Ask a question, and the header search box', async ({ page }) => {
    await openCheapListing(page);
    await page.getByRole('button', { name: 'Ask a question' }).click();
    const dlg = page.getByRole('dialog', { name: 'Contact seller' });
    await typeSlowly(dlg.locator('#contact-msg'));
    await dlg.getByRole('button', { name: 'Close dialog' }).click();
    await expect(dlg).toBeHidden();
    await typeSlowly(page.getByRole('combobox', { name: 'Search for anything' }), 'vintage camera lens');
  });

  test('checkout address fields', async ({ page }) => {
    await openCheapListing(page);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
    await typeSlowly(page.locator('#co-first'), 'Alexandra');
    await typeSlowly(page.locator('#co-street'), '1200 Example Avenue');
    await typeSlowly(page.locator('#co-email'), 'player@example.com');
    // the 5-digit email code, one digit at a time, slowly
    await page.getByRole('button', { name: 'Fill with test data' }).click();
    await page.getByRole('button', { name: 'Place order' }).click();
    const verify = page.getByRole('dialog', { name: 'Verify your email' });
    await expect(verify).toBeVisible();
    for (const [i, d] of [...'12345'].entries()) {
      if (i === 4) break;
      await page.waitForTimeout(700);
      await page.keyboard.type(d);
      await expect(page.getByLabel(`Digit ${i + 2} of 5`)).toBeFocused();
    }
    await page.waitForTimeout(700);
    await page.keyboard.type('5');
    await expect(page.getByText('Payment successful!')).toBeVisible({ timeout: 15_000 });
  });

  test('the sell form, and it saves itself as a draft', async ({ page }) => {
    await page.goto('/sell');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
    await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
    await page.locator('#sell-title-in').fill('');
    await typeSlowly(page.locator('#sell-title-in'), 'My autosaved listing title');
    await typeSlowly(page.locator('#sell-desc'), 'Works great, a few light marks on the back.');
    await expect(page.getByRole('button', { name: 'Draft saved' })).toBeVisible({ timeout: 5000 });
    // leaving and coming back keeps everything typed
    await page.reload();
    await page.goto('/sell');
    await expect(page.getByRole('heading', { name: 'Continue a draft' })).toBeVisible();
    await page.getByRole('link', { name: 'Continue' }).first().click();
    await expect(page.locator('#sell-title-in')).toHaveValue('My autosaved listing title');
    await expect(page.locator('#sell-desc')).toHaveValue('Works great, a few light marks on the back.');
  });

  test('settings and search filters', async ({ page }) => {
    await page.goto('/my/settings');
    await page.locator('#set-user').fill('');
    await typeSlowly(page.locator('#set-user'), 'slow_typer_99');
    await typeSlowly(page.locator('#set-bio'));
    await page.goto('/search?q=headphones');
    const min = page.getByLabel('Minimum price').first();
    await typeNumber(min, '25');
  });
});
