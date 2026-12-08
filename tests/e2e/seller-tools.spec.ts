import { test, expect, startGame, solveBotCheck, payWithTestData, skipAhead, dollars, type Page } from './fixtures';

const ELIGIBLE = /Combined shipping: buy 2\+ items from/;

/** Open a listing and say whether it can ship combined, has paid shipping and fits the budget. */
async function combinable(page: Page, href: string, budget: number): Promise<number | null> {
  await page.goto(href);
  await expect(page.getByRole('button', { name: 'Buy It Now', exact: true }).or(page.getByText('Place bid'))).toBeVisible();
  const text = (await page.locator('main').textContent())!;
  if (!ELIGIBLE.test(text) || /Free shipping ·/.test(text) || !(await page.getByRole('button', { name: 'Add to cart' }).isVisible())) return null;
  const m = /(\$[\d,]+\.\d\d)\s*\+\s*\$[\d.]+ shipping/.exec(text);
  if (!m) return null;
  const price = dollars(m[1]);
  return price < budget ? price : null;
}

test.describe('Combined shipping', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('two items from one seller ship together for less, from the cart to the order', async ({ page }) => {
    test.slow();
    const budget = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
    const picked: string[] = [];
    // a seller who combines shipping, with two Buy It Now items with paid shipping that fit the budget
    for (const q of ['lego', 'cards', 'book', 'vinyl', 'figure', 'camera', 'mug', 'shirt']) {
      await page.goto(`/search?q=${q}&fmt=bin&sort=price_asc`);
      await expect(page.locator('article a[href^="/itm/"]').first()).toBeVisible();
      const hrefs = await page
        .locator('article')
        .filter({ hasText: /\+\$[\d.]+ shipping/ })
        .locator('a[href^="/itm/"]')
        .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))].slice(0, 6));
      for (const h of hrefs) {
        if (!(await combinable(page, h, budget / 3))) continue;
        const seller = (await page.getByRole('link', { name: 'See their other items' }).getAttribute('href'))!;
        await page.goto(seller);
        await expect(page.locator('article a[href^="/itm/"]').first()).toBeVisible();
        const others = await page
          .locator('article')
          .filter({ hasText: /\+\$[\d.]+ shipping/ })
          .locator('a[href^="/itm/"]')
          .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))]);
        for (const o of others.filter((x) => x !== h).slice(0, 8)) {
          if (await combinable(page, o, budget / 3)) {
            picked.push(h, o);
            break;
          }
        }
        if (picked.length) break;
      }
      if (picked.length) break;
    }
    expect(picked).toHaveLength(2);

    for (const h of picked) {
      await page.goto(h);
      await page.getByRole('button', { name: 'Add to cart' }).click();
      await expect(page.getByRole('link', { name: 'See in cart' })).toBeVisible();
    }

    await page.goto('/cart');
    const note = page.getByRole('note', { name: 'Combined shipping' });
    await expect(note).toContainText('2 items ship together in one package');
    const saved = dollars((await note.textContent())!.split('saving')[1]);
    expect(saved).toBeGreaterThan(0);
    await expect(page.getByText('Combined shipping saved')).toBeVisible();

    await page.getByRole('button', { name: 'Go to checkout' }).click();
    await expect(page.getByText(/2 items ship together in one package/)).toBeVisible();
    const row = page.getByText('Combined shipping saved').locator('..');
    expect(dollars((await row.textContent())!)).toBeCloseTo(saved, 2);
    const total = dollars((await page.getByText('Order total', { exact: true }).locator('..').textContent())!);
    const before = dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!);
    await payWithTestData(page);
    await expect(page.getByText('Combined shipping saved')).toBeVisible();
    await expect(page.getByText(/\(combined: saved \$/).first()).toBeVisible();
    await expect.poll(async () => dollars((await page.getByTitle('Wallet balance (simulated)').textContent())!)).toBeCloseTo(before - total, 1);
  });
});

