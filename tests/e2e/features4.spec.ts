import { test, expect, startGame, payWithTestData, skipAhead, dollars, solveBotCheck, unboxToInspection, type Page } from './fixtures';

const wallet = async (page: Page) => dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
const rowValue = async (page: Page, label: string | RegExp) =>
  dollars(
    (await page
      .getByText(label, { exact: typeof label === 'string' })
      .first()
      .locator('..')
      .textContent())!,
  );
const COUPON_RE = /\(Use code ([A-Z]+\d+) for \$(\d+(?:\.\d\d)?) off\)/;

/** Find a bot's Buy It Now listing with a coupon code in its title, within a price range. */
async function findCouponListing(page: Page, min: number, max: number): Promise<{ href: string; code: string; off: number }> {
  for (const q of ['', 'headphones', 'lego', 'shoes', 'camera', 'watch', 'jacket', 'game', 'book', 'toy', 'phone', 'card']) {
    await page.goto(`/search?q=${encodeURIComponent(q)}&fmt=bin&min=${min}&max=${max}`);
    const cards = page.locator('article').filter({ hasText: COUPON_RE });
    await expect(page.locator('article').first()).toBeVisible();
    if (!(await cards.count())) continue;
    const card = cards.first();
    const m = (await card.textContent())!.match(COUPON_RE)!;
    const href = (await card.locator('a[href^="/itm/"]').first().getAttribute('href'))!;
    return { href, code: m[1], off: Number(m[2]) };
  }
  throw new Error('no listing with a coupon code in its title');
}

/** List every closet item at once from the inventory (Buy It Now, no studio photos). */
async function bulkListCloset(page: Page, preset: 'Quick sale' | 'High'): Promise<number> {
  await page.goto('/my/inventory');
  await page.getByRole('link', { name: 'List in bulk' }).click();
  await expect(page.getByRole('heading', { name: 'List items in bulk' })).toBeVisible();
  await page.getByRole('button', { name: preset, exact: true }).click();
  await page.getByText('Photograph each item').click();
  await expect(page.getByRole('switch', { name: /Photograph each item/ })).not.toBeChecked();
  const go = page.getByRole('button', { name: /^List \d+ items?$/ });
  const n = Number(((await go.textContent())!.match(/\d+/) ?? ['0'])[0]);
  await go.click();
  await expect(page.getByRole('alert')).toContainText('BotCheck');
  await solveBotCheck(page);
  await go.click();
  await expect(page.getByRole('heading', { name: /listings? created/ })).toBeVisible({ timeout: 20_000 });
  return n;
}

test.describe('checkout: coupon codes, donations and Pay in 4', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('apply a code from the title, give 10% to charity, pay a quarter now and see the plan in the Wallet', async ({ page }) => {
    test.slow();
    const { href, code, off } = await findCouponListing(page, 25, 60);
    await page.goto(href);
    await expect(page.locator('h1').first()).toContainText(`Use code ${code}`);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();

    await test.step('a wrong code is refused, the right one takes its amount off', async () => {
      await page.locator('#co-code').fill('NOPE99');
      await page.getByTestId('coupon-entry').getByRole('button', { name: 'Apply' }).click();
      await expect(page.locator('#co-code-err')).toBeVisible();
      const before = await rowValue(page, 'Order total');
      await page.locator('#co-code').fill(code.toLowerCase());
      await page.getByTestId('coupon-entry').getByRole('button', { name: 'Apply' }).click();
      await expect(page.getByRole('button', { name: `Remove code ${code}` })).toBeVisible();
      expect(await rowValue(page, 'Coupons')).toBeCloseTo(off, 2);
      expect(await rowValue(page, 'Order total')).toBeCloseTo(before - off, 2);
    });

    let total = 0;
    await test.step('10% to charity is added on top', async () => {
      const before = await rowValue(page, 'Order total');
      await page.getByRole('group', { name: 'Donation as a share of the order total' }).getByRole('button', { name: '10%' }).click();
      const gift = await rowValue(page, 'Donation (10%)');
      expect(gift).toBeCloseTo(Math.round(before * 10) / 100, 1);
      total = await rowValue(page, 'Order total');
      expect(total).toBeCloseTo(before + gift, 2);
      await expect(page.getByTestId('checkout-donation')).toContainText('Donations are final');
    });

    let dueToday = 0;
    await test.step('Pay in 4: a quarter today (plus the donation), three payments later', async () => {
      const pay4 = page.getByRole('radio', { name: /Pay in 4, no interest/ });
      await expect(pay4).toBeEnabled();
      await pay4.check();
      dueToday = await rowValue(page, 'Due today');
      expect(dueToday).toBeLessThan(total * 0.6);
      expect(dueToday).toBeGreaterThan(0);
      await expect(page.getByTestId('pay4-note')).toContainText('late fee');
    });

    await test.step('only today’s amount leaves the wallet', async () => {
      const before = await wallet(page);
      await payWithTestData(page);
      await expect.poll(async () => wallet(page)).toBeCloseTo(before - dueToday, 1);
      await expect(page.getByTestId('order-pay4')).toContainText('then 3 payments of');
      await expect(page.getByTestId('order-donation')).toBeVisible();
    });

    await test.step('the Wallet shows the plan and can pay early', async () => {
      await page.goto('/my/wallet');
      const plans = page.getByTestId('pay-plans');
      await expect(plans).toBeVisible();
      await expect(plans).toContainText('On track');
      await expect(plans).toContainText('Still to pay');
      await expect(page.getByText('Charity donation').first()).toBeVisible();
      const before = await wallet(page);
      await plans.getByRole('button', { name: 'Pay next payment now' }).click();
      await expect(page.getByText('Payment made')).toBeVisible();
      await expect.poll(async () => wallet(page)).toBeLessThan(before - 1);
    });
  });
});

