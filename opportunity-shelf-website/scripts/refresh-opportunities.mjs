// Builds public/data/opportunities.json, the file the bookcase reads.
//
//   npm run opportunities                 hand-checked listings + any feed whose key is set
//   npm run opportunities -- --check-links   also checks that every link still opens
//   npm run opportunities -- --today=2027-01-12   pretend it's another day (for testing)
//   npm run opportunities -- --tidy          also moves closed hand-checked listings to data/expired.json
//
// It runs every morning on GitHub (.github/workflows/refresh-opportunities.yml). Each run:
//   1. reads data/curated.json (listings checked by hand),
//   2. pulls each official feed that has its key in the environment (scripts/sources/),
//   3. drops anything past its deadline and rolls monthly deadlines forward,
//      tops up any category that ran short from data/standby.json (so a closed listing is replaced),
//      and with --tidy moves closed hand-checked listings into data/expired.json,
//   4. places every location on the same map as the ZIP codes, so distances are in miles,
//   5. writes the result with the date and where each listing came from. A listing that hasn't changed keeps
//      its lastVerified date, so a quiet day writes an identical file and nothing is committed; a feed that
//      worked before but fails today keeps yesterday's listings. Warnings go to the log and the run's summary.
//
// Needs public/data/zips.json and states.json (from `npm run data`; the workflow uses the committed copies),
// and reads the categories from src/config.js. Keys come from the environment, or from a local env file
// (see readEnvFile below) when it's run on your own computer.
// This script never sees visitors' answers: matching happens on their device (src/opportunities.js).

import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { CATEGORIES } from '../src/config.js';
import { usProjection } from './lib/us-projection.mjs';
import { makeNormalizer, keepVerifiedDates, carryForward, eachLimit, isClosed as closedOn } from './lib/listings.mjs';
import usajobs from './sources/usajobs.mjs';
import microsoftLearn from './sources/microsoft-learn.mjs';
import openLearn from './sources/openlearn.mjs';
import greenhouse from './sources/greenhouse.mjs';
import codeforces from './sources/codeforces.mjs';
import nps from './sources/nps.mjs';
import lever from './sources/lever.mjs';
import ashby from './sources/ashby.mjs';
import { careerOneStop, volunteerMatch } from './sources/pending.mjs';
import { buildCareers } from './sources/onet.mjs';

const FEEDS = [usajobs, careerOneStop, volunteerMatch, microsoftLearn, openLearn, greenhouse, lever, ashby, codeforces, nps];
const root = (p) => new URL(`../${p}`, import.meta.url);

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const today = args.today || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const env = { ...readEnvFile(), ...process.env };
if (args.debug) globalThis.USAJOBS_DEBUG = true; // prints why each federal posting passed the high school filter

const zips = JSON.parse(readFileSync(root('public/data/zips.json')));
const { unitsPerMile } = JSON.parse(readFileSync(root('public/data/states.json')));
const project = usProjection();
const warnings = [];
const normalize = makeNormalizer({ zips, project, today, warnings });
const isClosed = (l) => closedOn(l, today);
let previous = { listings: [], sources: [] };
try { previous = JSON.parse(readFileSync(root('public/data/opportunities.json'))); } catch { /* first run */ }

// ---- 1. hand-checked listings ----
const curated = JSON.parse(readFileSync(root('data/curated.json'))).listings.map((l) => ({ ...l, source: 'curated' }));
// Standby listings are checked by hand too, but wait off the shelf until a category runs short (step 3b).
const standbyDoc = existsSync(root('data/standby.json')) ? JSON.parse(readFileSync(root('data/standby.json'))) : {};
const keepAtLeast = standbyDoc.keepAtLeast ?? {};
const standby = (standbyDoc.listings ?? []).map((l) => ({ ...l, source: 'curated' }));