test.describe('Automatic relist', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('an auction that ends unsold goes straight back up, 10% cheaper', async ({ page }) => {
    test.slow();
    await page.goto('/sell');
    await page.locator('main li button').filter({ hasText: 'Sell this' }).first().click();
    await expect(page.getByRole('heading', { name: 'Complete your listing' })).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Condition' }).getByRole('radio').filter({ hasText: 'Actual' }).click();
    await page.getByRole('button', { name: 'Write it for me' }).click();
    await page.getByRole('tab', { name: 'Auction' }).click();
    // far above the going rate, so nobody bids while the test runs
    await page.getByRole('button', { name: /Recommended/ }).click();
    const rec = Number(await page.locator('#sell-startPrice').inputValue());
    const start = Math.min(4000, Math.ceil(rec * 6));
    await page.locator('#sell-startPrice').fill(String(start));
    await page.locator('#sell-durationMin').getByRole('button', { name: '3 min' }).click();
    await page.locator('#sell-relistTimes').selectOption('2');
    await page.locator('#sell-relistDrop').selectOption('10');
    const first = Math.round(start * 0.9 * 100) / 100;
    await expect(page.getByText(/If it keeps not selling:/)).toContainText(first.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
    await solveBotCheck(page);
    await page.getByRole('button', { name: 'Review listing' }).click();
    const dialog = page.getByRole('dialog', { name: 'Review your listing' });
    await expect(dialog).toContainText('Up to 2 times, 10% lower each time');
    await dialog.getByRole('button', { name: 'Post listing' }).click();
    await expect(page).toHaveURL(/\/itm\/u/);
    await expect(page.getByRole('note', { name: 'Automatic relist' })).toContainText('up to 2 more times, 10% cheaper each time');

    await skipAhead(page, '+5 min');
    await page.goto('/sh/unsold');
    await page
      .getByRole('link', { name: /Relisted automatically · view/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/itm\/u/);
    await expect(page.getByRole('note', { name: 'Automatic relist' })).toContainText('up to 1 more time');
    await expect(page.getByRole('note', { name: 'Automatic relist' })).toContainText('Relisted 1 time so far');
    await expect(page.getByText('Starting bid').locator('..')).toContainText(first.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
    await page.goto('/my/notifications');
    await expect(page.getByText('Relisted automatically').first()).toBeVisible();
  });
});

test.describe('Bulk listing', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('list several inventory items at once from the inventory', async ({ page }) => {
    test.slow();
    await page.goto('/my/inventory');
    await page.getByRole('link', { name: 'List in bulk' }).click();
    await expect(page.getByRole('heading', { name: 'List items in bulk' })).toBeVisible();
    const boxes = page.getByRole('checkbox', { name: /^List / });
    const n = await boxes.count();
    expect(n).toBeGreaterThanOrEqual(3);
    // list all but one, at the high end of recent sales, without studio photos (quicker)
    await boxes.last().uncheck();
    await page.getByRole('button', { name: 'High', exact: true }).click();
    await page.getByText('Photograph each item').click();
    await expect(page.getByRole('switch', { name: /Photograph each item/ })).not.toBeChecked();
    await page.locator('#bulk-relist').selectOption('1');
    await expect(page.getByRole('button', { name: `List ${n - 1} items` })).toBeVisible();
    await page.getByRole('button', { name: `List ${n - 1} items` }).click();
    await expect(page.getByRole('alert')).toContainText('BotCheck');
    await solveBotCheck(page);
    await page.getByRole('button', { name: `List ${n - 1} items` }).click();
    await expect(page.getByRole('heading', { name: `${n - 1} listings created` })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('list', { name: 'New listings' }).getByRole('listitem')).toHaveCount(n - 1);

    await page.getByRole('list', { name: 'New listings' }).getByRole('link', { name: 'View listing' }).first().click();
    await expect(page).toHaveURL(/\/itm\/u/);
    await expect(page.getByRole('note', { name: 'Automatic relist' })).toBeVisible();
    await page.goto('/sh/active');
    await expect(page.getByText(`${n - 1} listings live`)).toBeVisible();
    await page.goto('/my/inventory');
    await expect(page.getByRole('button', { name: /Listed for sale \(/ })).toContainText(`(${n - 1})`);
  });
});
