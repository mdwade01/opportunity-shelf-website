import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openRoom, expectRoute, READY } from './helpers.js';

const ON = { saveWarning: true };
const warning = (page) => page.locator('#save-warning');

for (const [name, path] of [['mirror', '/#/mirror'], ['map', '/#/map'], ['bookcase', '/#/shelf']]) {
  test(`signed out: opening the ${name} shows the device-only warning`, async ({ page }) => {
    await openRoom(page, path, READY, {}, ON);
    await expect(warning(page)).toBeVisible();
    await expect(warning(page)).toContainText('only be saved on this device');
    await expect(warning(page)).toContainText('won’t be able to access your saved opportunities');
  });
}

test('the home room shows no warning; it is accessible and shows once per visit', async ({ page }) => {
  await openRoom(page, '/', READY, {}, ON);
  await page.waitForTimeout(1200);
  await expect(warning(page)).toBeHidden();
  await page.evaluate(() => window.__app.go('#/mirror'));
  await expect(warning(page)).toBeVisible();
  await expect(warning(page).getByRole('button', { name: 'Sign in' })).toBeFocused();

  const axe = await new AxeBuilder({ page }).include('#save-warning').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.getByRole('button', { name: 'I’ll stay signed out' }).click();
  await expect(warning(page)).toBeHidden();
  await page.getByLabel('Grade level').selectOption('10th grade');
  await page.evaluate(() => window.__app.go('#/map'));
  await page.waitForTimeout(1200);
  await expect(warning(page)).toBeHidden();
});

test('Esc closes it', async ({ page }) => {
  await openRoom(page, '/#/mirror', READY, {}, ON);
  await expect(warning(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(warning(page)).toBeHidden();
});

test('Sign in opens the log-in panel on the home page', async ({ page }) => {
  await openRoom(page, '/#/shelf/scholarship', READY, {}, ON);
  await warning(page).getByRole('button', { name: 'Sign in' }).click();
  await expectRoute(page, '#/');
  await expect(page.locator('#account-panel')).toBeVisible();
  await expect(page.locator('#account-panel')).toHaveAttribute('data-mode', 'login');
  await expect(warning(page)).toBeHidden();
});

test('a new visit shows it again', async ({ page }) => {
  await openRoom(page, '/#/mirror', READY, {}, ON);
  await warning(page).getByRole('button', { name: 'I’ll stay signed out' }).click();
  await expect(warning(page)).toBeHidden();
  await page.evaluate(() => sessionStorage.clear()); // a new visit
  await page.reload();
  await page.waitForFunction(() => window.__app?.ready, null, { timeout: 60_000 });
  await expect(warning(page)).toBeVisible();
});

test('signed in: signing in closes it, and it does not come back', async ({ page }) => {
  await openRoom(page, '/#/mirror', READY, {}, ON);
  await expect(warning(page)).toBeVisible();
  await page.evaluate(() => window.__account.preview({ id: 'u1', username: 'tester', unsafeMetadata: {}, primaryEmailAddress: { emailAddress: 't@example.com' } }));
  await expect(warning(page)).toBeHidden();
  await page.evaluate(() => sessionStorage.clear());
  await page.evaluate(() => window.__app.go('#/map'));
  await page.waitForTimeout(1200);
  await expect(warning(page)).toBeHidden();
});
