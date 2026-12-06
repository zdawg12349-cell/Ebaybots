import { test, expect, startGame, openCheapListing, payWithTestData, dumpStorage, dollars, resultLinks, type SeenRequest } from './fixtures';

const BANNER = '⚠️ SIMULATION. This is a fake checkout. Do NOT enter real personal or card information. Nothing is charged or sent anywhere.';

/** Made-up values typed into the form. None of them may ever show up in a network request. */
const PROBE = {
  first: 'Quokka',
  last: 'Leakprobe',
  email: 'leak.probe@example.com',
  street: '987 Leakcheck Road',
  city: 'Probeville',
  zip: '73301',
  card: '4242424242424242',
  cvv: '987',
  name: 'Quokka Leakprobe',
};
const nextYear = String((new Date().getFullYear() + 3) % 100).padStart(2, '0');

function leaks(reqs: SeenRequest[]): string[] {
  const needles = [PROBE.first, PROBE.last, PROBE.email, encodeURIComponent(PROBE.email), PROBE.street, encodeURIComponent(PROBE.street), PROBE.city, PROBE.card, '4242 4242', PROBE.name];
  const out: string[] = [];
  for (const r of reqs) for (const n of needles) if (r.url.includes(n) || (r.postData ?? '').includes(n)) out.push(`${r.method} ${r.url} contains "${n}"`);
  return out;
}

