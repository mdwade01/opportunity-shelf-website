import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openRoom } from './helpers.js';

// A stand-in for Clerk that applies this site's password rules and, like Clerk, refuses taken names.
async function openSignup(page) {
  await openRoom(page);
  await page.evaluate(() => {
    window.__sent = [];
    const fail = (...errors) => { throw Object.assign(new Error('clerk'), { errors }); };
    const signUp = {
      async create(d) {
        window.__sent.push(d.password);
        const p = d.password;
        if (!(p.length >= 8 && p.length <= 64 && /\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~]/.test(p))) fail({ code: 'refused', longMessage: 'CLERK REFUSED' });
        if (d.username === 'taken_name') fail({ code: 'form_identifier_exists', message: 'That is taken.', meta: { paramName: 'username' } });
        return { prepareEmailAddressVerification: async () => {} };
      },
    };
    window.__account.preview(null, { signUp });
  });
  await page.locator('#account-btn').click();
  await page.locator('#account-switch').click();
}
async function fillRest(page, name = 'shelf_fan') {
  await page.locator('#acc-email').fill('student@example.com');
  await page.locator('#acc-username').fill(name);
  await page.locator('#acc-month').selectOption('1');
  await page.locator('#acc-year').selectOption(String(new Date().getFullYear() - 17));
  await page.locator('#acc-agree').check();
}
const msg = (page) => page.locator('#account-msg');
const done = (page) => page.locator('#acc-rules li.is-ok');

test('the checklist ticks off each password rule while typing, and only shows for new passwords', async ({ page }) => {
  await openRoom(page);
  await page.locator('#account-btn').click();
  await expect(page.locator('#acc-rules')).toBeHidden(); // logging in: no rules
  await page.locator('#account-switch').click();
  await expect(page.locator('#acc-rules li')).toHaveCount(5);
  for (const [value, n] of [['', 0], ['soccer', 1], ['Soccer', 2], ['Soccer27', 4], ['Soccer27!', 5]]) {
    await page.locator('#acc-pass').fill(value);
    await expect(done(page)).toHaveCount(n);
  }
});

