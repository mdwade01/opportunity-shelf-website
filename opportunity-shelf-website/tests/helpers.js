import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';

// Opens the site with a clean slate and waits until the 3D room has loaded.
// Pass `prefs` to start with the map and mirror already set up (the bookcase needs both).
export const READY = { zip: '28214', radius: '15', grade: '11th grade', goal: 'resume', college: '', interests: ['Football'], availability: {} };

// Tests use a small fixed list of listings (tests/fixtures/opportunities.json), so they don't
// depend on which real opportunities are open on the day they run.
const FIXTURE = readFileSync(new URL('./fixtures/opportunities.json', import.meta.url), 'utf8');

// The "only saved on this device" warning is switched off unless a test asks for it (tests/save-warning.spec.js).
export async function openRoom(page, path = '/', prefs = null, tracker = {}, { saveWarning = false } = {}) {
  await page.route('**/data/opportunities.json', (route) => route.fulfill({ contentType: 'application/json', body: FIXTURE }));
  await page.goto('/');
  await page.evaluate(([p, t, w]) => {
    localStorage.clear();
    sessionStorage.clear();
    if (p) localStorage.setItem('open-shelf:v1', JSON.stringify({ prefs: p, tracker: t }));
    if (!w) localStorage.setItem('open-shelf:save-warning', '1');
  }, [prefs, tracker, saveWarning]);
  await page.goto('about:blank'); // force a real page load so the app reads the stored prefs
  await page.goto(path);
  await page.waitForFunction(() => window.__app?.ready, null, { timeout: 60_000 });
}

export async function expectRoute(page, hash) {
  await expect.poll(() => page.evaluate(() => window.__app.route), { timeout: 60_000 }).toBe(hash);
}
