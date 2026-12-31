import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

const USER = { id: 'u1', username: 'shelf_fan', email: 'fan@example.com' };
// A stand-in signed-in user; what the site sends to the account lands in window.__sent.
const signIn = (page, openShelf) => page.evaluate(([u, saved]) => window.__account.preview({
  id: u.id, username: u.username, primaryEmailAddress: { emailAddress: u.email }, unsafeMetadata: saved ? { openShelf: saved } : {},
  update: async (d) => { window.__sent = d.unsafeMetadata.openShelf; }, delete: async () => { window.__deleted = true; },
}), [USER, openShelf]);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('open-shelf:v1')));
const row = (page, id) => page.locator(`#pf-rows li[data-id="${id}"]`);

test('the profile shows the answers, and Apply? moves a listing to Applied', async ({ page, context }) => {
  await context.route('https://example.org/**', (r) => r.fulfill({ body: 'ok' }));
  await openRoom(page, '/', READY, { 'test-scholarship': 'saved', 'test-camp': 'saved', 'test-volunteer-closed': 'saved' });
  await signIn(page);
  await page.locator('#account-btn').click();
  await expectRoute(page, '#/profile');
  await expect(page.locator('#account-panel')).toBeHidden();
  await expect(page.locator('#pf-about')).toContainText('fan@example.com');
  await expect(page.locator('#pf-about')).toContainText('Within 15 miles of 28214');
  await expect(page.locator('.pf-tabs button').first()).toHaveText('Saved 3');
  await expect(page.locator('#pf-rows li h4').first()).toContainText('Test Summer Camp'); // soonest deadline first
  await expect(row(page, 'test-volunteer-closed').locator('.pf-apply')).toHaveCount(0); // closed: nothing to apply to
  const [tab] = await Promise.all([page.waitForEvent('popup'), row(page, 'test-camp').locator('.pf-apply').click()]);
  await tab.close();
  await expect(page.locator('.pf-tabs')).toContainText('Saved 2');
  await expect(page.locator('.pf-tabs')).toContainText('Applied 1');
  expect((await stored(page)).tracker['test-camp']).toBe('progress');
  await row(page, 'test-scholarship').getByRole('button', { name: /^Remove/ }).click();
  await expect(row(page, 'test-scholarship')).toHaveCount(0);
});

test('Applied asks if they got in, keeps the answer, and lets them change it', async ({ page }) => {
  await openRoom(page, '/', READY, { 'test-scholarship': 'progress', 'test-camp': 'progress' });
  await signIn(page);
  await page.locator('#account-btn').click();
  await page.locator('.pf-tabs button', { hasText: 'Applied' }).click();
  await expect(page.locator('#pf-hint')).toHaveText('2 waiting to hear back, 0 accepted or won, 0 denied.');
  await expect(row(page, 'test-camp')).toContainText('Did you get in?');
  await expect(row(page, 'test-scholarship')).toContainText('Did you win?');
  await row(page, 'test-camp').getByRole('button', { name: 'I got in' }).click();
  await expect(row(page, 'test-camp').getByRole('button', { name: /Change answer/ })).toBeFocused();
  await row(page, 'test-scholarship').getByRole('button', { name: 'Denied' }).click();
  await expect(row(page, 'test-camp').locator('.pf-result')).toHaveText('Got in');
  await expect(page.locator('#pf-hint')).toHaveText('0 waiting to hear back, 1 accepted or won, 1 denied.');
  await expect.poll(() => page.evaluate(() => window.__sent?.results)).toEqual({ 'test-camp': 'yes', 'test-scholarship': 'no' });
  await row(page, 'test-camp').getByRole('button', { name: /Change answer/ }).click();
  await row(page, 'test-camp').getByRole('button', { name: /back to Saved/ }).click();
  expect((await stored(page)).results).toEqual({ 'test-scholarship': 'no' });
  await page.reload();
  await page.waitForFunction(() => window.__app?.ready);
  await page.locator('.pf-tabs button', { hasText: 'Applied' }).click();
  await expect(row(page, 'test-scholarship').locator('.pf-result')).toHaveText('Denied');
});

test('a listing that left the shelf keeps its name, and answers from the account come back', async ({ page }) => {
  await openRoom(page, '/', READY, { 'camp-gone': 'progress' });
  await signIn(page, { prefs: READY, tracker: { 'camp-gone': 'progress' }, results: { 'camp-gone': 'yes' }, details: { 'camp-gone': { title: 'Robot Camp', org: 'Test U', category: 'camp', deadline: '2026-02-01' } } });
  await page.evaluate(() => window.__app.go('#/profile'));
  await page.locator('.pf-tabs button', { hasText: 'Applied' }).click();
  await expect(row(page, 'camp-gone')).toContainText('Robot Camp');
  await expect(row(page, 'camp-gone')).toContainText('Closed');
  await expect(row(page, 'camp-gone')).toContainText('Got in');
});

test('log out, and the signed-out profile offers log in', async ({ page }) => {
  await openRoom(page, '/', READY, { 'test-camp': 'saved' });
  await signIn(page);
  await page.locator('#account-btn').click();
  await page.locator('#account-logout').click();
  await expect(page.locator('#account-msg')).toHaveText('You’re logged out.');
  await expectRoute(page, '#/');
  await page.evaluate(() => window.__app.go('#/profile'));
  await expect(page.locator('#pf-about')).toContainText('Not logged in');
  await expect(page.locator('#pf-rows')).toContainText('Nothing saved yet');
  await page.getByRole('button', { name: 'Log in or sign up' }).click();
  await expect(page.locator('#account-panel')).toBeVisible();
  await expect(page.locator('#account-title')).toHaveText('Welcome back');
});

test('the profile fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openRoom(page, '/', READY, { 'test-scholarship': 'progress', 'test-camp': 'saved' });
  await page.evaluate(() => window.__app.go('#/profile'));
  await page.locator('.pf-tabs button', { hasText: 'Applied' }).click();
  expect(await page.locator('#page-profile').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
