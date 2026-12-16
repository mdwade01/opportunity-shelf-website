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
