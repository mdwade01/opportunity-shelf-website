import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

// Full motion: the camera flies, the rig walks, and the page morphs out of the book.
test.use({ reducedMotion: 'no-preference' });

test('camera flies to the bookcase and the book morphs into the page', async ({ page }) => {
  test.setTimeout(180_000);
  await openRoom(page, '/', READY);
  const camStart = await page.evaluate(() => window.__app.ctx.stage.camera.position.toArray());
  await page.getByRole('navigation', { name: 'Things in the room' }).getByRole('link', { name: /The bookcase/ }).focus();
  await page.keyboard.press('Enter');
  await expectRoute(page, '#/shelf');
  const camEnd = await page.evaluate(() => window.__app.ctx.stage.camera.position.toArray());
  expect(Math.hypot(...camEnd.map((v, i) => v - camStart[i]))).toBeGreaterThan(5);

  // Record the morph: the category panel animates its clip from the book's outline to full size.
  await page.evaluate(() => {
    window.__morphs = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      if (this.id === 'page-category') window.__morphs.push(JSON.stringify(frames));
      return animate.call(this, frames, opts);
    };
  });
  await page.locator('#shelf-intro').getByRole('link', { name: 'Camps' }).click();
  await expectRoute(page, '#/shelf/camp');
  await expect(page.locator('#page-category')).toBeVisible();
  const morphs = await page.evaluate(() => window.__morphs);
  expect(morphs.some((f) => f.includes('clipPath') && f.includes('inset('))).toBe(true);
});
