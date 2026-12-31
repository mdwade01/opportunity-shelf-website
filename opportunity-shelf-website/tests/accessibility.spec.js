import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'fs';
// The same fixed listings as the other tests (tests/fixtures/opportunities.json), so the check doesn't depend on the day's real list.
const FIXTURE = fs.readFileSync(new URL('./fixtures/opportunities.json', import.meta.url), 'utf8');
const SEED = { prefs: { zip: '28214', radius: '15', grade: '11th grade', goal: 'resume', college: '', interests: ['Football'], availability: {} }, tracker: { 'test-scholarship': 'saved', 'test-camp': 'progress', 'test-competition': 'progress' }, results: { 'test-competition': 'no' } };
const routes = ['#/', '#/about', '#/morgan', '#/map', '#/mirror', '#/shelf', '#/shelf/volunteer', '#/profile'];
test.use({ reducedMotion: 'reduce' });
test('every page passes the automated accessibility check (WCAG 2.2 AA)', async ({ page }) => {
  test.setTimeout(400_000);
  await page.route('**/data/opportunities.json', (route) => route.fulfill({ contentType: 'application/json', body: FIXTURE }));
  // A small careers file so the "Careers to explore" box (it matches "Football") is checked too.
  const careers = { credit: { url: 'https://services.onetcenter.org/' }, careers: [{ code: '27-2022.00', title: 'Coaches & Scouts', bright: true, also: ['Football Coach'], terms: [] }] };
  await page.route('**/data/careers.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(careers) }));
  await page.addInitScript((s) => {
    localStorage.setItem('open-shelf:v1', JSON.stringify(s));
    localStorage.setItem('open-shelf:save-warning', '1'); // the warning has its own check in save-warning.spec.js
  }, SEED);
  await page.goto('/?manual=1');
  await page.waitForFunction(() => window.__app && window.__app.ready, null, { timeout: 90_000 });
  const out = {};
  for (const r of routes) {
    await page.evaluate((h) => window.__app.go(h), r);
    await page.evaluate(() => window.__app.step(0.3));
    await page.waitForTimeout(500);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    out[r] = res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 6).map((n) => ({ t: n.target.join(' '), s: n.failureSummary.split('\n').slice(0, 3).join(' | ') })) }));
  }
  // the log-in panel open
  await page.evaluate(() => window.__app.go('#/'));
  await page.click('#account-btn'); await page.waitForTimeout(400); await page.click('#account-switch'); await page.waitForTimeout(200);
  out['account'] = (await new AxeBuilder({ page }).include('#account-panel').include('#account-btn').analyze()).violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.slice(0, 6).map((n) => ({ t: n.target.join(' '), s: n.failureSummary.split('\n').slice(0, 3).join(' | ') })) }));
  // the new-account tip and sound button
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__onboarding.startOnboarding());
  await expect(page.locator('#cursor-tip')).toBeVisible();
  await expect(page.locator('#sound-control')).toBeVisible();
  out['onboarding'] = (await new AxeBuilder({ page }).include('#cursor-tip').include('#sound-control').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.slice(0, 6).map((n) => ({ t: n.target.join(' '), s: n.failureSummary.split('\n').slice(0, 3).join(' | ') })) }));
  await page.goto('/legal.html');
  out['legal.html'] = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => ({ id: v.id, help: v.help }));
  fs.writeFileSync(test.info().outputPath('axe.json'), JSON.stringify(out, null, 1));
  expect(Object.entries(out).filter(([, v]) => v.length).map(([r, v]) => `${r}: ${v.map((x) => x.id).join(', ')}`)).toEqual([]);
});
