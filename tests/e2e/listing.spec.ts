import { test, expect, startGame, openCheapListing, resultLinks, skipAhead, dollars } from './fixtures';

test.describe('listing page', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('photo gallery: thumbnails, hover zoom, full-screen lightbox', async ({ page }) => {
    // the market turns over with time, so find a listing that has at least three photos
    const thumbs = page.getByRole('tablist', { name: 'Photos' }).getByRole('tab');
    for (let i = 0; i < 8; i++) {
      await openCheapListing(page, 'camera', i, 400);
      if ((await thumbs.count()) >= 3) break;
    }
    expect(await thumbs.count()).toBeGreaterThanOrEqual(3);
    await thumbs.nth(1).click();
    await expect(thumbs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Next photo' }).first().click();
    await expect(thumbs.nth(2)).toHaveAttribute('aria-selected', 'true');

    // hover zoom on the main image
    const main = page.getByRole('button', { name: /Open full screen$/ });
    await expect(main.locator('img')).toBeVisible({ timeout: 45_000 }); // the photo has rendered
    await main.hover({ position: { x: 120, y: 120 } });
    await expect(main.locator('div[style*="background-size: 220%"]')).toBeVisible();

    // lightbox
    await main.click();
    const box = page.getByRole('dialog', { name: /^Photo gallery:/ });
    await expect(box).toBeVisible();
    const current = box.locator('button[aria-current="true"]');
    await expect(current).toHaveCount(1);
    const before = await current.getAttribute('aria-label');
    await page.keyboard.press('ArrowRight');
    await expect(current).not.toHaveAttribute('aria-label', before!);
    await box.getByRole('button', { name: 'Zoom in' }).click();
    await expect(box.getByRole('button', { name: 'Zoom out' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
  });

  test('item details and the price history chart', async ({ page }) => {
    await openCheapListing(page, 'headphones', 1);
    await expect(page.getByRole('heading', { name: 'About this item' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Price history' })).toBeVisible();
    const chart = page.getByRole('img', { name: /^Sold prices for / });
    await expect(chart).toBeVisible();
    await expect(chart).toHaveAttribute('aria-label', /past 90 days|past 30 days/);
    const ranges = page.getByRole('group', { name: 'Time range' });
    await ranges.getByRole('button', { name: '1Y' }).click();
    await expect(ranges.getByRole('button', { name: '1Y' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chart).toHaveAttribute('aria-label', /past year: \d+ sales, average \$[\d,.]+, low \$[\d,.]+, high \$[\d,.]+/);
    await page.getByRole('group', { name: 'Condition filter' }).getByRole('button', { name: 'All conditions' }).click();
    // crosshair tooltip
    const plot = chart.locator('rect[fill="transparent"]');
    const bb = (await plot.boundingBox())!;
    await page.mouse.move(bb.x + bb.width * 0.7, bb.y + bb.height / 2);
    await expect(page.getByRole('status').filter({ hasText: /sold/ }).first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /avg/ }).first()).toContainText('$');
    // table view for the same data
    await page.getByRole('button', { name: 'Table view' }).click();
    expect(await page.locator('table tbody tr').count()).toBeGreaterThan(3);
    await page.getByRole('button', { name: 'Hide table' }).click();
    await expect(page.locator('table')).toHaveCount(0);
  });

  test('watchlist', async ({ page }) => {
    await openCheapListing(page, 'sneakers', 0, 300);
    const title = (await page.locator('h1').first().textContent())!.trim();
    await page.getByRole('button', { name: 'Add to Watchlist' }).first().click();
    await expect(page.getByRole('button', { name: 'Watching' }).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: 'Watchlist, 1 items' })).toBeVisible();
    await page.goto('/my/watchlist');
    await expect(page.getByText(title).first()).toBeVisible();
  });

  test('best offer: validation, sending, and the seller bot answering', async ({ page }) => {
    await page.goto('/search?q=watch&fmt=offers&min=50&max=400');
    const [href] = await resultLinks(page);
    await page.goto(href);
    await expect(page.getByText('or Best Offer').first()).toBeVisible();
    const price = dollars((await page.getByText('Price', { exact: true }).locator('..').textContent())!);
    await page.getByRole('button', { name: 'Make offer' }).click();
    const dlg = page.getByRole('dialog', { name: 'Make an offer' });
    await dlg.getByRole('button', { name: /Review & send offer/ }).click();
    await expect(dlg.getByText('Enter an offer amount.')).toBeVisible();
    await dlg.locator('#offer-amt').fill(String(Math.floor(price * 0.85)));
    await dlg.locator('#offer-msg').fill('Can pay right away!');
    await dlg.getByRole('button', { name: /Review & send offer/ }).click();
    await expect(page.getByText('Offer sent')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Offer pending…' })).toBeDisabled();
    // bots answer within a few minutes: accepted, countered or declined
    await skipAhead(page, '+5 min', 2);
    await page.goto(href);
    await expect(page.getByRole('button', { name: 'Offer pending…' })).toHaveCount(0);
    await expect(page.getByText(/Seller countered|was declined|accepted|Your last offer expired/).first()).toBeVisible();
  });

  test('auction: minimum bid, confirmation, proxy bidding and My BotBay bids', async ({ page }) => {
    await page.goto('/search?q=headphones&fmt=auction&max=60&sort=ending');
    const links = await resultLinks(page);
    // pick an auction with time to spare so it doesn't end mid-test
    let opened = false;
    for (const href of links.slice(3)) {
      await page.goto(href);
      const left = (await page.getByText('Time left').locator('..').textContent()) ?? '';
      if (/\d+[dh]\b|\d{2}m/.test(left)) {
        opened = true;
        break;
      }
    }
    expect(opened).toBe(true);
    // Bots keep bidding while the test runs, and proxy bidding can make the price jump, so
    // every step reads the minimum fresh and retries if the price moved underneath it.
    const minBid = async () => dollars((await page.locator('label[for="bid"]').textContent())!);
    const priceNow = async () =>
      dollars(
        (await page
          .getByText(/^(Current|Starting) bid$/)
          .locator('..')
          .textContent())!,
      );
    expect(await minBid()).toBeGreaterThanOrEqual(await priceNow());

    // under the minimum: an inline error
    await page.locator('#bid').fill(((await minBid()) - 0.01).toFixed(2));
    await page.getByRole('button', { name: 'Place bid' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /^Enter \$[\d,]+\.\d\d or more\.$/ })).toBeVisible();

    const confirm = page.getByRole('dialog', { name: 'Confirm your bid' });
    /** Bid `extra` above the current minimum; returns the maximum that was confirmed. */
    const bid = async (extra: (min: number) => number): Promise<number> => {
      for (let tries = 0; tries < 4; tries++) {
        const amount = Math.ceil(extra(await minBid()));
        await page.locator('#bid').fill(String(amount));
        await page.getByRole('button', { name: 'Place bid' }).click();
        if (await confirm.isVisible({ timeout: 3000 }).catch(() => false)) {
          await expect(confirm).toContainText(`$${amount.toLocaleString('en-US')}.00`);
          await confirm.getByRole('button', { name: 'Confirm bid' }).click();
          await expect(confirm).toBeHidden();
          return amount;
        }
      }
      throw new Error('the price kept moving past every bid');
    };
    const winning = page.getByText('You’re the high bidder').first();
    const outbid = page.getByText('You’ve been outbid').first();

    let max = await bid((m) => m + 40);
    await expect(winning.or(outbid)).toBeVisible();
    if (await outbid.isVisible()) {
      // a bot's hidden maximum was higher: proxy bidding raised the price just past ours at once
      await expect(page.getByText(`Your max was $${max.toLocaleString('en-US')}.00.`)).toBeVisible();
      expect(await priceNow()).toBeGreaterThanOrEqual(max);
      max = await bid((m) => m * 3 + 50);
    }
    await expect(winning).toBeVisible();
    await expect(page.getByText(`Your maximum bid: $${max.toLocaleString('en-US')}.00`).first()).toBeVisible();
    // proxy bidding: the price only rises as far as needed, not to the maximum
    expect(await priceNow()).toBeLessThan(max);
    const title = (await page.locator('main h1').first().textContent())!.trim();
    await page.goto('/my/bids');
    await expect(page.locator('main').getByRole('link', { name: title }).first()).toBeVisible();
  });
});