// ---- 2. official feeds ----
const sources = [{ id: 'curated', name: 'Checked by Opportunity Shelf', url: null, count: 0 }];
const fromFeeds = [];
for (const feed of FEEDS) {
  if (!feed.ready(env)) { console.log(`- ${feed.name}: off (needs ${feed.needs})`); continue; }
  try {
    const got = (await feed.fetch(env, { today })).map((l) => ({ ...l, source: feed.id }));
    fromFeeds.push(...got);
    sources.push({ id: feed.id, name: feed.name, url: feed.url, count: 0 });
    console.log(`- ${feed.name}: ${got.length} listings`);
  } catch (err) {
    // One broken feed never empties the shelf: yesterday's listings from it stay (step 3 drops closed ones).
    const kept = carryForward([feed.id], previous.listings ?? [], today);
    if (kept.length) {
      fromFeeds.push(...kept);
      sources.push(previous.sources?.find((x) => x.id === feed.id) ?? { id: feed.id, name: feed.name, url: feed.url, count: 0 });
    }
    warnings.push(`${feed.name}: ${err.message}${kept.length ? ` (kept ${kept.length} listings from the last run)` : ''}`);
    console.warn(`! ${feed.name}: ${err.message}`);
  }
}

// ---- 3 + 4. tidy, drop expired, place on the map ----
const seen = new Set(curated.flatMap((l) => l.feedIds ?? [])); // feed copies of hand-checked listings
let listings = [];
for (const raw of [...curated, ...fromFeeds]) {
  const l = normalize(raw);
  if (!l || seen.has(l.id)) continue;
  seen.add(l.id);
  listings.push(l);
}

if (args['check-links']) await checkLinks(listings);

// ---- 3b. fill gaps: a category below its minimum gets standby listings, soonest deadline first ----
const promoted = [];
for (const c of CATEGORIES) {
  const want = keepAtLeast[c.id] ?? 0;
  let have = listings.filter((l) => l.category === c.id).length;
  if (have >= want) continue;
  const ready = standby.filter((s) => s.category === c.id && !seen.has(s.id)).map(normalize).filter(Boolean)
    .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.title.localeCompare(b.title));
  for (const l of ready) {
    if (have >= want) break;
    seen.add(l.id);
    listings.push(l);
    promoted.push(l);
    have++;
  }
  if (have < want) warnings.push(`${c.plural}: only ${have} open, wanted ${want}. Add more hand-checked listings to data/standby.json.`);
}
if (args['check-links'] && promoted.length) await checkLinks(promoted);

// ---- 3c. --tidy: move closed hand-checked listings out of curated.json and standby.json ----
// They go to data/expired.json, newest first, so next year's dates are easy to look up and add back.
const archived = [];
if (args.tidy) {
  const archiveFile = root('data/expired.json');
  const archive = existsSync(archiveFile) ? JSON.parse(readFileSync(archiveFile)) : { listings: [] };
  for (const file of ['data/curated.json', 'data/standby.json']) {
    if (!existsSync(root(file))) continue;
    const doc = JSON.parse(readFileSync(root(file)));
    const gone = (doc.listings ?? []).filter(isClosed);
    if (!gone.length) continue;
    doc.listings = doc.listings.filter((l) => !isClosed(l));
    writeFileSync(root(file), JSON.stringify(doc, null, 2) + '\n');
    for (const l of gone) {
      archive.listings.unshift({ ...l, removedOn: today, removedFrom: file });
      archived.push(`${l.title} (${l.org}), deadline was ${l.deadline}`);
    }
  }
  if (archived.length) writeFileSync(archiveFile, JSON.stringify(archive, null, 2) + '\n');
}

listings.sort((a, b) => (a.deadline ?? '9999') .localeCompare(b.deadline ?? '9999') || a.title.localeCompare(b.title));
for (const s of sources) s.count = listings.filter((l) => l.source === s.id).length;
listings = keepVerifiedDates(listings, previous.listings ?? []);

// ---- 5. write ----
// Warnings aren't saved in the file (their wording changes day to day); they're in the log and the run summary.
const out = { generatedAt: new Date().toISOString(), today, unitsPerMile, sources, listings };
writeFileSync(root('public/data/opportunities.json'), JSON.stringify(out, null, 1) + '\n');
const byCat = Object.fromEntries(CATEGORIES.map((c) => [c.id, listings.filter((l) => l.category === c.id).length]));
console.log(`Wrote ${listings.length} listings for ${today}:`, byCat);

