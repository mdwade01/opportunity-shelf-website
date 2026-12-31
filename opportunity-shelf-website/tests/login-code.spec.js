import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openRoom } from './helpers.js';

// A stand-in for Clerk with Device Trust on: a right password on a new device also needs an emailed code.
async function logIn(page, status) {
  await openRoom(page);
  await page.evaluate((first) => {
    window.__calls = [];
    const attempt = {
      status: first,
      createdSessionId: 'sess_1',
      supportedSecondFactors: [{ strategy: 'email_code', emailAddressId: 'idn_1' }],
      async prepareSecondFactor(p) { window.__calls.push(['prepare', p]); },
      async attemptSecondFactor(p) {
        window.__calls.push(['attempt', p]);
        if (p.code !== '424242') throw Object.assign(new Error('clerk'), { errors: [{ code: 'form_code_incorrect' }] });
        return { status: 'complete', createdSessionId: 'sess_2' };
      },
    };
    window.__account.preview(null, { signIn: { create: async () => attempt } }, async (p) => { window.__calls.push(['active', p]); });
  }, status);
  await page.locator('#account-btn').click();
  await page.locator('#acc-email').fill('student@example.com');
  await page.locator('#acc-pass').fill('Soccer27!');
  await page.locator('#account-submit').click();
}
const calls = (page) => page.evaluate(() => window.__calls);

test('a new device asks for an emailed code, and a wrong code can be fixed', async ({ page }) => {
  await logIn(page, 'needs_client_trust');
  await expect(page.locator('#account-panel')).toHaveAttribute('data-mode', 'login-code');
  await expect(page.locator('#acc-code')).toBeFocused();
  await expect(page.locator('#acc-pass')).toBeHidden();
  expect(await calls(page)).toEqual([['prepare', { strategy: 'email_code', emailAddressId: 'idn_1' }]]);
  const axe = await new AxeBuilder({ page }).include('#account-panel').analyze();
  expect(axe.violations).toEqual([]);
  await page.locator('#acc-code').fill('111111');
  await page.locator('#account-submit').click();
  await expect(page.locator('#account-msg')).toContainText('That code isn’t right');
  await page.locator('#acc-code').fill('424242');
  await page.locator('#account-submit').click();
  await expect.poll(async () => (await calls(page)).at(-1)).toEqual(['active', { session: 'sess_2' }]);
});

test('a known device logs in without a code', async ({ page }) => {
  await logIn(page, 'complete');
  await expect.poll(() => calls(page)).toEqual([['active', { session: 'sess_1' }]]);
});
