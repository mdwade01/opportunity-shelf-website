// Builds public/data/opportunities.json, the file the bookcase reads.
//
//   npm run opportunities                 hand-checked listings + any feed whose key is set
//   npm run opportunities -- --check-links   also checks that every link still opens
//   npm run opportunities -- --today=2027-01-12   pretend it's another day (for testing)
//
// It runs every morning on GitHub (.github/workflows/refresh-opportunities.yml). Each run:
//   1. reads data/curated.json (listings checked by hand),
//   2. pulls each official feed that has its key in the environment (scripts/sources/),
//   3. drops anything past its deadline and rolls monthly deadlines forward,
//   4. places every location on the same map as the ZIP codes, so distances are in miles,
//   5. writes the result with the date and where each listing came from.
// Visitors' preferences never leave their browser: matching happens on their device (src/opportunities.js).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { CATEGORIES } from '../src/config.js';
import { usProjection } from './lib/us-projection.mjs';
import usajobs from './sources/usajobs.mjs';
import { careerOneStop, volunteerMatch, microsoftLearn } from './sources/pending.mjs';

const FEEDS = [usajobs, careerOneStop, volunteerMatch, microsoftLearn];
const FORMATS = new Set(['remote', 'in-person', 'hybrid']);
const REACH = new Set(['national', 'local']);
const root = (p) => new URL(`../${p}`, import.meta.url);

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const today = args.today || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const env = { ...readEnvFile(), ...process.env };
if (args.debug) globalThis.USAJOBS_DEBUG = true; // prints why each federal posting passed the high school filter

const zips = JSON.parse(readFileSync(root('public/data/zips.json')));
const { unitsPerMile } = JSON.parse(readFileSync(root('public/data/states.json')));
const project = usProjection();
const warnings = [];

// ---- 1. hand-checked listings ----
const curated = JSON.parse(readFileSync(root('data/curated.json'))).listings.map((l) => ({ ...l, source: 'curated' }));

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
    // One broken feed never empties the shelf: its listings are just left out of today's file.
    warnings.push(`${feed.name}: ${err.message}`);
    console.warn(`! ${feed.name}: ${err.message}`);
  }
}

// ---- 3 + 4. tidy, drop expired, place on the map ----
const seen = new Set(curated.flatMap((l) => l.feedIds ?? [])); // feed copies of hand-checked listings
const listings = [];
for (const raw of [...curated, ...fromFeeds]) {
  const l = normalize(raw);
  if (!l || seen.has(l.id)) continue;
  seen.add(l.id);
  listings.push(l);
}

if (args['check-links']) await checkLinks(listings);

listings.sort((a, b) => (a.deadline ?? '9999') .localeCompare(b.deadline ?? '9999') || a.title.localeCompare(b.title));
for (const s of sources) s.count = listings.filter((l) => l.source === s.id).length;

// ---- 5. write ----
const out = { generatedAt: new Date().toISOString(), today, unitsPerMile, sources, warnings, listings };
writeFileSync(root('public/data/opportunities.json'), JSON.stringify(out, null, 1) + '\n');
const byCat = Object.fromEntries(CATEGORIES.map((c) => [c.id, listings.filter((l) => l.category === c.id).length]));
console.log(`Wrote ${listings.length} listings for ${today}:`, byCat);
if (warnings.length) console.log(`${warnings.length} warning(s):\n  ${warnings.join('\n  ')}`);

// ---------------------------------------------------------------------------

function normalize(l) {
  const where = `${l.source}/${l.id ?? '?'}`;
  const problems = [];
  if (!l.id || !/^[a-z0-9-]+$/.test(l.id)) problems.push('id must be lowercase letters, numbers and dashes');
  if (!CATEGORIES.some((c) => c.id === l.category)) problems.push(`unknown category "${l.category}"`);
  for (const k of ['title', 'org', 'summary', 'url']) if (!l[k]) problems.push(`missing ${k}`);
  if (l.url && !/^https:\/\//.test(l.url)) problems.push('url must start with https://');
  if (!FORMATS.has(l.format)) problems.push(`format must be ${[...FORMATS].join(', ')}`);
  if (!REACH.has(l.reach)) problems.push('reach must be national or local');
  if (!Array.isArray(l.grades) || !l.grades.length) problems.push('grades must list at least one grade (6-12, 13 = out of high school)');
  if (problems.length) { warnings.push(`${where} skipped: ${problems.join('; ')}`); return null; }

  let deadline = l.deadline ?? null;
  if (l.recurring === 'monthly') deadline = lastDayOfMonth(today);
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) { warnings.push(`${where} skipped: deadline must be YYYY-MM-DD`); return null; }
  if (deadline && deadline < today) return null; // closed: it disappears from the shelf on its own

  const places = (l.places ?? []).map((p) => {
    let xy = null;
    if (p.zip && zips[p.zip]) xy = zips[p.zip].slice(0, 2);
    else if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) xy = project([p.lng, p.lat])?.map((v) => Math.round(v * 10) / 10) ?? null;
    if (!xy) warnings.push(`${where}: couldn't place "${p.label}" on the map`);
    return xy ? { label: p.label, x: xy[0], y: xy[1] } : null;
  }).filter(Boolean);
  if (l.reach === 'local' && !places.length) { warnings.push(`${where} skipped: a local listing needs at least one place`); return null; }

  return {
    id: l.id, category: l.category, title: l.title.trim(), org: l.org.trim(), summary: l.summary.trim(), url: l.url,
    format: l.format, reach: l.reach, where: l.where ?? '', places, localMiles: l.localMiles ?? null,
    grades: [...new Set(l.grades.map(Number))].sort((a, b) => a - b),
    eligibility: l.eligibility ?? '', cost: l.cost ?? '', free: l.free !== false, award: l.award ?? '',
    deadline, deadlineConfirmed: l.deadlineConfirmed !== false, deadlineNote: l.deadlineNote ?? '',
    recurring: l.recurring ?? null, ongoing: Boolean(l.ongoing) || (!deadline && !l.recurring),
    runs: l.runs ?? '', days: l.days ?? null, goals: l.goals ?? [], tags: (l.tags ?? []).map((t) => String(t).toLowerCase()),
    source: l.source, lastVerified: l.lastVerified ?? today,
  };
}

function lastDayOfMonth(iso) {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

// A listing whose page is gone (404/410) is dropped if it came from a feed; hand-checked ones stay
// but get a warning so they can be fixed in data/curated.json.
async function checkLinks(list) {
  await Promise.all(list.map(async (l) => {
    try {
      let res = await fetch(l.url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(15_000) });
      if (res.status === 405 || res.status === 403) res = await fetch(l.url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
      if (res.status === 404 || res.status === 410) {
        warnings.push(`${l.source}/${l.id}: link is gone (${res.status}) ${l.url}`);
        if (l.source !== 'curated') list.splice(list.indexOf(l), 1);
      }
    } catch (err) {
      warnings.push(`${l.source}/${l.id}: couldn't open ${l.url} (${err.name})`);
    }
  }));
}

// Keys can live in .env.local on your computer (never uploaded) or in GitHub's encrypted secrets.
function readEnvFile() {
  const file = root('.env.local');
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, 'utf8').split('\n')
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
}
