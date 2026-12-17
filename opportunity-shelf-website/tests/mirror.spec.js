import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

test('availability: one click sets hours, two clicks crosses the day out, three clears', async ({ page }) => {
  await openRoom(page, '/#/mirror');
  await expectRoute(page, '#/mirror');
  const day = () => page.locator('.day-btn[data-day="wed"]');
  await expect(day()).toHaveAttribute('aria-label', 'Wednesday: not set');
  await day().click();
  await expect(day()).toHaveAttribute('aria-label', 'Wednesday: free, set hours');
  await expect(page.getByLabel('Wednesday from')).toBeVisible();
  await day().click();
  await expect(day()).toHaveAttribute('aria-label', 'Wednesday: not available');
  await day().click();
  await expect(day()).toHaveAttribute('aria-label', 'Wednesday: not set');
});

test('dream college goal asks which college; interests become chips', async ({ page }) => {
  await openRoom(page, '/#/mirror', { ...READY, grade: '', goal: '', interests: [] });
  await expect(page.locator('#mirror-done')).toHaveText('Pick your grade to finish');
  await expectRoute(page, '#/mirror');
  await page.getByLabel('Grade level').selectOption('11th grade');
  await expect(page.locator('#mirror-done')).toHaveText('See my matches');
  await page.getByLabel('Main goal right now').selectOption('dream-college');
  await expect(page.getByLabel('Which college?')).toBeVisible();
  const interests = page.getByLabel('Interests');
  await interests.fill('Football');
  await interests.press('Enter');
  await interests.fill('Robotics');
  await interests.press('Enter');
  await expect(page.locator('#interest-chips .chip')).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove Robotics' }).click();
  await expect(page.locator('#interest-chips .chip')).toHaveCount(1);

  await page.locator('#mirror-done').click();
  await expectRoute(page, '#/shelf');
  await page.locator('#shelf-intro').getByRole('link', { name: 'Camps' }).click();
  const matched = page.locator('#page-category .matched');
  await expect(matched).toContainText('11th grade');
  await expect(matched).toContainText('Football');
  await expect(matched).toContainText('Goal: dream college');
});

test('the mirror sends you to the map first when no location is set', async ({ page }) => {
  await openRoom(page, '/#/mirror');
  await expectRoute(page, '#/mirror');
  await expect(page.locator('#mirror-done')).toHaveText('Next: set your location');
  await expect(page.locator('#mirror-done')).toHaveAttribute('href', '#/map');
});

test('college students can pick College and only see listings open past high school', async ({ page }) => {
  await openRoom(page, '/#/mirror', { ...READY, grade: '' });
  await page.getByLabel('Grade level').selectOption('College');
  await expect(page.locator('#mirror-done')).toHaveText('See my matches');
  await page.goto('/#/shelf/volunteer');
  const cat = page.locator('#page-category');
  // The online listing takes students out of high school; the high-school-only ones are set aside with a reason.
  await expect(cat.locator('.lib-card')).toHaveCount(1);
  await expect(cat.locator('.lib-card[data-id="test-volunteer-online"]')).toBeVisible();
  await expect(cat.locator('.matched')).toContainText('College');
  await cat.getByRole('button', { name: /Show \d+ more that don't fit my answers/ }).click();
  await expect(cat.locator('.lib-card[data-id="test-volunteer-near"] .card-unfit')).toContainText('For grades 9 to 12');
  // Old saved answers keep working.
  const old = await page.evaluate(async () => (await import('/src/opportunities.js')).gradeNumber('Not in school'));
  expect(old).toBe(13);
});

test('College and Not in school are separate: a listing can be for just one of them', async ({ page }) => {
  await openRoom(page, '/#/mirror');
  const r = await page.evaluate(async () => {
    const m = await import('/src/opportunities.js');
    const l = { id: 'x', category: 'certificate', title: 'X', grades: [13], outOnly: 'not-in-school', format: 'remote', reach: 'national', places: [], goals: [], tags: [], days: null };
    const both = { ...l, outOnly: undefined };
    const fit = (grade, listing) => m.matchOne(listing, { grade }, null, 1).fits;
    return {
      notInSchool: fit('Not in school', l), college: fit('College', l),
      bothCollege: fit('College', both), bothNot: fit('Not in school', both),
      reason: m.matchOne(l, { grade: 'College' }, null, 1).reason,
      label: m.gradesLabel([13], 'not-in-school'),
    };
  });
  expect(r).toEqual({ notInSchool: true, college: false, bothCollege: true, bothNot: true, reason: 'For people not in school', label: 'People not in school' });
});
