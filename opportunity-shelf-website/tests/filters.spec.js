import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Five certificates with different topics, formats, costs and groups, so every filter has something to count.
const base = { category: 'certificate', summary: 'A test listing.', url: 'https://example.org/', reach: 'national', where: '', places: [], localMiles: null,
  eligibility: '', cost: 'Free', free: true, award: '', deadline: null, deadlineConfirmed: false, deadlineNote: '', recurring: null, ongoing: true,
  runs: '', days: null, goals: ['resume'], source: 'curated', lastVerified: '2026-12-01' };
const L = (o) => ({ ...base, ...o });
const FIXTURE = JSON.stringify({
  today: '2026-12-18', unitsPerMile: 1, sources: [{ id: 'curated', name: 'Our own checks', count: 5 }],
  listings: [
    L({ id: 'cert-python', title: 'Python Basics', org: 'OpenLearn', format: 'remote', grades: [9, 10, 11, 12, 13], tags: ['coding', 'python'] }),
    L({ id: 'cert-art', title: 'Drawing Basics', org: 'OpenLearn', format: 'remote', grades: [9, 10, 11, 12], tags: ['art', 'design'] }),
    L({ id: 'cert-lab', title: 'Lab Skills', org: 'Kaggle', format: 'in-person', grades: [10, 11, 12], tags: ['science'], free: false, cost: '$50', deadline: '2099-01-01' }),
    L({ id: 'cert-sql', title: 'SQL Skills', org: 'Kaggle', format: 'hybrid', grades: [11, 12], tags: ['coding', 'sql'], source: 'microsoft-learn', deadline: '2099-02-01' }),
    L({ id: 'cert-math', title: 'Statistics', org: 'Solo Group', format: 'remote', grades: [11, 13], tags: ['math'] }),
  ],
});
const PREFS = { zip: '28214', radius: '150', grade: '11th grade', goal: 'resume', college: '', interests: [], availability: {} };

async function openCertificates(page) {
  await page.route('**/data/opportunities.json', (route) => route.fulfill({ contentType: 'application/json', body: FIXTURE }));
  await page.addInitScript((p) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      localStorage.setItem('open-shelf:v1', JSON.stringify({ prefs: p, tracker: {} }));
      localStorage.setItem('open-shelf:save-warning', '1');
      sessionStorage.setItem('seeded', '1');
    }
  }, PREFS);
  await page.goto('/#/shelf/certificate');
  await page.waitForFunction(() => window.__app?.ready, null, { timeout: 60_000 });
  return page.locator('#page-category');
}

test('filters on a shelf show a count on every option and narrow the cards', async ({ page }) => {
  const cat = await openCertificates(page);
  const filters = cat.getByRole('region', { name: 'Filter these listings' });
  await expect(cat.locator('.lib-card')).toHaveCount(5);
  await expect(filters.locator('summary .filter-label')).toHaveText(['Interests', 'Online or in person', 'Cost', 'Grade', 'Deadline', 'Who runs it', 'Checked by']);

  const opt = (name) => filters.locator('.filter-opt', { hasText: name });
  await filters.locator('summary', { hasText: 'Interests' }).click();
  await expect(opt('Technology and coding').locator('.filter-n')).toHaveText('2 listings');
  await expect(opt('Art and design').locator('.filter-n')).toHaveText('1 listings');
  await expect(opt('Science')).toHaveCount(1);
  await expect(opt('Sports and fitness')).toHaveCount(0); // nothing on this shelf is about sports, so it isn't offered

  await opt('Technology and coding').getByRole('checkbox').check();
  await expect(cat.locator('.lib-card')).toHaveCount(2);
  await expect(filters.locator('.filter-status')).toHaveText('Showing 2 of 5 listings');
  await expect(filters.locator('.filter-group[data-group="interest"] .filter-badge')).toHaveText('1 picked');
  // Counts in the same group don't change (picking a second topic adds to the list)...
  await expect(opt('Art and design').locator('.filter-n')).toHaveText('1 listings');
  // ...counts in other groups do: of the two coding listings, both are free.
  await filters.locator('summary', { hasText: 'Cost' }).click();
  await expect(filters.locator('.filter-group[data-group="interest"]')).not.toHaveAttribute('open', ''); // one list open at a time
  await expect(opt('Free').locator('.filter-n')).toHaveText('2 listings');
  await expect(opt('Costs money')).toHaveClass(/empty/);

  await filters.locator('summary', { hasText: 'Online or in person' }).click();
  await filters.locator('.filter-group[data-group="format"] .filter-opt', { hasText: /^\s*Online\s*\d/ }).getByRole('checkbox').check();
  await expect(cat.locator('.lib-card')).toHaveCount(1);
  await expect(cat.locator('.lib-card')).toHaveAttribute('data-id', 'cert-python');

  // Escape closes the open list.
  await page.keyboard.press('Escape');
  await expect(filters.locator('.filter-group[open]')).toHaveCount(0);

  // Saving a card still works on a filtered list, and survives a filter change.
  await cat.locator('.lib-card .status-btn').click();
  await expect(cat.locator('.tracker')).toContainText('1 saved');
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  await expect(cat.locator('.lib-card')).toHaveCount(5);
  await expect(filters.locator('.filter-status')).toBeHidden();
  await expect(cat.locator('.lib-card[data-id="cert-python"] .status-btn')).toHaveAttribute('data-status', 'saved');
});

test('a filter with no matches says what to do', async ({ page }) => {
  const cat = await openCertificates(page);
  const filters = cat.getByRole('region', { name: 'Filter these listings' });
  await filters.locator('summary', { hasText: 'Interests' }).click();
  await filters.locator('.filter-opt', { hasText: 'Math' }).getByRole('checkbox').check();
  await filters.locator('summary', { hasText: 'Online or in person' }).click();
  await filters.locator('.filter-opt', { hasText: /^\s*In person/ }).getByRole('checkbox').check();
  await expect(cat.locator('.lib-card')).toHaveCount(0);
  await expect(cat.locator('.filter-empty')).toHaveText('No listings match these filters. Clear a filter to see more.');
});

test('the filter panel passes the accessibility check with a list open', async ({ page }) => {
  const cat = await openCertificates(page);
  await cat.locator('summary', { hasText: 'Interests' }).click();
  await cat.locator('.filter-opt', { hasText: 'Science' }).getByRole('checkbox').check();
  const res = await new AxeBuilder({ page }).include('#page-category').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('filters fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const cat = await openCertificates(page);
  const bar = cat.locator('.filter-bar');
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await cat.locator('summary', { hasText: 'Interests' }).click();
  const pop = await cat.locator('.filter-group[open] .filter-pop').boundingBox();
  expect(pop.x + pop.width).toBeLessThanOrEqual(375);
});
