// The parts of scripts/refresh-opportunities.mjs that don't touch the network or the disk, so they can be
// tested on their own (scripts/tests/listings.test.mjs, run by `npm test`).
import { CATEGORIES } from '../../src/config.js';

export const FORMATS = new Set(['remote', 'in-person', 'hybrid']);
export const REACH = new Set(['national', 'local']);

export function lastDayOfMonth(iso) {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

// A dated, non-monthly listing whose deadline has passed.
export const isClosed = (l, today) => !l.recurring && /^\d{4}-\d{2}-\d{2}$/.test(l.deadline ?? '') && l.deadline < today;

// Checks one listing and puts it in the shape the site reads, or returns null (with a warning) when it can't be used.
//   zips:    public/data/zips.json (ZIP -> [x, y, state, city, lat, lng])
//   project: [lng, lat] -> [x, y] on the same map (scripts/lib/us-projection.mjs)
export function makeNormalizer({ zips, project, today, warnings }) {
  return function normalize(l) {
    const where = `${l.source}/${l.id ?? '?'}`;
    const problems = [];
    if (!l.id || !/^[a-z0-9-]+$/.test(l.id)) problems.push('id must be lowercase letters, numbers and dashes');
    if (!CATEGORIES.some((c) => c.id === l.category)) problems.push(`unknown category "${l.category}"`);
    for (const k of ['title', 'org', 'summary', 'url']) if (!l[k]) problems.push(`missing ${k}`);
    if (l.url && !/^https:\/\//.test(l.url)) problems.push('url must start with https://');
    if (!FORMATS.has(l.format)) problems.push(`format must be ${[...FORMATS].join(', ')}`);
    if (!REACH.has(l.reach)) problems.push('reach must be national or local');
    if (!Array.isArray(l.grades) || !l.grades.length) problems.push('grades must list at least one grade (6-12, 13 = out of high school)');
    if (l.applyUrl && !/^https:\/\//.test(l.applyUrl)) warnings.push(`${where}: applyUrl ignored, it must start with https://`);
    if (problems.length) { warnings.push(`${where} skipped: ${problems.join('; ')}`); return null; }

    let deadline = l.deadline ?? null;
    if (l.recurring === 'monthly') deadline = lastDayOfMonth(today);
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) { warnings.push(`${where} skipped: deadline must be YYYY-MM-DD`); return null; }
    if (deadline && deadline < today) return null; // closed: it disappears from the shelf on its own

    // Each place gets its map position (for the 3D map) and, when known, its latitude and longitude
    // (for real distances in src/opportunities.js).
    const places = (l.places ?? []).map((p) => {
      let xy = null, ll = null;
      const z = p.zip ? zips[p.zip] : null;
      if (z) { xy = z.slice(0, 2); if (Number.isFinite(z[4]) && Number.isFinite(z[5])) ll = [z[4], z[5]]; }
      else if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        xy = project([p.lng, p.lat])?.map((v) => Math.round(v * 10) / 10) ?? null;
        ll = [p.lat, p.lng];
      } else if (Number.isFinite(p.x) && Number.isFinite(p.y)) xy = [p.x, p.y]; // already placed (kept from the last run)
      if (!xy) warnings.push(`${where}: couldn't place "${p.label}" on the map`);
      if (!xy) return null;
      const out = { label: p.label, x: xy[0], y: xy[1] };
      if (ll) { out.lat = Math.round(ll[0] * 1e4) / 1e4; out.lng = Math.round(ll[1] * 1e4) / 1e4; }
      return out;
    }).filter(Boolean);
    if (l.reach === 'local' && !places.length) { warnings.push(`${where} skipped: a local listing needs at least one place`); return null; }

    return {
      id: l.id, category: l.category, title: l.title.trim(), org: l.org.trim(), summary: l.summary.trim(), url: l.url,
      // applyUrl: where the Apply? button goes, when the application has its own page.
      ...(/^https:\/\//.test(l.applyUrl ?? '') ? { applyUrl: l.applyUrl } : {}),
      format: l.format, reach: l.reach, where: l.where ?? '', places, localMiles: l.localMiles ?? null,
      grades: [...new Set(l.grades.map(Number))].sort((a, b) => a - b),
      // 13 = out of high school (College and Not in school). outOnly narrows it to one of them.
      ...(['college', 'not-in-school'].includes(l.outOnly) ? { outOnly: l.outOnly } : {}),
      eligibility: l.eligibility ?? '', cost: l.cost ?? '', free: l.free !== false, award: l.award ?? '',
      deadline, deadlineConfirmed: l.deadlineConfirmed !== false, deadlineNote: l.deadlineNote ?? '',
      // datesVary: no single deadline because each local or state contest sets its own (see deadlineNote).
      ...(l.datesVary && !deadline ? { datesVary: true } : {}),
      recurring: l.recurring ?? null, ongoing: Boolean(l.ongoing) || (!deadline && !l.recurring && !l.datesVary),
      runs: l.runs ?? '', days: l.days ?? null, goals: l.goals ?? [], tags: (l.tags ?? []).map((t) => String(t).toLowerCase()),
      source: l.source, lastVerified: l.lastVerified ?? today,
    };
  };
}

// A listing that is the same as yesterday keeps yesterday's lastVerified, so a day with no real
// changes writes the same file and the daily workflow has nothing to commit.
export function keepVerifiedDates(listings, previous) {
  const before = new Map(previous.map((l) => [l.id, l]));
  const strip = ({ lastVerified, ...rest }) => JSON.stringify(rest);
  return listings.map((l) => {
    const old = before.get(l.id);
    return old && old.lastVerified && strip(old) === strip(l) ? { ...l, lastVerified: old.lastVerified } : l;
  });
}

// A feed that worked yesterday but failed today: keep its listings from yesterday's file
// (minus any that have closed), instead of publishing a shelf with that feed missing.
export function carryForward(failedIds, previous, today) {
  const failed = new Set(failedIds);
  return previous.filter((l) => failed.has(l.source) && !isClosed(l, today));
}

// Runs fn over items, at most `limit` at a time.
export async function eachLimit(items, limit, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// Checks the file before the daily workflow commits it. Returns a list of problems (empty when it's fine).
export function validateOutput(out) {
  const problems = [];
  if (!out || !Array.isArray(out.listings)) return ['no listings array'];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.today ?? '')) problems.push('missing today');
  if (!(out.unitsPerMile > 0)) problems.push('missing unitsPerMile');
  if (!out.listings.length) problems.push('no listings at all');
  const ids = new Set();
  for (const l of out.listings) {
    if (ids.has(l.id)) problems.push(`duplicate id ${l.id}`);
    ids.add(l.id);
    if (!CATEGORIES.some((c) => c.id === l.category)) problems.push(`${l.id}: unknown category ${l.category}`);
    if (!/^https:\/\//.test(l.url ?? '')) problems.push(`${l.id}: bad url`);
    if (l.deadline && l.deadline < out.today) problems.push(`${l.id}: deadline ${l.deadline} already passed`);
    if (l.reach === 'local' && !(l.places ?? []).length) problems.push(`${l.id}: local listing with no place`);
  }
  return problems;
}
