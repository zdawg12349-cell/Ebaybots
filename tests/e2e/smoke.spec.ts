import { test, expect, startGame } from './fixtures';

test.describe('first visit', () => {
  test('welcome screen, $1,000 starting balance, and it remembers you', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to BotBay' })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText('Start with a simulated $1,000')).toBeVisible();
    await page.getByRole('button', { name: 'Start trading' }).click();

    await expect(page.getByTitle('Wallet balance (simulated)')).toHaveText(/\$1,000\.00/);
    // home page rails
    await expect(page.getByRole('heading', { name: 'Sponsored items' })).toBeVisible();
    await expect(page.locator('a[href^="/itm/"]').first()).toBeVisible();

    // state lives in IndexedDB: a reload doesn't start a new game
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByTitle('Wallet balance (simulated)')).toHaveText(/\$1,000\.00/);
    await page.waitForTimeout(1500);
    await expect(page.getByRole('heading', { name: 'Welcome to BotBay' })).toBeHidden();
  });
});

test.describe('every page renders', () => {
  const ROUTES: [string, RegExp | string][] = [
    ['/', 'marketplace run by bots'],
    ['/search?q=camera', /results for “camera”/],
    ['/deals', 'Daily Deals'],
    ['/cart', /items in your cart/],
    ['/my', /^Hi, /],
    ['/my/watchlist', 'Watchlist'],
    ['/my/purchases', 'Purchases'],
    ['/my/inventory', 'Inventory'],
    ['/my/bids', 'Bids & offers'],
    ['/my/saved', 'Saved searches'],
    ['/my/messages', 'Messages'],
    ['/my/returns', 'Returns & cases'],
    ['/my/wallet', 'Wallet & BotBucks'],
    ['/my/stats', 'Stats & achievements'],
    ['/my/settings', 'Settings'],
    ['/my/notifications', 'Notifications'],
    ['/my/feedback', 'Feedback'],
    ['/my/recent', 'Recently viewed'],
    ['/sell', 'What are you selling?'],
    ['/sell/bulk', 'List items in bulk'],
    ['/sh', 'Overview'],
    ['/sh/listings', 'Active listings'],
    ['/sh/orders', 'Orders'],
    ['/sh/research', 'Product research'],
    ['/sh/performance', 'Performance'],
    ['/sh/marketing', 'Marketing'],
    ['/sh/offers', 'Offers'],
    ['/sh/drafts', 'Drafts'],
    ['/sh/questions', 'Buyer questions'],
    ['/sh/store', 'Store'],
    ['/help', 'How can we help?'],
    ['/help/returns', 'Returns & refunds'],
    ['/help/stores', 'Your own store'],
    ['/help/grading', 'Grading collectibles'],
    ['/help/money', 'Running low on money'],
    ['/auth-center', 'The Authentication Center'],
  ];

  test('main routes load without errors', async ({ page }) => {
    await startGame(page);
    for (const [path, heading] of ROUTES) {
      await test.step(path, async () => {
        await page.goto(path);
        // exactly one h1 per page, and it names the page
        await expect(page.locator('main h1')).toHaveCount(1);
        await expect(page.locator('main h1')).toContainText(heading);
        await expect(page.getByText('Something went wrong')).toHaveCount(0);
      });
    }
  });

  test('unknown pages get a friendly 404', async ({ page }) => {
    await startGame(page);
    await page.goto('/this/does/not/exist');
    await expect(page.locator('main h1')).toHaveText('Beep boop. Page not found.');
    await expect(page.locator('main').getByRole('link').first()).toBeVisible();
  });
});
