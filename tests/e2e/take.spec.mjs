import { test, expect } from '@playwright/test';
import { seed, QUIZ, BASE_PATH } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test('multiple choice shows checkboxes, not switches', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#qcard input[type=checkbox][name=a]')).toHaveCount(4);
  await expect(page.locator('#qcard .switch')).toHaveCount(0);
});

test('a full attempt grades to the expected score and shows a result', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');

  // Q1 single: option index 1 is Mitochondrion (correct)
  await page.locator('#qcard input[name=a][value="1"]').check();
  await page.getByRole('button', { name: 'Next' }).click();

  // Q2 multiple: options 0 ("2") and 1 ("3") are the primes
  await page.locator('#qcard input[name=a][value="0"]').check();
  await page.locator('#qcard input[name=a][value="1"]').check();
  await page.getByRole('button', { name: 'Next' }).click();

  // Q3 true/false: the Earth is flat, so False is correct
  await page.locator('#qcard input[name=a][value="false"]').check();

  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.locator('dialog.confirm button[value=ok]').click();

  await page.waitForURL(new RegExp(`${BASE_PATH}result/`));
  await expect(page.getByText('3 of 3 correct')).toBeVisible();
  await expect(page.locator('.badge', { hasText: 'Passed' })).toBeVisible();
});

test('an unanswered attempt scores zero', async ({ page }) => {
  await page.goto(`take/?id=${QUIZ.id}`);
  await page.waitForSelector('#qcard');
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.locator('dialog.confirm button[value=ok]').click();
  await page.waitForURL(new RegExp(`${BASE_PATH}result/`));
  await expect(page.getByText('0 of 3 correct')).toBeVisible();
});
