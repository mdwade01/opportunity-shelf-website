// Tests for the listing rules in scripts/lib/listings.mjs. Run with: npm test (or node --test scripts/tests/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNormalizer, keepVerifiedDates, carryForward, eachLimit, validateOutput, isClosed } from '../lib/listings.mjs';

const TODAY = '2026-12-17';
const zips = { 28214: [800, 300, 'NC', 'Charlotte', 35.27, -80.95] };
const project = ([lng, lat]) => [lng + 1000, lat + 1000];
const base = {
  id: 'camp-one', category: 'camp', title: ' Camp One ', org: 'Org', summary: 'A camp.', url: 'https://example.org/',
  format: 'in-person', reach: 'local', places: [{ label: 'Charlotte', zip: '28214' }], grades: [11, 10, 11], source: 'curated',
};
const norm = (l, warnings = []) => makeNormalizer({ zips, project, today: TODAY, warnings })(l);

test('normalize places a ZIP with its map position and latitude/longitude', () => {
  const l = norm(base);
  assert.equal(l.title, 'Camp One');
  assert.deepEqual(l.grades, [10, 11]);
  assert.deepEqual(l.places, [{ label: 'Charlotte', x: 800, y: 300, lat: 35.27, lng: -80.95 }]);
  assert.equal(l.lastVerified, TODAY);
});

test('normalize keeps an https applyUrl and ignores a broken one with a warning', () => {
  const warnings = [];
  assert.equal(norm({ ...base, applyUrl: 'https://example.org/apply' }, warnings).applyUrl, 'https://example.org/apply');
  assert.equal(warnings.length, 0);
  const l = norm({ ...base, applyUrl: 'javascript:alert(1)' }, warnings);
  assert.equal('applyUrl' in l, false);
  assert.match(warnings[0], /applyUrl ignored/);
});

test('normalize keeps a place that was already on the map (a listing kept from the last run)', () => {
  const l = norm({ ...base, places: [{ label: 'Old', x: 5, y: 6 }] });
  assert.deepEqual(l.places, [{ label: 'Old', x: 5, y: 6 }]);
});

test('normalize skips broken listings with a warning, and drops closed ones quietly', () => {
  const warnings = [];
  assert.equal(norm({ ...base, category: 'nope' }, warnings), null);
  assert.match(warnings[0], /unknown category/);
  assert.equal(norm({ ...base, url: 'http://example.org' }, warnings), null);
  assert.equal(norm({ ...base, places: [] }, warnings), null);
  const before = warnings.length;
  assert.equal(norm({ ...base, deadline: '2026-12-01' }, warnings), null);
  assert.equal(warnings.length, before);
  assert.equal(norm({ ...base, recurring: 'monthly', deadline: '2020-01-01' }).deadline, '2026-12-31');
});

test('a contest whose deadline is set locally is not shown as open anytime', () => {
  const l = norm({ ...base, reach: 'national', places: [], datesVary: true, deadline: null, deadlineNote: 'Your state sets it.' });
  assert.equal(l.datesVary, true);
  assert.equal(l.ongoing, false);
  assert.equal(norm({ ...base, reach: 'national', places: [] }).datesVary, undefined);
});

test('an unchanged listing keeps its lastVerified date, a changed one gets today', () => {
  const old = { ...norm(base), lastVerified: '2026-12-01' };
  const same = norm(base);
  const changed = norm({ ...base, title: 'Camp Two' });
  assert.equal(keepVerifiedDates([same], [old])[0].lastVerified, '2026-12-01');
  assert.equal(keepVerifiedDates([changed], [old])[0].lastVerified, TODAY);
});

test('a failed feed keeps its open listings from the last run', () => {
  const prev = [
    { id: 'a', source: 'usajobs', deadline: '2027-01-01' },
    { id: 'b', source: 'usajobs', deadline: '2026-12-01' },
    { id: 'c', source: 'curated', deadline: null },
  ];
  assert.deepEqual(carryForward(['usajobs'], prev, TODAY).map((l) => l.id), ['a']);
  assert.equal(isClosed({ deadline: '2026-12-16' }, TODAY), true);
  assert.equal(isClosed({ deadline: '2026-12-16', recurring: 'monthly' }, TODAY), false);
});

test('eachLimit never runs more than the limit at once', async () => {
  let running = 0, most = 0;
  await eachLimit(Array.from({ length: 30 }, (_, i) => i), 8, async () => {
    running++; most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 2));
    running--;
  });
  assert.equal(most, 8);
});

test('validateOutput accepts a good file and catches the problems the workflow must not commit', () => {
  const good = { today: TODAY, unitsPerMile: 0.3, listings: [norm(base)] };
  assert.deepEqual(validateOutput(good), []);
  assert.ok(validateOutput({ ...good, listings: [] }).length);
  assert.ok(validateOutput({ ...good, listings: [norm(base), norm(base)] }).some((p) => p.includes('duplicate')));
  assert.ok(validateOutput({ ...good, listings: [{ ...norm(base), deadline: '2026-01-01' }] }).length);
});
