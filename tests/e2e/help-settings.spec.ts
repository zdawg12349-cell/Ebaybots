import { readFileSync } from 'node:fs';
import { test, expect, startGame } from './fixtures';

test.describe('help center', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('search articles, read one, and ask the on-device assistant', async ({ page, net }) => {
    await page.goto('/help');
    await expect(page.locator('main h1')).toHaveText('How can we help?');
    await page.getByLabel('Search help articles').first().fill('return');
    await expect(page.getByRole('region', { name: 'Search results' }).getByRole('status')).toContainText(/articles? match “return”/);
    await page.getByRole('region', { name: 'Search results' }).getByRole('link').first().click();
    await expect(page).toHaveURL(/\/help\/[a-z-]+/);
    await expect(page.getByRole('navigation', { name: 'On this page' })).toBeVisible();

    await page.goto('/help');
    const before = net.all.length;
    await page.locator('#assist-in').fill('How do I get my money back if an item is broken?');
    await page.getByRole('button', { name: 'Send question' }).click();
    const log = page.getByRole('log', { name: 'Conversation with the BotBay Assistant' });
    await expect(log).toContainText(/return|refund|Guarantee/i, { timeout: 10_000 });
    // the assistant runs locally: asking it makes no network request
    expect(net.all.slice(before).filter((r) => !r.url.startsWith('http://localhost') || r.method !== 'GET')).toEqual([]);
  });

  test('authentication center explains the program', async ({ page }) => {
    await page.goto('/auth-center');
    await expect(page.locator('main h1')).toHaveText('The Authentication Center');
    await expect(page.locator('main h2').first()).toBeVisible();
  });
});

test.describe('settings', () => {
  test.beforeEach(async ({ page }) => startGame(page));

  test('dark mode is applied and remembered', async ({ page }) => {
    await page.goto('/my/settings');
    await page.getByRole('button', { name: 'dark', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.goto('/my/settings');
    await page.getByRole('button', { name: 'light', exact: true }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });

  test('sim speed and skip ahead', async ({ page }) => {
    await page.goto('/my/settings#clock');
    await page.getByRole('button', { name: '5×', exact: true }).click();
    await expect(page.getByRole('button', { name: '5×', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTitle('Simulation speed')).toHaveText('5×'); // the header shows the speed
    await page.getByRole('button', { name: '+1 min', exact: true }).click();
    await expect(page.getByText('Skipped ahead 1 min')).toBeVisible();
  });

  test('backup download, and erase everything starts a new game', async ({ page }) => {
    await page.goto('/my/settings');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download a backup' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^botbay-save-\d{4}-\d{2}-\d{2}\.json$/);
    const backup = test.info().outputPath('backup.json');
    await file.saveAs(backup);
    const saved = JSON.parse(readFileSync(backup, 'utf8'));
    expect(saved.app).toBe('botbay');
    expect(saved.state.checkout.saved).toBeNull(); // Autofill details are never exported

    const name = (await page.locator('header').getByText(/^Hi /).textContent())!;
    await page.getByRole('button', { name: 'Erase everything' }).click();
    const dlg = page.getByRole('dialog', { name: 'Erase everything?' });
    // a typed confirmation guards the destructive button
    await expect(dlg.getByRole('button', { name: 'Erase and restart' })).toBeDisabled();
    await dlg.getByLabel('Type ERASE to confirm').fill('erase');
    await dlg.getByRole('button', { name: 'Erase and restart' }).click();
    await expect(page.getByRole('button', { name: 'Start trading' })).toBeVisible({ timeout: 90_000 });
    await page.getByRole('button', { name: 'Start trading' }).click();
    await expect(page.getByTitle('Wallet balance (simulated)')).toHaveText(/\$1,000\.00/);
    expect(await page.locator('header').getByText(/^Hi /).textContent()).not.toBe(name);

    // restoring the backup brings the old player back
    await page.goto('/my/settings');
    await page.locator('input[type="file"][accept*="json"]').setInputFiles(backup);
    await expect(page.getByText('Save imported')).toBeVisible();
    await expect(page.locator('header').getByText(/^Hi /)).toHaveText(name, { timeout: 30_000 });
  });
});