test.describe('low on money', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('Instant Sell a closet item for cash now, and the Wallet lists the ways to get money', async ({ page }) => {
    await page.goto('/my/wallet');
    const help = page.getByTestId('money-help');
    await expect(help).toBeVisible();
    await expect(help).toContainText('There’s no free money');
    await expect(page.getByTestId('instant-total')).toContainText(/would buy \d+ of your items/);

    await page.goto('/my/inventory');
    const btn = page.getByRole('button', { name: /^Instant \$/ }).first();
    await expect(btn).toBeVisible();
    const offer = dollars((await btn.textContent())!);
    expect(offer).toBeGreaterThan(0);
    const before = await wallet(page);
    await btn.click();
    const dlg = page.getByRole('dialog', { name: 'Instant Sell' });
    await expect(dlg).toContainText('listing it usually gets you more');
    await dlg.getByTestId('instant-confirm').click();
    await expect.poll(async () => wallet(page)).toBeCloseTo(before + offer, 2);
    await page.getByRole('button', { name: /^Sold \(/ }).click();
    await expect(page.getByText(`Sold to BotBay (Instant Sell) for $${offer.toFixed(2)}`)).toBeVisible();
  });
});

test.describe('offer rules', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('store-wide auto-accept and auto-decline are saved', async ({ page }) => {
    await page.goto('/sh/offers');
    await expect(page.getByRole('heading', { name: 'Automatic offer rules' })).toBeVisible();
    await page.locator('#rule-accept').selectOption('90');
    await expect(page.getByText('Offer rules saved').first()).toBeVisible();
    await page.locator('#rule-decline').selectOption('60');
    await page.reload();
    await expect(page.locator('#rule-accept')).toHaveValue('90');
    await expect(page.locator('#rule-decline')).toHaveValue('60');
  });
});

test.describe('your own coupons', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('make a coupon on a listing, pay for it, auto add it to the title, then remove it for a refund', async ({ page }) => {
    test.slow();
    await bulkListCloset(page, 'High');
    await page.getByRole('list', { name: 'New listings' }).getByRole('link', { name: 'View listing' }).first().click();
    await expect(page).toHaveURL(/\/itm\/u/);
    const start = await wallet(page);

    await page.getByRole('button', { name: 'Make a coupon' }).click();
    const dlg = page.getByRole('dialog', { name: 'Make a coupon for this listing' });
    await dlg.locator('#cp-code').fill('save2');
    await expect(dlg.locator('#cp-code')).toHaveValue('SAVE2');
    await dlg.locator('#cp-off').fill('2');
    await dlg.getByRole('button', { name: 'Make it for $2.00' }).click();
    await expect.poll(async () => wallet(page)).toBeCloseTo(start - 2, 2);

    const box = page.getByTestId('coupon-box');
    await expect(box).toContainText('Coupon SAVE2: $2.00 off');
    await expect(box).toContainText('Buyers can’t see it yet');
    await box.getByRole('button', { name: 'Auto add to title' }).click();
    await expect(page.locator('h1').first()).toContainText('(Use coupon SAVE2 for $2 off)');
    expect(((await page.locator('h1').first().textContent()) ?? '').trim().length).toBeLessThanOrEqual(80);
    await expect(box).toContainText('It’s in your title');

    await box.getByRole('button', { name: 'Remove coupon' }).click();
    await expect.poll(async () => wallet(page)).toBeCloseTo(start, 2);
    await expect(page.locator('h1').first()).not.toContainText('Use coupon');
    await expect(page.getByRole('button', { name: 'Make a coupon' })).toBeVisible();
  });
});