test('sign-up says everything wrong with the password at once, and one fix gets through', async ({ page }) => {
  await openSignup(page);
  await fillRest(page);
  await page.locator('#acc-pass').fill('soccer');
  await page.locator('#account-submit').click();
  await expect(msg(page)).toBeEmpty(); // nothing piles up under the button
  await expect(page.locator('#acc-rules')).toHaveClass(/is-checked/);
  for (const rule of ['length', 'upper', 'number', 'special']) await expect(page.locator(`#acc-rules [data-rule="${rule}"]`)).toContainText('still needed');
  await expect(page.locator('#acc-pass')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#acc-pass')).toBeFocused();
  expect(await page.evaluate(() => window.__sent)).toEqual([]); // a password that can't work is never sent
  await page.locator('#acc-pass').fill('Soccer27!');
  await expect(msg(page)).toBeEmpty();
  await page.locator('#account-submit').click();
  await expect(page.locator('#account-title')).toHaveText('Check your email');
});

test('unfinished boxes get a red outline without notes, and a taken username is named', async ({ page }) => {
  await openSignup(page);
  await page.locator('#acc-email').fill('student');
  await page.locator('#acc-username').fill('12345');
  await page.locator('#acc-pass').fill('Soccer27!');
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-email-note')).toContainText('full email address');
  await expect(page.locator('#acc-username-note')).toContainText('at least one letter');
  await expect(page.locator('#acc-month-note')).toContainText('birth month and year');
  await expect(page.locator('#acc-agree-note')).toContainText('agree to the Terms');
  await expect(page.locator('#acc-pass-note')).toBeHidden();
  for (const id of ['email', 'month', 'year', 'agree']) await expect(page.locator(`#acc-${id}`)).toHaveAttribute('aria-invalid', 'true');
  for (const id of ['email', 'month', 'agree']) await expect(page.locator(`#acc-${id}-note`)).toHaveClass(/is-quiet/); // screen readers only
  await expect(page.locator('#acc-username-note')).not.toHaveClass(/is-quiet/); // nothing else on the form says why
  await expect(msg(page)).toBeEmpty();
  expect((await new AxeBuilder({ page }).include('#account-panel').analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.locator('#acc-agree').check(); // each note goes away once its box is fixed
  await expect(page.locator('#acc-agree-note')).toBeHidden();
  await expect(page.locator('#acc-username-note')).toBeVisible();
  await fillRest(page, 'taken_name');
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-username-note')).toHaveText('That username is taken. Try another one.');
  await expect(page.locator('#acc-username-note')).not.toHaveClass(/is-quiet/);
  await expect(msg(page)).toBeEmpty();
  await page.locator('#acc-pass').fill('Soccer 27');
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-rules [data-rule="special"]')).toContainText('still needed');
});

// Google sign-up: the age question comes before Google, and isn't repeated afterwards.
async function throughGoogle(page, age) {
  await openRoom(page);
  await page.evaluate(() => {
    window.__made = [];
    window.__account.preview(null, {
      signIn: { firstFactorVerification: { status: 'transferable' }, authenticateWithRedirect: async () => {} },
      signUp: { create: async (d) => { window.__made.push(d); return { status: 'missing' }; } },
    });
  });
  await page.locator('#account-btn').click();
  if (age) {
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.locator('#acc-month').selectOption('1');
    await page.locator('#acc-year').selectOption(String(new Date().getFullYear() - age));
    await page.locator('#account-submit').click();
  }
  await expect(async () => { // Escape is ignored while the panel is still opening
    await page.keyboard.press('Escape');
    await expect(page.locator('#account-panel')).toBeHidden({ timeout: 1000 });
  }).toPass();
  await page.evaluate(() => { history.replaceState(null, '', '/?google=1'); return window.__account.finishGoogle(); });
}

test('a new Google account is asked for the birthday only once', async ({ page }) => {
  await throughGoogle(page, 17);
  await expect(page.locator('#account-title')).toHaveText('Almost done');
  await expect(page.locator('#acc-month')).toBeHidden();
  await page.locator('#acc-username').fill('shelf_fan');
  await page.locator('#acc-agree').check();
  await page.locator('#account-submit').click();
  await expect.poll(() => page.evaluate(() => window.__made.map((d) => d.username))).toEqual(['shelf_fan']);
});

test('coming back from Google without an age answer still asks, and under 13 is refused', async ({ page }) => {
  await throughGoogle(page, 0);
  await expect(page.locator('#acc-month')).toBeVisible();
  await page.locator('#acc-username').fill('shelf_fan');
  await page.locator('#acc-agree').check();
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-month-note')).toContainText('birth month and year');
  await page.locator('#acc-month').selectOption('1');
  await page.locator('#acc-year').selectOption(String(new Date().getFullYear() - 10));
  await page.locator('#account-submit').click();
  await expect(msg(page)).toContainText('13 and older');
  expect(await page.evaluate(() => window.__made)).toEqual([]);
});

test('Google from Sign up asks for birth date first, shows a missing-date note, and never loops if sessionStorage throws', async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => {
    window.__googleCalls = 0;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === sessionStorage) throw new DOMException('Blocked', 'SecurityError');
      return origSet.call(this, k, v);
    };
    window.__account.preview(null, {
      signIn: {
        authenticateWithRedirect: async () => { window.__googleCalls += 1; },
      },
    });
  });
  await page.locator('#account-btn').click();
  await page.locator('#account-switch').click();
  await expect(page.locator('#account-title')).toHaveText('Make an account');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.locator('#account-title')).toHaveText('Continue with Google');
  await expect(page.locator('#acc-month')).toBeVisible();
  await page.locator('#account-submit').click();
  await expect(page.locator('#acc-month-note')).toBeVisible();
  await expect(page.locator('#acc-month-note')).not.toHaveClass(/is-quiet/);
  await expect(page.locator('#acc-month-note')).toContainText('birth month and year');
  await page.locator('#acc-month').selectOption('1');
  await page.locator('#acc-year').selectOption(String(new Date().getFullYear() - 17));
  await page.locator('#account-submit').click();
  await expect.poll(() => page.evaluate(() => window.__googleCalls)).toBe(1);
  await expect(page.locator('#account-title')).toHaveText('Continue with Google');
  await expect(page.locator('#account-title')).not.toHaveText('Welcome back');
});
