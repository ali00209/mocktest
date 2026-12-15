import { test, expect } from '@playwright/test';
import { seed, gotoDashboard, BASE_PATH } from './helpers.mjs';

test.beforeEach(async ({ page }) => {
  await seed(page);
});

test('top bar has three icon tabs and no Create quiz button', async ({ page }) => {
  await gotoDashboard(page);
  const nav = page.locator('.topbar nav a');
  await expect(nav).toHaveCount(3);
  await expect(nav.nth(0)).toHaveText(/Dashboard/);
  await expect(nav.nth(1)).toHaveText(/Results/);
  await expect(nav.nth(2)).toHaveText(/Settings/);
  for (let i = 0; i < 3; i++) {
    await expect(nav.nth(i).locator('svg')).toHaveCount(1);
  }
  await expect(page.locator('.topbar').getByText('Create quiz')).toHaveCount(0);
});

test('sync controls live on Settings, not the dashboard', async ({ page }) => {
  await gotoDashboard(page);
  await expect(page.locator('#sync-status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download backup' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/settings\/?$/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download backup' })).toBeVisible();
  await expect(page.locator('#sync-status')).toBeVisible();
});

test('seeded quiz card renders with a Take test action', async ({ page }) => {
  await gotoDashboard(page);
  const card = page.locator('.quiz-card', { hasText: 'Cell biology mock 1' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: 'Take test' })).toBeVisible();
});

test('New quiz opens the editor dialog on the Details step', async ({ page }) => {
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'New quiz' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.step-tab[aria-selected="true"]')).toContainText('Details');
  await expect(page).toHaveURL(new RegExp(`${BASE_PATH}category/\\?id=c1$`));
});

test('editor steps run Details, Settings, Questions and back again', async ({ page }) => {
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'New quiz' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await dialog.locator('[data-action=step-next]').click();
  await expect(dialog.locator('.step-tab[aria-selected="true"]')).toContainText('Settings');
  await expect(dialog.locator('.switch').first()).toBeVisible();
  await dialog.locator('[data-action=step-next]').click();
  await expect(dialog.locator('.step-tab[aria-selected="true"]')).toContainText('Questions');
  await dialog.locator('[data-action=step-prev]').click();
  await expect(dialog.locator('.step-tab[aria-selected="true"]')).toContainText('Settings');
});

test('publishing from the dialog closes it and shows the quiz card', async ({ page }) => {
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'New quiz' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await dialog.locator('input[data-bind=title]').fill('Algebra mock 1');
  await dialog.locator('[data-action=step-next]').click();
  await dialog.locator('[data-action=step-next]').click();
  await dialog.getByText('Bulk import').click();
  await dialog.locator('#import-text').fill('Q: 1+1?\n- 1\n* 2\n');
  await dialog.locator('[data-action=import]').click();
  await dialog.locator('[data-action=publish]').click();
  await expect(page.locator('dialog.editor-dialog')).toBeHidden();
  await expect(page.locator('.quiz-card', { hasText: 'Algebra mock 1' })).toBeVisible();
});

test('editing a quiz reopens the dialog with its title filled in', async ({ page }) => {
  await gotoDashboard(page);
  await page.locator('.quiz-card', { hasText: 'Cell biology mock 1' })
    .getByRole('button', { name: 'Edit' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await expect(dialog.locator('.dlg-head h2')).toHaveText('Edit quiz');
  await expect(dialog.locator('input[data-bind=title]')).toHaveValue('Cell biology mock 1');
});

test('category dialog creates a card with an icon, colour and row actions', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
  await page.getByRole('button', { name: 'New category' }).click();
  const dialog = page.locator('dialog.category-dialog[open]');
  await dialog.locator('input[name=name]').fill('Physics');
  await dialog.locator('input[name=code]').fill('PHY1');
  await dialog.locator('[data-action=cat-icon][data-icon=flask]').click();
  await dialog.locator('[data-action=cat-color][data-color="#f97316"]').click();
  await dialog.locator('button[type=submit]').click();
  await expect(page.locator('dialog.category-dialog')).toBeHidden();

  const card = page.locator('.category-card', { hasText: 'Physics' });
  await expect(card).toBeVisible();
  await expect(card.locator('.category-icon use')).toHaveAttribute('href', '#icon-flask');
  await expect(card).toHaveCSS('border-top-color', 'rgb(249, 115, 22)');
  await expect(card.getByRole('button', { name: 'Edit Physics' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Delete Physics' })).toBeVisible();
});

test('dashboard lists categories and opens a category page with its quizzes', async ({ page }) => {
  await page.goto('');
  await page.locator('.category-card', { hasText: 'BIO1' }).first().locator('a.category-head').click();
  await expect(page).toHaveURL(/category\/\?id=/);
  await expect(page.getByRole('button', { name: 'New quiz' })).toBeVisible();
});

test('dashboard has no Dashboard button in the content area', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('button', { name: 'New category' })).toBeVisible();
  await expect(page.locator('#app a', { hasText: 'Dashboard' })).toHaveCount(0);
});

test('JSON bulk import adds valid questions and reports the rest', async ({ page }) => {
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'New quiz' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await dialog.locator('[data-action=step-next]').click();
  await dialog.locator('[data-action=step-next]').click();
  await dialog.getByText('Bulk import').click();
  await dialog.locator('#import-text').fill('[{"type":"single","prompt":"1+1?","options":["1","2"],"correct":[2]},{"type":"essay"}]');
  await dialog.locator('[data-action=import]').click();
  await expect(dialog.locator('.notice')).toContainText('Added 1 question(s).');
  await expect(dialog.locator('.notice')).toContainText('Question 2: Enter the question text.');
  await expect(dialog.locator('.qlist li')).toHaveCount(1);
});

test('copy buttons in the format guide copy the plain text and JSON examples', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'New quiz' }).click();
  const dialog = page.locator('dialog.editor-dialog[open]');
  await dialog.locator('[data-action=step-next]').click();
  await dialog.locator('[data-action=step-next]').click();
  await dialog.getByText('Bulk import').click();
  await dialog.getByText('Format guide').click();
  await dialog.getByText('JSON format', { exact: true }).click();
  await dialog.locator('[data-action=copy][data-target=guide-json]').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('"type": "truefalse"');
  await dialog.getByText('Plain text format', { exact: true }).click();
  await dialog.locator('[data-action=copy][data-target=guide-text]').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('* Paris');
});