test.describe('your own store', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('a new seller sees the checklist; an unknown store page says so', async ({ page }) => {
    await page.goto('/sh/store');
    await expect(page.getByTestId('store-pitch')).toContainText('$9.95 a week');
    const reqs = page.getByTestId('store-reqs');
    await expect(reqs).toContainText('Sell 3 items that reach their buyers (0/3)');
    await expect(reqs).toContainText('Good seller standing');
    await expect(page.getByTestId('store-open')).toBeDisabled();
    await page.goto('/str/no-such-store');
    await expect(page.getByText('Store not found').first()).toBeVisible();
  });

  test('sell 3 items, open a store, then visit its page', async ({ page }) => {
    test.slow();
    await page.goto('/sh/orders');
    await page.getByText('Ship automatically', { exact: true }).click();
    await expect(page.getByRole('switch', { name: /Ship automatically/ })).toBeChecked();
    const n = await bulkListCloset(page, 'Quick sale');
    expect(n).toBeGreaterThanOrEqual(3);

    const open = page.getByTestId('store-open');
    let ready = false;
    for (let i = 0; i < 24 && !ready; i++) {
      await skipAhead(page, '+30 min');
      await page.goto('/sh/store');
      await expect(page.getByTestId('store-pitch')).toBeVisible();
      ready = await open.isEnabled();
    }
    expect(ready, 'three sales delivered with a good standing').toBe(true);
    await expect(page.getByTestId('store-reqs')).toContainText('(3/3)');

    await page.locator('#st-name').fill('Test Vault');
    await page.locator('#st-about').fill('Things from my closet, shipped fast.');
    await open.click();
    await expect(page.getByText('Your store is open!').first()).toBeVisible();
    await expect(page.getByTestId('store-followers')).toBeVisible();

    await page.getByTestId('store-view').click();
    await expect(page).toHaveURL(/\/str\/test-vault$/);
    await expect(page.getByTestId('store-page')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Test Vault', level: 1 })).toBeVisible();
    await expect(page.getByTestId('store-page')).toContainText('Things from my closet, shipped fast.');

    await page.goto('/my/wallet');
    // the fee is in the history (sales keep paying out meanwhile, so the balance alone can't show it)
    const row = page.locator('tr').filter({ hasText: 'Store subscription: Test Vault' });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('−$9.95');
  });
});

test.describe('grading', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('buy a trading card, keep it, send it to the grader and get it back graded', async ({ page }) => {
    test.slow();
    // a cheap card, comic or coin, from a top-rated seller if there is one
    let href = '';
    for (const top of ['&top=1', ''])
      for (const cat of ['tcg-singles', 'sports-cards', 'comics', 'us-coins', 'retro-games', 'action-figures']) {
        if (href) break;
        await page.goto(`/search?cat=${cat}&fmt=bin&sort=price_asc&max=60${top}`);
        await expect(page.locator('main h1')).toContainText(/results? for/);
        const first = page.locator('article a[href^="/itm/"]').first();
        if (await first.count()) href = (await first.getAttribute('href'))!;
      }
    expect(href, 'a cheap gradable listing').not.toBe('');
    await page.goto(href);
    await page.getByRole('button', { name: 'Buy It Now', exact: true }).click();
    await payWithTestData(page);
    const track = page.getByRole('link', { name: /Track package/ }).first();
    const purchaseId = (await track.getAttribute('href'))!.split('/order/')[1];

    // wait for it to arrive, then keep it
    let arrived = false;
    for (let i = 0; i < 8 && !arrived; i++) {
      await skipAhead(page, '+30 min');
      await page.goto(`/order/${purchaseId}`);
      await expect(page.getByRole('heading', { name: 'Tracking history' })).toBeVisible();
      arrived = await page.getByText('📦 Your package has arrived! Unbox it now.').isVisible();
    }
    expect(arrived).toBe(true);
    await page.goto(`/unbox/${purchaseId}`);
    await unboxToInspection(page);
    const keep = page.getByRole('button', { name: 'Keep it' });
    await expect(keep).toBeVisible({ timeout: 60_000 });
    await keep.click();

    await page.goto('/my/inventory');
    const card = page.locator('main article').filter({ hasText: /Bought / });
    await expect(card).toHaveCount(1);
    await card.getByRole('button', { name: 'Grade it' }).click();
    const dlg = page.getByRole('dialog', { name: 'Send to CertiBot Grading' });
    await expect(dlg.getByTestId('grade-odds')).toContainText('CBG');
    await dlg.getByText('Express').click();
    const fee = dollars((await dlg.getByTestId('grade-send').textContent())!);
    expect(fee).toBeGreaterThanOrEqual(40); // express: $15 × 2 + $10 at least
    const before = await wallet(page);
    await dlg.getByTestId('grade-send').click();
    await expect.poll(async () => wallet(page)).toBeCloseTo(before - fee, 2);
    await expect(card.getByTestId('inv-grading')).toBeVisible();

    await skipAhead(page, '+5 min', 2);
    await page.goto('/my/inventory');
    await expect(card.getByTestId('inv-grade').or(card.getByText('not genuine, returned ungraded'))).toBeVisible();
    await expect(card.getByTestId('inv-grading')).toHaveCount(0);
  });
});
