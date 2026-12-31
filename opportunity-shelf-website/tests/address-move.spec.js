import { test, expect } from '@playwright/test';
import { READY } from './helpers.js';

const OLD = 'https://opportunityshelf.vercel.app';
const NEW = 'https://opportunityshelf.com';
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('open-shelf:v1')));
const ready = (page) => page.waitForFunction(() => window.__app?.ready, null, { timeout: 60_000 });

// Both addresses are answered by the test server; a blank page at each lets a test set what's saved there.
test.beforeEach(async ({ context, baseURL }) => {
  await context.route(/^https:\/\/opportunityshelf\.(vercel\.app|com)\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/blank') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname + url.search }) });
  });
  // The dev server's live-reload socket isn't there at these addresses.
  await context.routeWebSocket(/opportunityshelf|localhost/, () => {});
});

async function save(page, site, value, extra = {}) {
  await page.goto(`${site}/blank`);
  await page.evaluate(([v, e]) => {
    if (v) localStorage.setItem('open-shelf:v1', JSON.stringify(v));
    localStorage.setItem('open-shelf:save-warning', '1');
    for (const [k, x] of Object.entries(e)) localStorage.setItem(k, x);
  }, [value, extra]);
}

test('the old address opens the same page at the new one, with saved answers', async ({ page }) => {
  const block = String(Date.now() + 5 * 86_400_000);
  await save(page, NEW, null);
  await save(page, OLD, { prefs: READY, tracker: { one: 'saved', two: 'progress' } }, { 'open-shelf:age-block': block });
  await page.goto(`${OLD}/#/mirror`);
  await page.waitForURL(`${NEW}/#/mirror`);
  await ready(page);
  expect(await saved(page)).toMatchObject({ prefs: READY, tracker: { one: 'saved', two: 'progress' } });
  expect(await page.evaluate(() => localStorage.getItem('open-shelf:age-block'))).toBe(block);
});

test('answers already at the new address win, and saves are combined', async ({ page }) => {
  await save(page, NEW, { prefs: { ...READY, zip: '10001' }, tracker: { one: 'progress', three: 'saved' } });
  await save(page, OLD, { prefs: READY, tracker: { one: 'saved', two: 'saved' } });
  await page.goto(`${OLD}/`);
  await page.waitForURL(`${NEW}/#/`);
  await ready(page);
  const s = await saved(page);
  expect(s.prefs.zip).toBe('10001');
  expect(s.tracker).toEqual({ one: 'progress', two: 'saved', three: 'saved' });

  // Clearing at the new address sticks: the next old link doesn't bring the answers back.
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('open-shelf:')).forEach((k) => localStorage.removeItem(k)));
  await page.goto(`${OLD}/blank`);
  await page.goto(`${OLD}/`);
  await page.waitForURL(`${NEW}/#/`);
  await ready(page);
  expect(await saved(page)).toBeNull();
});

test('nothing saved: a plain forward; a broken or made-up link is harmless', async ({ page }) => {
  await save(page, NEW, null);
  await page.goto(`${OLD}/?a=1#/about`);
  await page.waitForURL(`${NEW}/?a=1#/about`);

  await page.goto(`${NEW}/blank`);
  await page.goto(`${NEW}/#moved=%7Bcut`);
  await page.waitForURL(`${NEW}/#/`);

  await page.goto(`${NEW}/blank`);
  const bad = { saved: { prefs: { zip: '<b>', interests: 'x', availability: { mon: { state: '"><img src=x>' }, tue: { state: 'open', from: 15, to: '<i>' } } }, tracker: { 'a"b': 'saved', ok: 'saved', no: 'hacked' } }, page: 'javascript:1' };
  await page.goto(`${NEW}/#moved=${encodeURIComponent(JSON.stringify(bad))}`);
  await page.waitForURL(`${NEW}/#/`);
  await ready(page);
  const s = await saved(page);
  expect(s.tracker).toEqual({ ok: 'saved' });
  expect(s.prefs.zip).toBe('');
  expect(s.prefs.interests).toEqual([]);
  expect(s.prefs.availability).toEqual({ tue: { state: 'open', from: 15 } });
});
