import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const tokens = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'style', 'tokens.json'), 'utf8'));

// --- Style guide (/style) ---
test.describe('Style guide', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/style/');
  });

  test('stays out of search', async ({ page }) => {
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('lists every color token with a live value', async ({ page }) => {
    const rows = page.locator('#color-rows tr');
    await expect(rows).toHaveCount(Object.keys(tokens.color.dark).length);
    for (const value of await page.locator('#color-rows tr td:nth-child(3)').allTextContents()) {
      expect(value.trim()).not.toBe('');
    }
  });

  test('lists every season, type size and space step', async ({ page }) => {
    await expect(page.locator('#season-rows tr')).toHaveCount(Object.keys(tokens.seasons).length);
    await expect(page.locator('#type-rows tr')).toHaveCount(Object.keys(tokens.type).length);
    await expect(page.locator('#space-rows tr')).toHaveCount(Object.keys(tokens.space).length);
  });

  test('has the sketch filter the kit needs', async ({ page }) => {
    await expect(page.locator('filter#sketch-outline')).toBeAttached();
  });

  test('season picker loads the season the way the site does', async ({ page }) => {
    const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim());
    await page.goto('/style/?theme=none');
    await expect(page.getByLabel('None')).toBeChecked();
    const before = await accent();
    await page.getByLabel('Christmas').check();
    await page.waitForURL(/theme=christmas/);
    await expect(page.locator('html')).toHaveAttribute('data-christmas', 'true');
    await expect(page.locator('.christmas-lights')).toBeAttached();
    expect(await accent()).not.toBe(before);
  });

  test('cards and frames stay put on hover', async ({ page }) => {
    for (const sel of ['.experiment-card', '.book-card', '.sg-toc a']) {
      const el = page.locator(sel).first();
      await el.scrollIntoViewIfNeeded();
      const box = () => el.evaluate(e => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight].join());
      const before = await box();
      await el.hover();
      expect(await box()).toBe(before);
    }
  });

  test('signature draws itself when scrolled into view, then rests fully drawn', async ({ page }) => {
    const sig = page.locator('svg.signature');
    await expect(sig).toHaveClass(/is-waiting/);
    await sig.scrollIntoViewIfNeeded();
    await expect(sig).toHaveClass(/is-drawing/);
    await expect(sig).not.toHaveClass(/is-(drawing|waiting)/, { timeout: 6000 });
  });

  test('renders the real components', async ({ page }) => {
    await expect(page.locator('#cards ~ .sg-cards .experiment-card.sketch-frame')).toHaveCount(2);
    await expect(page.locator('#cards ~ .sg-cards .book-card.sketch-frame')).toHaveCount(2);
    await expect(page.locator('.page-home .experience-grid .experience')).toHaveCount(2);
    await expect(page.locator('.persistent-nav')).toBeAttached();
  });
});
