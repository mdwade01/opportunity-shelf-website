import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

// The privacy and age rules in public/legal.html, checked in the browser.

test('a signed-out visitor never loads the account provider until they open Log in / Sign up', async ({ page }) => {
  const clerk = [];
  page.on('request', (r) => { if (/clerk/i.test(r.url())) clerk.push(r.url()); });
  await openRoom(page, '/', READY);
  await page.evaluate(() => window.__app.go('#/map'));
  await page.evaluate(() => window.__app.go('#/'));
  await page.waitForTimeout(1500);
  expect(clerk).toEqual([]);
});

test('Continue with Google asks the birth month and year first, and an under-13 answer goes nowhere', async ({ page }) => {
  await openRoom(page);
  const sent = [];
  page.on('request', (r) => { if (/accounts\.google|oauth/i.test(r.url())) sent.push(r.url()); });
  await page.locator('#account-btn').click();
  await expect(page.locator('#account-title')).toHaveText('Welcome back');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.locator('#account-title')).toHaveText('Continue with Google');
  await expect(page.locator('#acc-month')).toBeVisible();
  await expect(page.locator('#acc-email')).toBeHidden();
  const y = new Date().getFullYear();
  await page.locator('#acc-month').selectOption('6');
  await page.locator('#acc-year').selectOption(String(y - 10));
  await page.locator('#account-submit').click();
  await expect(page.locator('#account-msg')).toContainText('13 and older');
  expect(sent).toEqual([]);
  // The device remembers for 30 days, without keeping the month or year.
  const stored = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  const until = Number(stored.local['open-shelf:age-block']);
  const days = (until - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29);
  expect(days).toBeLessThan(31);
  expect(JSON.stringify(stored)).not.toContain(String(y - 10));
  expect(stored.session['open-shelf:age-ok']).toBeUndefined();
  // Google stays closed on this device too.
  await page.locator('#account-switch').click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.locator('#account-msg')).toContainText('13 and older');
});

test('the age block lifts after 30 days, and an old-style block starts a fresh 30 days', async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => localStorage.setItem('open-shelf:age-block', String(Date.now() - 1000)));
  await page.locator('#account-btn').click();
  await page.locator('#account-switch').click();
  await page.locator('#acc-username').fill('shelf_fan');
  await page.locator('#account-submit').click(); // email is checked first, so the age block isn't reached yet
  await page.locator('#acc-email').fill('student@example.com');
  await page.locator('#acc-pass').fill('pass1234word');
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-month-note')).toContainText('birth month and year'); // block expired: the form asks normally
  expect(await page.evaluate(() => localStorage.getItem('open-shelf:age-block'))).toBeNull();
  await page.evaluate(() => localStorage.setItem('open-shelf:age-block', '1'));
  await page.locator('#account-submit').click();
  await expect(page.locator('#account-msg')).toContainText('13 and older');
  const until = Number(await page.evaluate(() => localStorage.getItem('open-shelf:age-block')));
  expect(until).toBeGreaterThan(Date.now() + 29 * 86_400_000);
});

test('the bookcase stays locked with only part of the setup done', async ({ page }) => {
  for (const partial of [{ ...READY, grade: '' }, { ...READY, zip: '' }, { ...READY, radius: '' }]) {
    await openRoom(page, '/#/shelf', partial);
    await expectRoute(page, '#/');
    await expect(page.locator('#nudge-title')).toHaveText('Set these up first');
  }
});

test('a ZIP that is rejected or erased no longer counts as set up', async ({ page }) => {
  await openRoom(page, '/#/map', READY);
  const zip = page.getByLabel('ZIP code');
  await expect(zip).toHaveValue('28214');
  const savedZip = () => page.evaluate(() => JSON.parse(localStorage.getItem('open-shelf:v1')).prefs.zip);
  await zip.fill('00000');
  await expect(page.locator('#zip-where')).toContainText('couldn');
  expect(await savedZip()).toBe('');
  await zip.fill('28214');
  await expect.poll(savedZip).toBe('28214');
  await zip.fill('282');
  await expect.poll(savedZip).toBe('');
});

test('signing in merges: each opportunity keeps its further-along status, and answers on only one side are kept', async ({ page }) => {
  await openRoom(page, '/', { ...READY, college: 'Davidson' }, { a: 'applied', b: 'saved', c: 'saved' });
  const result = await page.evaluate(async () => {
    const { store } = await import('/src/store.js');
    const changed = store.merge({ prefs: { zip: '10001', grade: '12th grade', college: '' }, tracker: { a: 'saved', b: 'progress', d: 'applied' } });
    return { changed, state: store.get() };
  });
  expect(result.changed).toBe(true);
  expect(result.state.tracker).toEqual({ a: 'progress', b: 'progress', c: 'saved', d: 'progress' }); // 'applied' is the old third step
  expect(result.state.prefs.zip).toBe('10001'); // the account's answer wins
  expect(result.state.prefs.college).toBe('Davidson'); // only this device had one
});

test('Clear my saved info removes every Opportunity Shelf setting but keeps the under-13 note', async ({ page }) => {
  await page.goto('/legal.html');
  await page.evaluate(() => {
    localStorage.setItem('open-shelf:v1', '{}');
    localStorage.setItem('open-shelf:sound', 'off');
    localStorage.setItem('open-shelf:age-block', String(Date.now() + 1e9));
    localStorage.setItem('other-site', 'keep');
    sessionStorage.setItem('open-shelf:age-ok', '1');
  });
  await page.locator('#clear-device').click();
  await expect(page.locator('#clear-msg')).toContainText('still saved with it');
  const left = await page.evaluate(() => ({ local: Object.keys(localStorage).sort(), session: Object.keys(sessionStorage) }));
  expect(left.local).toEqual(['open-shelf:age-block', 'other-site']);
  expect(left.session).toEqual([]);
});
