import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

test('bookcase lists six books and a book opens its category page', async ({ page }) => {
  await openRoom(page, '/', READY);
  await page.getByRole('navigation', { name: 'Things in the room' }).getByRole('link', { name: /The bookcase/ }).focus();
  await page.keyboard.press('Enter');
  await expectRoute(page, '#/shelf');
  const intro = page.locator('#shelf-intro');
  await expect(intro.getByRole('heading', { name: 'Pull a book' })).toBeVisible();
  await expect(intro.getByRole('link')).toHaveCount(6);

  await intro.getByRole('link', { name: 'Volunteer opportunities' }).click();
  await expectRoute(page, '#/shelf/volunteer');
  const cat = page.locator('#page-category');
  await expect(cat.getByRole('heading', { level: 2 })).toHaveText('Bookshelf of Opportunities');
  await expect(cat.locator('.cat-about h3')).toHaveText('Volunteer');
  // An 11th grader 15 miles around 28214 sees the online listing and the one in Charlotte, best fits first.
  await expect(cat.locator('.lib-card')).toHaveCount(2);
  await expect(cat.locator('.lib-card[data-id="test-volunteer-near"] dd')).toContainText(['Charlotte, NC, 7 mi']);
  await expect(cat.locator('.lib-card').first().locator('.source-link')).toHaveAttribute('target', '_blank');
  // The far-away one, the middle school one and the closed one are hidden until asked for; the closed one never shows.
  await cat.getByRole('button', { name: "Show 2 more that don't fit my answers" }).click();
  await expect(cat.locator('.lib-card')).toHaveCount(4);
  await expect(cat.locator('.lib-card[data-id="test-volunteer-far"] .card-unfit')).toContainText('Only for students near Boulder, CO');
  await expect(cat.locator('.lib-card[data-id="test-volunteer-young"] .card-unfit')).toContainText('For 6th and 7th grade');
  await expect(cat.locator('.lib-card[data-id="test-volunteer-closed"]')).toHaveCount(0);
  // The book was pulled out of the shelf in 3D.
  const pulled = await page.evaluate(() => {
    const b = window.__app.ctx.world.books.volunteer;
    return b.position.z < b.userData.home.z - 1;
  });
  expect(pulled).toBe(true);
});

test('save for later moves through the tracker and is remembered', async ({ page }) => {
  await openRoom(page, '/#/shelf/scholarship', READY);
  const cat = page.locator('#page-category');
  const btn = cat.locator('.status-btn').first();
  await expect(btn).toHaveText('Save for later');
  await btn.click();
  await expect(cat.locator('.tracker')).toContainText('1 saved');
  await btn.click();
  await expect(cat.locator('.tracker')).toContainText('1 applied');
  await btn.click();
  await expect(cat.locator('.tracker')).toContainText('1 submitted');

  await page.reload();
  await page.waitForFunction(() => window.__app?.ready);
  await expect(page.locator('#page-category .tracker')).toContainText('1 submitted');
});

test('spines on the category page switch categories', async ({ page }) => {
  await openRoom(page, '/#/shelf/camp', READY);
  await page.locator('#page-category .spine[data-cat="certificate"]').click();
  await expectRoute(page, '#/shelf/certificate');
  await expect(page.locator('#page-category .cat-about h3')).toHaveText('Certificate');
});

test('the pink competitions book opens its shelf and credits Codeforces', async ({ page }) => {
  await openRoom(page, '/#/shelf/competition', { ...READY, interests: ['Football', 'Coding'] });
  const cat = page.locator('#page-category');
  await expect(cat.locator('.cat-about h3')).toHaveText('Competition');
  await expect(cat.locator('.lib-card[data-id="test-competition"]')).toBeVisible();
  await expect(cat.locator('.lib-card[data-id="test-competition"] .verified')).toContainText('From Codeforces');
  await expect(cat.locator('.shelf-note a', { hasText: 'Codeforces' })).toHaveAttribute('href', 'https://codeforces.com/');
  const book = await page.evaluate(() => {
    const b = window.__app.ctx.world.books.competition;
    return { color: '#' + b.material[0].color.getHexString(), pulled: b.position.z < b.userData.home.z - 1 };
  });
  expect(book).toEqual({ color: '#fd3db5', pulled: true });
});

test('competitions only fit when they match an interest you picked', async ({ page }) => {
  // Art and planes, no coding: the coding contest is hidden, with the reason, until asked for.
  await openRoom(page, '/#/shelf/competition', { ...READY, interests: ['art', 'planes', 'pilot'] });
  const cat = page.locator('#page-category');
  await expect(cat.locator('.lib-card')).toHaveCount(0);
  await expect(cat.locator('.shelf-empty')).toContainText('for other grades, places or interests');
  await cat.getByRole('button', { name: 'Show all 1 on this shelf' }).click();
  await expect(cat.locator('.lib-card[data-id="test-competition"] .card-unfit')).toContainText('About coding, not your interests');
  // No interests picked yet: nothing to match against, so it shows.
  await openRoom(page, '/#/shelf/competition', { ...READY, interests: [] });
  await expect(page.locator('#page-category .lib-card[data-id="test-competition"]')).toBeVisible();
});

test('careers to explore match the interests and credit O*NET', async ({ page }) => {
  const careers = { credit: { name: 'O*NET Web Services', url: 'https://services.onetcenter.org/' }, careers: [
    { code: '53-2011.00', title: 'Airline Pilots, Copilots, & Flight Engineers', bright: true, also: ['Captain'], terms: ['aircraft'] },
    { code: '27-1013.00', title: 'Fine Artists, Including Painters, Sculptors, & Illustrators', bright: false, also: ['Artist'], terms: [] },
    { code: '15-1252.00', title: 'Software Developers', bright: true, also: ['Programmer'], terms: ['code'] },
  ] };
  await page.route('**/data/careers.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(careers) }));
  await openRoom(page, '/#/shelf/internship', { ...READY, interests: ['pilot', 'artist'] });
  const box = page.locator('#careers');
  await expect(box.getByRole('heading', { name: 'Careers to explore' })).toBeVisible();
  await expect(box.locator('li a')).toHaveText(['Airline Pilots, Copilots, & Flight Engineers', 'Fine Artists, Including Painters, Sculptors, & Illustrators']);
  await expect(box.locator('li a').first()).toHaveAttribute('href', 'https://www.mynextmove.org/profile/summary/53-2011.00');
  await expect(box.locator('.bright')).toHaveCount(1);
  await expect(box.locator('.careers-credit a')).toHaveAttribute('href', 'https://services.onetcenter.org/');
});

test('no careers box without a careers file', async ({ page }) => {
  await page.route('**/data/careers.json', (route) => route.fulfill({ status: 404, body: '' }));
  await openRoom(page, '/#/shelf/internship', { ...READY, interests: ['pilot'] });
  await expect(page.locator('#page-category .cat-about h3')).toHaveText('Internship');
  await page.waitForTimeout(500);
  await expect(page.locator('#careers')).toBeHidden();
});
