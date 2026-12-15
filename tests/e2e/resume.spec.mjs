import { test, expect } from '@playwright/test';
import { seed, QUIZ, BASE_PATH } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test('an in-progress attempt survives a reload and offers Resume', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.locator('label', { hasText: 'Mitochondrion' }).click();
  await page.reload();
  await expect(page.locator('.notice', { hasText: 'Resumed your attempt' })).toBeVisible();
  await expect(page.locator('#qcard input[name=a]:checked')).toHaveCount(1);

  await page.goto('category/?id=c1');
  await expect(page.locator('.quiz-card', { hasText: 'Cell biology mock 1' })
    .getByRole('link', { name: 'Resume' })).toBeVisible();
});

test('Quit asks for confirmation and clears the attempt', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.locator('label', { hasText: 'Mitochondrion' }).click();
  await page.getByRole('button', { name: 'Quit' }).click();
  await page.locator('dialog.confirm button[value=ok]').click();
  await page.waitForURL(new RegExp(`${BASE_PATH}$`));
  await page.goto('category/?id=c1');
  await expect(page.locator('.quiz-card', { hasText: 'Cell biology mock 1' })
    .getByRole('link', { name: 'Take test' })).toBeVisible();
});

test('Cancelling Quit keeps the attempt', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.getByRole('button', { name: 'Quit' }).click();
  await page.locator('dialog.confirm button.btn.ghost').click();
  await expect(page).toHaveURL(new RegExp(`take/\\?id=${QUIZ.id}`));
  await expect(page.locator('#qcard')).toBeVisible();
});
