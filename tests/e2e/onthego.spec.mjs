import { test, expect } from '@playwright/test';
import { seed, QUIZ } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await seed(page, { feedbackMode: 'onTheGo' });
});

test('on-the-go feedback reveals a wrong answer immediately and locks it', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.locator('label', { hasText: 'Nucleus' }).click();
  const feedback = page.locator('#qcard [role=status]');
  await expect(feedback).toContainText('Incorrect');
  await expect(page.locator('#qcard input[name=a]').first()).toBeDisabled();
});

test('on-the-go feedback marks a correct answer as correct', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.locator('label', { hasText: 'Mitochondrion' }).click();
  await expect(page.locator('#qcard [role=status]')).toContainText('Correct');
});