// ---- 6. careers (O*NET), for "Careers to explore" on the bookcase ----
// Skipped without the ONET_API_KEY secret. A failed morning keeps yesterday's file.
{
  const file = root('public/data/careers.json');
  let before = null;
  try { before = JSON.parse(readFileSync(file)); } catch { /* first run */ }
  try {
    const got = await buildCareers(env, before, { today });
    if (!got) console.log('- O*NET careers: off (needs ONET_API_KEY)');
    else {
      // One career per line, so the daily commit check (which skips the generatedAt line) sees real changes.
      const { careers, ...head } = got.doc;
      writeFileSync(file, `${JSON.stringify(head).slice(0, -1)},\n"careers":[\n${careers.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`);
      console.log(`- O*NET careers: ${got.doc.careers.length} careers (${got.fetched} re-read today${got.failed ? `, ${got.failed} failed` : ''})`);
      if (got.failed) warnings.push(`O*NET careers: ${got.failed} career pages didn't load (kept their old details)`);
    }
  } catch (err) {
    warnings.push(`O*NET careers: ${err.message} (kept the last careers file)`);
    console.warn(`! O*NET careers: ${err.message}`);
  }
}
if (warnings.length) console.log(`${warnings.length} warning(s):\n  ${warnings.join('\n  ')}`);
report(previous.listings ?? [], listings);

// ---------------------------------------------------------------------------

// Says what changed since the last file: in the log, and on the GitHub run's summary page.
function report(before, after) {
  const afterIds = new Set(after.map((l) => l.id));
  const beforeIds = new Set(before.map((l) => l.id));
  const name = (l) => `${l.title} (${l.org})`;
  const removed = before.filter((l) => !afterIds.has(l.id))
    .map((l) => `${name(l)}: ${l.deadline && l.deadline < today ? `deadline passed (${l.deadline})` : 'no longer listed by its source, or its link is gone'}`);
  const added = after.filter((l) => !beforeIds.has(l.id)).map((l) => `${name(l)}${promoted.includes(l) ? ' (from standby, replacing a closed listing)' : ''}`);
  const parts = [
    ['Taken off the shelf', removed],
    ['Added to the shelf', added],
    ['Moved to data/expired.json (look for next year\'s dates)', archived],
    ['Warnings', warnings],
  ].filter(([, items]) => items.length);
  if (!parts.length) { console.log('No listings added or removed.'); return; }
  const text = parts.map(([title, items]) => `### ${title}\n${items.map((i) => `- ${i}`).join('\n')}`).join('\n\n');
  console.log(`\n${text}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Opportunity Shelf, ${today}\n\n${text}\n`);
}

async function linkStatus(url) {
  let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(15_000) });
  // Some sites (Kaggle) answer HEAD with 404 but serve the page to a normal GET, so retry those with GET too.
  if ([403, 404, 405, 410].includes(res.status)) {
    await res.body?.cancel();
    res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
  }
  await res.body?.cancel();
  return res.status;
}

// A listing whose page is gone (404/410) is dropped if it came from a feed; hand-checked ones stay
// but get a warning so they can be fixed in data/curated.json.
// Eight at a time, so a long list doesn't open hundreds of connections at once.
async function checkLinks(list) {
  const gone = new Set();
  await eachLimit([...list], 8, async (l) => {
    try {
      const status = await linkStatus(l.url);
      if (status === 404 || status === 410) {
        warnings.push(`${l.source}/${l.id}: link is gone (${status}) ${l.url}`);
        if (l.source !== 'curated') gone.add(l);
      }
    } catch (err) {
      warnings.push(`${l.source}/${l.id}: couldn't open ${l.url} (${err.name})`);
    }
    // An application page that's gone: Apply? goes to the official page instead until it's fixed.
    if (!l.applyUrl) return;
    const applyStatus = await linkStatus(l.applyUrl).catch(() => 0);
    if (applyStatus !== 404 && applyStatus !== 410) return;
    warnings.push(`${l.source}/${l.id}: application link is gone (${applyStatus}) ${l.applyUrl}`);
    delete l.applyUrl;
  });
  for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i])) list.splice(i, 1);
}

// Keys can live in .env.local on your computer (never uploaded) or in GitHub's encrypted secrets.
function readEnvFile() {
  const file = root('.env.local');
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, 'utf8').split('\n')
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
}
