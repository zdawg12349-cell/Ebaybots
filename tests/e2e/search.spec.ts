import { test, expect, startGame, skipAhead, type Page } from './fixtures';

/** Price + shipping of every result card on the page, in order. */
async function cardTotals(page: Page): Promise<number[]> {
  return page.locator('main article').evaluateAll((cards) =>
    cards.map((c) => {
      const lines = (c as HTMLElement).innerText.split('\n').map((l) => l.trim());
      const price = Number((lines.find((l) => /^\$[\d,]+\.\d\d$/.test(l)) ?? '$0').replace(/[$,]/g, ''));
      const ship = lines.find((l) => /^\+\$[\d,.]+ shipping/.test(l));
      return Math.round((price + (ship ? Number(ship.replace(/[^\d.]/g, '')) : 0)) * 100) / 100;
    }),
  );
}

async function searchMs(page: Page): Promise<number> {
  const t = (await page.getByText(/^Found in /).textContent())!;
  return t.includes('<1') ? 0 : Number(t.match(/Found in (\d+)/)![1]);
}

test.describe('search', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('autocomplete with keyboard navigation', async ({ page }) => {
    const box = page.getByRole('combobox', { name: 'Search for anything' });
    await box.click();
    await box.pressSequentially('headph');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    await expect(list.getByRole('option').first()).toBeVisible();
    expect(await list.getByRole('option').count()).toBeGreaterThan(1);
    await expect(
      list
        .getByRole('option')
        .filter({ hasText: /headphones/i })
        .first(),
    ).toBeVisible();
    // the first suggestion is the category itself: choosing it browses the category
    await box.press('ArrowDown');
    await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?cat=headphones/);
    await expect(page.locator('main h1')).toContainText(/results for/);
    // a phrase suggestion runs a text search
    await box.click();
    await box.fill('headphones wire');
    await list.getByRole('option', { name: /headphones wireless/ }).click();
    await expect(page).toHaveURL(/q=headphones(\+|%20)wireless/);
    expect(Number((await page.locator('main h1').textContent())!.replace(/[^\d]/g, ''))).toBeGreaterThan(0);
    // typed searches are remembered and offered next time the box is empty
    await box.fill('');
    await expect(page.getByRole('listbox').getByRole('option', { name: 'headphones wireless' })).toBeVisible();
  });

  test('typos are corrected and search is fast', async ({ page }) => {
    await page.goto('/search?q=hedphones');
    await expect(page.getByText('Showing results for')).toBeVisible();
    await expect(page.getByText('Showing results for').locator('strong')).toHaveText(/headphones/i);
    expect(Number((await page.locator('main h1').textContent())!.replace(/[^\d]/g, ''))).toBeGreaterThan(20);
    expect(await searchMs(page)).toBeLessThan(100);
    await page.goto('/search?q=camera');
    expect(await searchMs(page)).toBeLessThan(100);
  });

  test('filters, chips, sorting and views', async ({ page }) => {
    await page.goto('/search?q=headphones');
    const filters = page.getByRole('complementary', { name: 'Filters' });
    const total0 = Number((await page.locator('main h1').textContent())!.replace(/[^\d]/g, ''));

    await test.step('price range', async () => {
      await filters.getByLabel('Minimum price').fill('20');
      await filters.getByLabel('Maximum price').fill('80');
      await filters.getByRole('button', { name: 'Go: apply price range' }).click();
      await expect(page).toHaveURL(/min=20/);
      await expect(page).toHaveURL(/max=80/);
      await expect(page.getByRole('button', { name: /Remove filter \$20 – \$80/ })).toBeVisible();
    });

    await test.step('condition', async () => {
      await filters.getByRole('checkbox', { name: /^Used/ }).click();
      await expect(filters.getByRole('checkbox', { name: /^Used/ })).toBeChecked();
      await expect(page).toHaveURL(/cond=USED/);
      const conds = await page.locator('main article').evaluateAll((cs) => cs.map((c) => (c as HTMLElement).innerText));
      expect(conds.length).toBeGreaterThan(0);
      for (const c of conds) expect(c).toMatch(/\bUsed\b/);
    });

    await test.step('buying format', async () => {
      await filters.getByRole('checkbox', { name: /^Buy It Now/ }).click();
      await expect(filters.getByRole('checkbox', { name: /^Buy It Now/ })).toBeChecked();
      await expect(page).toHaveURL(/fmt=bin/);
      const total1 = Number((await page.locator('main h1').textContent())!.replace(/[^\d]/g, ''));
      expect(total1).toBeLessThan(total0);
    });

    await test.step('sort by price + shipping', async () => {
      const sortedBy = (xs: number[], dir: 1 | -1) => xs.length > 1 && xs.every((x, i) => i === 0 || (x - xs[i - 1]) * dir >= 0);
      await page.locator('#sort').selectOption('price_asc');
      await expect(page).toHaveURL(/sort=price_asc/);
      await expect.poll(async () => sortedBy(await cardTotals(page), 1)).toBe(true);
      for (const t of await cardTotals(page)) expect(t).toBeGreaterThanOrEqual(20);
      await page.locator('#sort').selectOption('price_desc');
      await expect(page).toHaveURL(/sort=price_desc/);
      await expect.poll(async () => sortedBy(await cardTotals(page), -1)).toBe(true);
    });

    await test.step('list and grid views', async () => {
      await page.getByRole('button', { name: 'List view' }).click();
      await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'false');
      await page.getByRole('button', { name: 'Grid view' }).click();
      await expect(page.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
    });

    await test.step('chips remove filters; the back button restores them', async () => {
      await page.getByRole('button', { name: /Remove filter Used/ }).click();
      await expect(page).not.toHaveURL(/cond=USED/);
      await page.goBack();
      await expect(page).toHaveURL(/cond=USED/);
      await page.getByRole('button', { name: 'Clear all' }).first().click();
      await expect(page).not.toHaveURL(/min=|max=|cond=|fmt=/);
    });
  });

  test('sponsored results are labelled', async ({ page }) => {
    await page.goto('/search?q=headphones');
    await expect(
      page
        .locator('main article')
        .filter({ hasText: /Sponsored/i })
        .first(),
    ).toBeVisible();
  });

  test('saved search with new-listing alerts', async ({ page }) => {
    await page.goto('/search?q=phone');
    await page.getByRole('button', { name: 'Save this search' }).click();
    await expect(page.getByText('Search saved')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Saved search' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/my/saved');
    await expect(page.getByText('phone').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alerts on' }).first()).toHaveAttribute('aria-pressed', 'true');
    // bots keep listing; a few hours later there are new matches
    await skipAhead(page, '+3 hours', 2);
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByText(/new results? for “phone”/).first()).toBeVisible();
  });
});
