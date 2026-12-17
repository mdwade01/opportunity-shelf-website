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

test('the distance list runs up to 150 miles, and 150 miles is saved and reloaded', async ({ page }) => {
  await openRoom(page, '/#/map', { ...READY, zip: '', radius: '' });
  await expectRoute(page, '#/map');
  const values = await page.getByLabel('How far can you travel?').locator('option').evaluateAll((os) => os.map((o) => o.value));
  expect(values).toEqual(['', '5', '10', '15', '20', '25', '50', '75', '100', '150', 'virtual']);
  await page.getByLabel('ZIP code').fill('28214');
  await page.getByLabel('How far can you travel?').selectOption('150');
  await expect(page.locator('#zip-where')).toContainText('within 150 miles');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('open-shelf:v1')).prefs.radius)).toBe('150');
  await page.reload();
  await page.waitForFunction(() => window.__app?.ready, null, { timeout: 60_000 });
  await expect(page.getByLabel('How far can you travel?')).toHaveValue('150');
});

test('matching uses the wider distances for local listings', async ({ page }) => {
  await openRoom(page, '/#/map');
  const result = await page.evaluate(async () => {
    const { matchOne } = await import('/src/opportunities.js');
    const listing = { format: 'in-person', reach: 'local', places: [{ label: 'Far Town', x: 120, y: 0 }], grades: [11], goals: [], tags: [], title: 't', summary: 's' };
    const home = { x: 0, y: 0 };
    const fits = (radius, extra = {}) => matchOne({ ...listing, ...extra }, { radius }, home, 1).fits;
    // 120 miles away: in reach at 150, out of reach at 100. A listing's own localMiles still caps it.
    return [fits('150', { localMiles: 200 }), fits('100', { localMiles: 200 }), fits('150', { localMiles: 30 })];
  });
  expect(result).toEqual([true, false, false]);
});
