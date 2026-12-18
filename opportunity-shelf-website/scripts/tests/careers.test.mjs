import test from 'node:test';
import assert from 'node:assert/strict';
import { toCareer, buildCareers } from '../sources/onet.mjs';

test('toCareer keeps title, other names, keywords and Bright Outlook', () => {
  const c = toCareer(
    { code: '53-2011.00', title: 'Airline Pilots, Copilots, & Flight Engineers', tags: { bright_outlook: false } },
    { code: '53-2011.00', title: 'Airline Pilots, Copilots, & Flight Engineers', tags: { bright_outlook: true },
      also_called: [{ title: 'Captain' }, { title: 'Airline Pilot' }], word_cloud_terms: ['aircraft', ' flight  plans '] },
    '2026-12-18');
  assert.deepEqual(c, { code: '53-2011.00', title: 'Airline Pilots, Copilots, & Flight Engineers', bright: true,
    also: ['Captain', 'Airline Pilot'], terms: ['aircraft', 'flight plans'], fetchedOn: '2026-12-18' });
});

test('toCareer without details still gives a usable career', () => {
  const c = toCareer({ code: '27-1013.00', title: 'Fine Artists', tags: { bright_outlook: true } }, null, '2026-12-18');
  assert.equal(c.bright, true);
  assert.deepEqual(c.also, []);
  assert.equal(c.fetchedOn, null);
});

test('buildCareers does nothing without a key', async () => {
  assert.equal(await buildCareers({}, null, { today: '2026-12-18' }), null);
});

test('buildCareers pages the list and reuses fresh details', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const u = String(url);
    const body = u.includes('start=1&')
      ? { career: [{ code: 'A', title: 'Alpha' }], next: 'https://api-v2.onetcenter.org/mnm/careers/?start=101&end=200' }
      : u.includes('start=101') ? { career: [{ code: 'B', title: 'Beta', tags: { bright_outlook: true } }] }
      : { code: 'B', title: 'Beta', also_called: [{ title: 'Bee' }], word_cloud_terms: ['honey'] };
    return { ok: true, json: async () => body };
  };
  try {
    const prev = { careers: [{ code: 'A', title: 'Alpha', bright: false, also: ['Al'], terms: [], fetchedOn: '2026-12-10' }] };
    const out = await buildCareers({ ONET_API_KEY: 'x' }, prev, { today: '2026-12-18', delay: 0 });
    assert.equal(out.fetched, 1);
    assert.deepEqual(out.doc.careers.map((c) => c.code), ['A', 'B']);
    assert.deepEqual(out.doc.careers[0].also, ['Al']);
    assert.deepEqual(out.doc.careers[1].also, ['Bee']);
    assert.equal(calls.length, 3);
  } finally { globalThis.fetch = realFetch; }
});
