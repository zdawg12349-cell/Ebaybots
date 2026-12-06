import { test, expect, startGame, openCheapListing } from './fixtures';

test.describe('home page', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('hero carousel: auto-advance, pause, arrows, dots, keyboard, and only the visible slide is reachable', async ({ page }) => {
    const hero = page.getByRole('region', { name: 'Featured on BotBay' });
    const current = hero.locator('button[aria-current="true"]');
    await expect(current).toHaveAttribute('aria-label', 'Show slide 1: Welcome');
    await expect(hero.getByRole('heading', { name: 'Turn $1,000 of fake money into a flipping empire.' })).toBeVisible();

    // it advances on its own while nobody is interacting with it
    await page.mouse.move(2, 2);
    await expect(current).toHaveAttribute('aria-label', 'Show slide 2: Daily Deals', { timeout: 12_000 });

    // the pause button stops it
    await hero.getByRole('button', { name: 'Pause slideshow' }).click();
    await page.mouse.move(2, 2);
    await page
      .locator('footer')
      .first()
      .click({ position: { x: 2, y: 2 } }); // move focus out of the carousel
    await page.waitForTimeout(8_000);
    await expect(current).toHaveAttribute('aria-label', 'Show slide 2: Daily Deals');
    await expect(hero.getByRole('button', { name: 'Play slideshow' })).toBeVisible();

    await hero.getByRole('button', { name: 'Next slide' }).click();
    await expect(current).toHaveAttribute('aria-label', 'Show slide 3: Certified refurbished');
    await hero.getByRole('button', { name: 'Previous slide' }).click();
    await expect(current).toHaveAttribute('aria-label', 'Show slide 2: Daily Deals');
    await hero.getByRole('button', { name: 'Show slide 4: Collectibles & Authenticity Guarantee' }).click();
    await expect(current).toHaveAttribute('aria-label', /Show slide 4/);
    await page.keyboard.press('ArrowRight');
    await expect(current).toHaveAttribute('aria-label', /Show slide 5: Today's pick/);
    await page.keyboard.press('ArrowRight'); // wraps around
    await expect(current).toHaveAttribute('aria-label', 'Show slide 1: Welcome');

    // hidden slides are inert: their links can't be tabbed to or read out
    await expect(hero.locator('[aria-roledescription="slide"][inert]')).toHaveCount(4);
    await expect(hero.getByRole('link', { name: 'Shop refurbished' })).toHaveCount(0);

    // a slide's call to action goes where it says
    await hero.getByRole('button', { name: 'Show slide 3: Certified refurbished' }).click();
    await hero.getByRole('link', { name: 'Shop refurbished' }).click();
    await expect(page).toHaveURL(/refurb=1/);
    await expect(page.getByRole('button', { name: /Remove filter Certified refurbished/ })).toBeVisible();
  });

  test('sections: refurbished, collectibles, authenticity, and recommendations based on the watchlist', async ({ page }) => {
    for (const name of ['Certified refurbished', 'Collectibles & trading cards', 'Authenticity Guarantee picks', 'Daily Deals', 'Trending now', 'Ending soon']) {
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Based on your watchlist' })).toHaveCount(0);
    await openCheapListing(page, 'headphones', 0);
    await page.getByRole('button', { name: 'Add to Watchlist' }).first().click();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Your Watchlist', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Based on your watchlist' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recently viewed' })).toBeVisible();
  });

  test('profit starts at zero: the closet you begin with is not a gain', async ({ page }) => {
    const card = page.locator('main a[href="/my/stats"]').first();
    await expect(card).toContainText('+$0.00 since you started');
    await page.goto('/my/stats');
    await expect(page.getByText(/You began with \$1,000\.00 cash and a closet worth \$[\d,.]+\./)).toBeVisible();
  });
});
