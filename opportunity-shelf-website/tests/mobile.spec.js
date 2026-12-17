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

const box = (page, sel) => page.locator(sel).first().boundingBox();
const overlaps = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
// Just the letters' box (the heading's own box is as wide as the screen).
const wordBox = (page, i) => page.evaluate((n) => {
  const r = document.createRange(); r.selectNodeContents(document.querySelectorAll('#site-title span')[n]);
  const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height };
}, i);

test('room on a phone: two-line title, Log in beside SHELF, nothing overlaps', async ({ page }) => {
  await openRoom(page, '/');
  expect(await noSideScroll(page)).toBe(true);
  expect(await fitsOnScreen(page, '#site-title')).toBe(true);
  const [top, shelf] = [await wordBox(page, 0), await wordBox(page, 1)];
  expect(shelf.y).toBeGreaterThan(top.y + top.height / 2); // SHELF is on its own line
  const login = await box(page, '#account-btn');
  expect(overlaps(login, shelf)).toBe(false);
  // The text box runs well above and below the capital letters; check against the letters themselves.
  expect(overlaps(login, { ...top, y: top.y + top.height * 0.2, height: top.height * 0.6 })).toBe(false);
  const [bubble, menu, note, privacy, about] = await Promise.all(['#home-bubble', '#hotspots', '#laptop-note', '.home-legal a', '.about-link'].map((s) => box(page, s)));
  expect(bubble.y).toBeGreaterThanOrEqual(about.y + about.height);
  expect(bubble.y + bubble.height).toBeLessThanOrEqual(menu.y);
  expect(menu.y + menu.height).toBeLessThanOrEqual(note.y + 1);
  expect(note.y + note.height).toBeLessThanOrEqual(privacy.y + 1);
  await expect(page.locator('#laptop-note')).toContainText('laptop or computer');
});

test('room on a phone: the Log in panel opens below the title, never over it', async ({ page }) => {
  await openRoom(page, '/');
  await page.locator('#account-btn').click();
  await expect(page.locator('#account-panel')).toBeVisible();
  await page.waitForTimeout(800); // the panel grows out of the button
  const [panel, about] = [await box(page, '#account-panel'), await box(page, '.about-link')];
  expect(panel.y).toBeGreaterThanOrEqual(about.y + about.height);
  expect(overlaps(panel, await wordBox(page, 1))).toBe(false);
  expect(panel.y + panel.height).toBeLessThanOrEqual(667);
  await expect(page.locator('#hotspots')).toBeHidden();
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

test('room on a phone: no set-up box; the mirror comes first and the bookcase waits for setup', async ({ page }) => {
  await openRoom(page, '/');
  await expect(page.locator('#nudge')).toBeHidden();
  const links = page.locator('#hotspots a:visible');
  await expect(links).toHaveCount(2);
  await expect(links.first()).toContainText('Tell us about you');
  await expect(links.nth(1)).toContainText('Set your ZIP code');
  await expect(page.locator('#home-bubble .sr-only')).toHaveText('Click on one of the boxes below to start!');
});

test('room on a phone: after the map and mirror, the bubble leads to the bookcase', async ({ page }) => {
  await openRoom(page, '/', READY);
  const first = page.locator('#hotspots a:visible').first();
  await expect(first).toContainText('Browse opportunities');
  await expect(page.locator('#home-bubble .sr-only')).toContainText('bookcase');
});

test('map on a phone: the ZIP code box is the smaller size', async ({ page }) => {
  await openRoom(page, '/#/map', READY);
  await expect(page.locator('#zip-form')).toBeVisible();
  expect((await box(page, '#zip-form')).width).toBeLessThanOrEqual(226);
});
