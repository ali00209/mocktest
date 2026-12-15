import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { seed, QUIZ } from './helpers.mjs';

const backupFile = (data) => ({
  name: 'mocktest-backup.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});

async function gotoSettings(page) {
  await page.goto('settings/');
  await page.waitForSelector('#sync-status');
}

async function gotoDashboard(page) {
  await page.goto('category/?id=c1');
  await page.waitForSelector('#quiz-list');
}

async function downloadBackup(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  return JSON.parse(readFileSync(await download.path(), 'utf8'));
}

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test('Settings downloads one backup with all data', async ({ page }) => {
  await gotoSettings(page);
  const data = await downloadBackup(page);
  expect(data.format).toBe('mocktest-backup');
  expect(data.version).toBe(1);
  expect(data.data.quizzes).toHaveLength(1);
  expect(data.data.categories).toHaveLength(2);
  expect(data.data.attempts).toEqual([]);
  expect(data.deleted).toEqual({ quizzes: {}, categories: {}, attempts: {} });
});

test('restore merges local additions and keeps deletions deleted', async ({ page }) => {
  await gotoSettings(page);
  const backup = await downloadBackup(page);

  // Make a quiz on this device that the backup does not contain.
  const local = { ...QUIZ, id: 'q2', title: 'Algebra mock', updatedAt: '2026-12-11T10:00:00.000Z' };
  await page.evaluate((quiz) => {
    const list = JSON.parse(localStorage.getItem('mocktest.quizzes.v1') || '[]');
    list.push(quiz);
    localStorage.setItem('mocktest.quizzes.v1', JSON.stringify(list));
  }, local);
  await gotoDashboard(page);
  await expect(page.locator('.quiz-card')).toHaveCount(2);

  // Restoring the older backup must not drop it.
  await gotoSettings(page);
  await page.locator('[data-role=restore-backup]').setInputFiles(backupFile(backup));
  await expect(page.locator('#toast')).toContainText('Backup merged');
  await gotoDashboard(page);
  await expect(page.locator('.quiz-card')).toHaveCount(2);
  await expect(page.locator('.quiz-card', { hasText: 'Algebra mock' })).toBeVisible();

  // Delete the seeded quiz, then restore an older copy of it.
  const card = page.locator('.quiz-card', { hasText: 'Cell biology mock 1' });
  await card.locator('details.more summary').click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog.confirm button[value=ok]').click();
  await expect(page.locator('.quiz-card', { hasText: 'Cell biology mock 1' })).toHaveCount(0);

  const oldBackup = {
    ...backup,
    data: {
      ...backup.data,
      quizzes: backup.data.quizzes.map((q) => ({ ...q, updatedAt: '2000-01-01T00:00:00.000Z' })),
    },
  };
  await gotoSettings(page);
  await page.locator('[data-role=restore-backup]').setInputFiles(backupFile(oldBackup));
  await expect(page.locator('#toast')).toContainText('Backup merged');
  await gotoDashboard(page);
  await expect(page.locator('.quiz-card')).toHaveCount(1);
  await expect(page.locator('.quiz-card', { hasText: 'Cell biology mock 1' })).toHaveCount(0);
  await expect(page.locator('.quiz-card', { hasText: 'Algebra mock' })).toBeVisible();

  const tombstones = await page.evaluate(() => JSON.parse(localStorage.getItem('mocktest.deleted.v1')));
  expect(tombstones.quizzes.q1).toBeGreaterThan(0);
});

test('restoring a file that is not a backup leaves the data alone', async ({ page }) => {
  await gotoSettings(page);
  await page.locator('[data-role=restore-backup]').setInputFiles(backupFile({ hello: 'world' }));
  await expect(page.locator('#toast')).toContainText('not a MockTest backup');
  await gotoDashboard(page);
  await expect(page.locator('.quiz-card')).toHaveCount(1);
});
