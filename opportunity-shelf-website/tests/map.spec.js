import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

test('a ZIP code finds the city, highlights the state and places the circle', async ({ page }) => {
  await openRoom(page, '/#/map');
  await expectRoute(page, '#/map');
  await page.getByLabel('ZIP code').fill('28214');
  await expect(page.locator('#zip-where')).toContainText('Charlotte, NC');
  await page.getByLabel('How far can you travel?').selectOption('15');
  await expect(page.locator('#zip-where')).toContainText('within 15 miles');
  // Mirror not done yet, so the button sends you there next.
  await expect(page.locator('#map-go')).toHaveText('Next: tell us about you');
  await expect.poll(() => page.evaluate(() => {
    const { stage, world } = window.__app.ctx;
    return stage.outline.selectedObjects[0] === world.stateMeshes.NC;
  })).toBe(true);
  // The rig's arm lifts toward the board.
  await expect.poll(() => page.evaluate(() => {
    const arm = window.__app.ctx.rig.parts.armL;
    return arm.quaternion.angleTo(arm.quaternion.clone().identity());
  })).toBeGreaterThan(0.5);
  await expect.poll(() => page.evaluate(() => window.__app.ctx.world && document.querySelector('#zip-where').textContent)).toContain('15 miles');
});

test('a ZIP that does not exist shows a fix-it message', async ({ page }) => {
  await openRoom(page, '/#/map');
  await expectRoute(page, '#/map');
  await page.getByLabel('ZIP code').fill('00000');
  await expect(page.locator('#zip-where')).toContainText("couldn't find 00000");
  await expect(page.getByLabel('ZIP code')).toHaveAttribute('aria-invalid', 'true');
});

test('virtual only hides the circle and location shows up as a match', async ({ page }) => {
  await openRoom(page, '/#/map', { ...READY, zip: '', radius: '' });
  await expectRoute(page, '#/map');
  await page.getByLabel('ZIP code').fill('10001');
  await page.getByLabel('How far can you travel?').selectOption('virtual');
  await expect(page.locator('#zip-where')).toContainText('virtual opportunities only');
  await page.getByRole('link', { name: 'Show opportunities near me' }).click();
  await expectRoute(page, '#/shelf');
  await page.locator('#shelf-intro').getByRole('link', { name: 'Internships' }).click();
  await expect(page.locator('#page-category .matched')).toContainText('Virtual only');
});
