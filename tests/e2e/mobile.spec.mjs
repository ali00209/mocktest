import { test, expect } from '@playwright/test';
import { seed, QUIZ } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test('take page fits the phone width with no horizontal scroll', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflows).toBe(false);
});

test('bottom action bar keeps all four actions in two rows', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  const buttons = page.locator('.take-nav .btn');
  await expect(buttons).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(buttons.nth(i)).toBeVisible();
  const barHeight = await page.locator('.take-nav').evaluate((el) => el.getBoundingClientRect().height);
  // Two single-line rows; a wrapped three-column bar was taller than this.
  expect(barHeight).toBeLessThan(120);
});
