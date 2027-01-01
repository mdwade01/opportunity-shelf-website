import { test, expect } from '@playwright/test';
import { openRoom, READY } from './helpers.js';

// Layout checks at the in-between screen sizes src/responsive.css looks after.
const box = (page, sel) => page.locator(sel).first().boundingBox();
const overlaps = (a, b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

test('small phone turned sideways: the title, ABOUT, Log in and the green boxes do not pile up', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openRoom(page, '/', READY);
  const [login, about, menu, legal] = await Promise.all(['#account-btn', '.about-link', '#hotspots', '.home-legal a'].map((s) => box(page, s)));
  expect(overlaps(about, menu)).toBe(false);
  expect(overlaps(login, menu)).toBe(false);
  expect(menu.y + menu.height).toBeLessThanOrEqual(legal.y + legal.height / 2);
  await expect(page.locator('#home-bubble')).toBeHidden();
});

test('small phone turned sideways: the two map boxes sit side by side', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openRoom(page, '/#/map', READY);
  await expect(page.locator('#zip-form')).toBeVisible();
  expect(overlaps(await box(page, '#zip-form'), await box(page, '.radius-panel'))).toBe(false);
});

for (const [width, height] of [[320, 568], [768, 1024], [820, 1180], [844, 390]]) {
  test(`category page at ${width}x${height}: the books stay on their shelf`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openRoom(page, '/#/shelf/volunteer', READY);
    await expect(page.locator('.mini-shelf .spine:not(.filler)').first()).toBeVisible();
    const shelf = await box(page, '.mini-shelf');
    expect(shelf.x + shelf.width).toBeLessThanOrEqual(width);
    for (const spine of await page.locator('.mini-shelf .spine:visible').all()) {
      const b = await spine.boundingBox();
      expect(b.x + b.width).toBeLessThanOrEqual(shelf.x + shelf.width);
    }
  });
}

test('About in a short window: the page arrows can be clicked', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await openRoom(page, '/#/about');
  await expect(page.locator('#about-book')).toHaveAttribute('data-spread', '1');
  await page.locator('#book-next').click({ timeout: 5000 });
  await expect(page.locator('#about-book')).toHaveAttribute('data-spread', '2');
});

for (const [width, height] of [[1280, 720], [820, 1180], [844, 390], [2560, 1440]]) {
  test(`mirror at ${width}x${height}: WHO ARE YOU? starts after the home button`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openRoom(page, '/#/mirror', READY);
    await expect(page.locator('#mirror-ui')).toBeVisible();
    const right = (b) => b.x + b.width;
    await expect.poll(async () => (await box(page, '#mirror-heading span')).x - right(await box(page, '#home-btn'))).toBeGreaterThan(0);
    expect(right(await box(page, '#mirror-heading span'))).toBeLessThanOrEqual(width);
  });
}

for (const [width, height] of [[1280, 560], [800, 600]]) {
  test(`mirror in a ${width}x${height} window: the room shows between the questions and nothing is cut off`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openRoom(page, '/#/mirror', READY);
    await expect(page.locator('#mirror-ui')).toBeVisible();
    const [free, right, done, saved] = [await box(page, '#field-availability'), await box(page, '.orbit-right'), await box(page, '.mirror-done'), await box(page, '.mirror-saved')];
    expect(right.x - (free.x + free.width)).toBeGreaterThan(width * 0.25);
    for (const b of [free, right, done, saved]) expect(b.y + b.height).toBeLessThanOrEqual(height);
    for (const b of [free, right, done]) expect(overlaps(saved, b)).toBe(false);
  });
}

test('very big monitor: the map boxes grow and stay beside the map', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await openRoom(page, '/#/map', READY);
  await expect(page.locator('#zip-form')).toBeVisible();
  const [zip, far] = [await box(page, '#zip-form'), await box(page, '.radius-panel')];
  expect(zip.width).toBeGreaterThan(380);
  expect(overlaps(zip, far)).toBe(false);
  expect(far.x + far.width).toBeLessThanOrEqual(2560);
});