test.describe('fake checkout', () => {
  test('banner, validation, email code, processing, success, save + autofill + forget, and nothing leaves the browser', async ({ page, net }) => {
    await startGame(page);
    const before = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
    await openCheapListing(page, 'headphones', 0);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await expect(page).toHaveURL(/\/checkout\?buy=/);
    const fromRequest = net.all.length;

    await test.step('simulation warnings', async () => {
      await expect(page.getByRole('note', { name: 'Simulation warning' })).toHaveText(BANNER);
      await expect(page.getByText('Fake card fields: don’t enter a real card. Use the test card 4242 4242 4242 4242.')).toBeVisible();
    });

    await test.step('empty form shows every error and focuses the first field', async () => {
      await page.getByRole('button', { name: 'Place order' }).click();
      for (const msg of [
        'Enter your first name',
        'Enter your last name',
        'Enter a valid email address',
        'Enter a street address',
        'Enter a city',
        'Enter a state / region',
        'Enter a 5-digit ZIP code',
        'Enter a future expiry date as MM/YY',
        'Enter the 3- or 4-digit security code',
        'Enter the name on the card',
      ])
        await expect(page.getByRole('alert').filter({ hasText: msg })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'That card number isn’t valid' })).toBeVisible();
      await expect(page.locator('#co-first')).toBeFocused();
    });

    await test.step('field-level validation (Luhn, ZIP, expiry, CVV, email)', async () => {
      await page.locator('#co-first').fill(PROBE.first);
      await page.locator('#co-last').fill(PROBE.last);
      await page.locator('#co-email').fill('not-an-email');
      await page.locator('#co-street').fill(PROBE.street);
      await page.locator('#co-city').fill(PROBE.city);
      await page.locator('#co-region').selectOption('TX');
      await page.locator('#co-zip').fill('7330');
      await page.locator('#co-cardNumber').pressSequentially('4242424242424241');
      await expect(page.locator('#co-cardNumber')).toHaveValue('4242 4242 4242 4241'); // formatted as you type
      await expect(page.locator('#co-card-brand')).toHaveText('Visa');
      await page.locator('#co-expiry').pressSequentially('0120');
      await expect(page.locator('#co-expiry')).toHaveValue('01/20');
      await page.locator('#co-cvv').fill('12');
      await page.locator('#co-nameOnCard').fill(PROBE.name);
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Enter a valid email address' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'Enter a 5-digit ZIP code' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'That card number isn’t valid (try the test card 4242 4242 4242 4242)' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'Enter a future expiry date as MM/YY' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'Enter the 3- or 4-digit security code' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'Enter your first name' })).toHaveCount(0);

      await page.locator('#co-email').fill(PROBE.email);
      await page.locator('#co-zip').fill(PROBE.zip);
      await page.locator('#co-cardNumber').fill(PROBE.card);
      await page.locator('#co-expiry').fill(`12/${nextYear}`);
      await page.locator('#co-cvv').fill(PROBE.cvv);
      await expect(page.getByRole('alert')).toHaveCount(0); // errors clear as fields are fixed
    });

    await test.step('5-digit email code: auto-advance, backspace, resend cooldown, paste', async () => {
      await page.getByRole('button', { name: 'Place order' }).click();
      const dlg = page.getByRole('dialog', { name: 'Verify your email' });
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText('l***@example.com'); // the address is masked
      await expect(dlg).not.toContainText(PROBE.email);
      await expect(page.getByLabel('Digit 1 of 5')).toBeFocused();
      await page.keyboard.type('7');
      await expect(page.getByLabel('Digit 2 of 5')).toBeFocused();
      await page.keyboard.type('8');
      await expect(page.getByLabel('Digit 3 of 5')).toBeFocused();
      await page.keyboard.press('Backspace');
      await expect(page.getByLabel('Digit 2 of 5')).toBeFocused();
      await expect(page.getByLabel('Digit 2 of 5')).toHaveValue('');
      await expect(dlg.getByRole('button', { name: 'Verify' })).toBeDisabled();
      // the resend link is on a cooldown that counts down
      await expect(dlg.getByText(/Resend code in 0:(30|29|28)/)).toBeVisible();
      await expect(dlg.getByText(/Resend code in 0:2[0-7]/)).toBeVisible({ timeout: 6_000 });
      await expect(dlg.getByRole('button', { name: 'Resend code' })).toHaveCount(0);
      // paste a whole code into one box: it fills all five and submits on its own
      await page.getByLabel('Digit 2 of 5').evaluate((el) => {
        const dt = new DataTransfer();
        dt.setData('text/plain', '54321');
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      });
      for (const [i, d] of ['5', '4', '3', '2', '1'].entries()) await expect(page.getByLabel(`Digit ${i + 1} of 5`)).toHaveValue(d);
    });

    await test.step('2–4 second processing, then an animated checkmark and confetti', async () => {
      const proc = page.getByRole('alertdialog');
      await expect(proc).toContainText('Processing payment…', { timeout: 5_000 });
      const t0 = Date.now();
      await expect(proc).toContainText('Confirming with seller…', { timeout: 5_000 });
      await expect(page.getByRole('heading', { name: 'Payment successful!' })).toBeVisible({ timeout: 6_000 });
      const took = Date.now() - t0;
      expect(took).toBeGreaterThan(1_500);
      expect(took).toBeLessThan(5_000);
      await expect(page.getByRole('img', { name: 'Success' })).toBeVisible();
      await expect(page.locator('svg.check-wrap path.check-tick')).toHaveCount(1);
      await expect(page.locator('canvas[aria-hidden]')).toHaveCount(1);
    });

    await test.step('save details (last 4 only) and land on the confirmation page', async () => {
      const save = page.getByRole('dialog', { name: 'Save your details for next time?' });
      await expect(save).toBeVisible({ timeout: 6_000 });
      await expect(save).toContainText('card ending in 4242');
      await save.getByRole('button', { name: 'Save details' }).click();
      await expect(page.getByRole('heading', { name: 'Thanks, your order is confirmed' })).toBeVisible();
      const after = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
      expect(after).toBeLessThan(before);
    });

    await test.step('storage keeps last 4, brand, expiry, name and address, never the card number or CVV', async () => {
      await page.waitForTimeout(1000); // let the throttled save land
      const stored = await dumpStorage(page);
      expect(stored).toContain('"cardLast4":"4242"');
      expect(stored).toContain('"cardBrand":"Visa"');
      expect(stored).toContain(`"expiry":"12/${nextYear}"`);
      expect(stored).not.toContain(PROBE.card);
      expect(stored).not.toContain('4242 4242 4242 4242');
      expect(stored).not.toMatch(/"cvv"|"cardNumber"|"securityCode"/i);
      expect(stored).not.toContain(`"${PROBE.cvv}"`);
    });

    await test.step('second checkout: Autofill shows •••• 4242, asks only for the CVV, skips the email code', async () => {
      await openCheapListing(page, 'headphones', 3);
      await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
      await expect(page.getByText('Use your saved details')).toBeVisible();
      await expect(page.getByText(/Visa •••• 4242/).first()).toBeVisible();
      await page.getByRole('button', { name: 'Autofill (•••• 4242)' }).click();
      await expect(page.locator('#co-first')).toHaveValue(PROBE.first);
      await expect(page.locator('#co-street')).toHaveValue(PROBE.street);
      await expect(page.locator('#co-cardNumber')).toHaveCount(0); // the full number is never refilled
      await expect(page.getByText('Visa •••• 4242', { exact: true })).toBeVisible();
      await expect(page.locator('#co-cvv')).toBeFocused();
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Re-enter the 3- or 4-digit security code' })).toBeVisible();
      await page.locator('#co-cvv').fill('321');
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page.getByRole('dialog', { name: 'Verify your email' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Payment successful!' })).toBeVisible({ timeout: 8_000 });
      await expect(page.getByRole('heading', { name: 'Thanks, your order is confirmed' })).toBeVisible({ timeout: 8_000 });
    });

    await test.step('no network traffic carried any form data', async () => {
      const onCheckout = net.all.slice(fromRequest).filter((r) => new URL(r.pageUrl || 'http://x/').pathname.startsWith('/checkout'));
      expect(leaks(net.all)).toEqual([]);
      expect(
        onCheckout.filter((r) => r.postData !== null || r.method !== 'GET'),
        'non-GET requests on checkout pages',
      ).toEqual([]);
      expect(
        onCheckout.filter((r) => !r.url.startsWith('http://localhost')),
        'external requests on checkout pages',
      ).toEqual([]);
      expect(
        net.external.filter((r) => !/^https:\/\/(commons|upload)\.wikimedia\.org\//.test(r.url)),
        'external hosts other than the optional stock photos',
      ).toEqual([]);
      expect(
        net.all.filter((r) => r.method !== 'GET'),
        'non-GET requests at all',
      ).toEqual([]);
      expect(net.sockets).toEqual([]);
    });

    await test.step('Forget saved details removes them', async () => {
      await page.goto('/my/settings');
      await page.getByRole('button', { name: 'Forget saved details' }).click();
      await expect(page.getByText('Saved details forgotten')).toBeVisible();
      await page.waitForTimeout(800);
      const stored = await dumpStorage(page);
      // order receipts keep their address and last 4 (like a paper receipt); the saved Autofill record is gone
      expect(stored).not.toContain('"cardBrand"');
      expect(stored).not.toContain('"nameOnCard"');
      expect(stored).not.toContain(`"expiry":"12/${nextYear}"`);
      await openCheapListing(page, 'headphones', 5);
      await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
      await expect(page.getByText('Use your saved details')).toHaveCount(0);
      await expect(page.locator('#co-cardNumber')).toHaveValue('');
    });
  });

  test('cart checkout with two items from different sellers', async ({ page }) => {
    await startGame(page);
    await page.goto('/search?q=phone%20case&fmt=bin&max=60&sort=price_asc');
    const links = await resultLinks(page);
    const titles: string[] = [];
    for (const href of links.slice(0, 2)) {
      await page.goto(href);
      titles.push((await page.locator('h1').first().textContent())!.trim());
      await page.getByRole('button', { name: 'Add to cart' }).click();
      await expect(page.getByRole('link', { name: /Cart, \d+ items/ })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Cart, 2 items' })).toBeVisible();
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Shopping cart' })).toBeVisible();
    for (const t of titles) await expect(page.getByText(t).first()).toBeVisible();
    await page.getByRole('button', { name: /Go to checkout/ }).click();
    await expect(page.getByText('Items (2)')).toBeVisible();
    await payWithTestData(page);
    await expect(page.getByRole('heading', { name: 'Thanks, your order is confirmed' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Track package/ })).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'Cart, 0 items' })).toBeVisible();
  });

  test('cannot pay more than the wallet holds', async ({ page }) => {
    await startGame(page);
    await page.goto('/search?q=laptop&fmt=bin&min=1500&sort=price_asc');
    const [href] = await resultLinks(page);
    await page.goto(href);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await expect(page.getByText(/isn’t enough for this order/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });
});
