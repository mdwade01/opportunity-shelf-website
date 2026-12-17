import { test, expect } from '@playwright/test';
import { openRoom, READY } from './helpers.js';

// Phones: nothing runs off the side of the screen, and the big titles fit.
test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

const fitsOnScreen = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const r = el.getBoundingClientRect();
  return r.left >= -1 && r.right <= innerWidth + 1;
}, selector);
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('room on a phone: title fits under Log in, menu clears the footer links', async ({ page }) => {
  await openRoom(page, '/');
  expect(await noSideScroll(page)).toBe(true);
  expect(await fitsOnScreen(page, '#site-title')).toBe(true);
  const [title, login, mirror, privacy] = await Promise.all(['#site-title', '#account-btn', '#hotspots a:last-child', '.home-legal a'].map((s) => page.locator(s).first().boundingBox()));
  expect(title.y).toBeGreaterThanOrEqual(login.y + login.height - 1);
  expect(mirror.y + mirror.height).toBeLessThanOrEqual(privacy.y + 1);
});

test('mirror on a phone: WHO ARE YOU? fits and See my matches is not covered', async ({ page }) => {
  await openRoom(page, '/#/mirror', READY);
  await expect(page.locator('#mirror-ui')).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  await expect.poll(() => fitsOnScreen(page, '#mirror-heading span')).toBe(true);
  await page.locator('.mirror-ui').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const covered = await page.evaluate(() => {
    const done = document.getElementById('mirror-done').getBoundingClientRect();
    const hit = document.elementFromPoint(done.left + done.width / 2, done.top + done.height / 2);
    return !document.getElementById('mirror-done').contains(hit);
  });
  expect(covered).toBe(false);
});

test('bookcase category on a phone: every category book is on screen', async ({ page }) => {
  await openRoom(page, '/#/shelf/volunteer', READY);
  await expect(page.locator('.mini-shelf .spine:not(.filler)').first()).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  for (const spine of await page.locator('.mini-shelf .spine:not(.filler)').all()) {
    const box = await spine.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
});

test('room on a phone: no set-up box, the menu keeps its descriptions', async ({ page }) => {
  await openRoom(page, '/');
  await page.getByRole('link', { name: /The bookcase/ }).click(); // locked until setup: on desktop this opens the set-up box
  await expect(page.locator('#nudge')).toBeHidden();
  await expect(page.locator('#hotspots a').first()).toContainText('Browse opportunities');
});
