// The opportunity list (public/data/opportunities.json, rebuilt every morning by
// scripts/refresh-opportunities.mjs) and the matching that sorts it for each visitor.
// Matching runs here in the browser; it sends nothing anywhere. (Signed-in visitors' answers are also
// saved with their account by src/account.js; see public/legal.html.)

import { asset } from './config.js';

let dataP = null;
let zipsP = null;

export function loadOpportunities() {
  dataP ??= fetch(asset('data/opportunities.json'))
    .then((r) => { if (!r.ok) throw new Error(`opportunities.json ${r.status}`); return r.json(); })
    .catch((err) => { dataP = null; throw err; });
  return dataP;
}

// ZIP code -> [mapX, mapY, state, city, lat, lng]. The map page loads it through here too, so it's
// fetched and parsed once. Rejects when the file can't be loaded (callers say so instead of "add your ZIP").
export function loadZips() {
  zipsP ??= fetch(asset('data/zips.json'))
    .then((r) => { if (!r.ok) throw new Error(`zips.json ${r.status}`); return r.json(); })
    .catch((err) => { zipsP = null; throw err; });
  return zipsP;
}

// Miles between two points on the globe (lat/lng in degrees).
export function milesBetween(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// '11th grade' -> 11; 'College' and 'Not in school' -> 13 (13 stands for "out of high school" in the data,
// so college students see listings open to them, like NASA and NIH internships, and not high-school-only ones).
// Which kind of "out of high school" a visitor picked: 'college', 'not-in-school', or null.
export function outOfSchoolKind(label) {
  if (/college/i.test(label ?? '')) return 'college';
  if (/not in school/i.test(label ?? '')) return 'not-in-school';
  return null;
}

export function gradeNumber(label) {
  if (!label) return null;
  if (/not in school|college/i.test(label)) return 13;
  const n = parseInt(label, 10);
  return Number.isFinite(n) ? n : null;
}

// Sorts one shelf for this visitor. Returns the listings that fit, best first, and the rest with the reason they don't.
export async function shelfFor(category, prefs) {
  const [data, zips] = await Promise.all([loadOpportunities(), prefs.zip ? loadZips().catch(() => null) : {}]);
  const z = prefs.zip && zips ? zips[prefs.zip] : null;
  const home = z ? { x: z[0], y: z[1], lat: z[4], lng: z[5] } : null;
  const zipsFailed = Boolean(prefs.zip) && !zips;
  const today = todayET();
  const fits = [];
  const others = [];
  for (const raw of data.listings) {
    if (raw.category !== category) continue;
    // The file is rebuilt every morning, but in case a day was missed: hide closed listings, roll monthly ones on.
    const l = current(raw, today);
    if (l.deadline && l.deadline < today) continue;
    const m = matchOne(l, prefs, home, data.unitsPerMile, { zipsFailed });
    (m.fits ? fits : others).push(m);
  }
  fits.sort((a, b) => b.score - a.score || byDeadline(a.listing, b.listing));
  others.sort((a, b) => byDeadline(a.listing, b.listing));
  return { data, today, fits, others };
}

// Deadlines are U.S. Eastern dates, so "today" is too.
export const todayET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const lastDayOfMonth = (iso) => { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

// Monthly listings always point at the end of this month.
export const current = (l, today) => (l.recurring === 'monthly' ? { ...l, deadline: lastDayOfMonth(today) } : l);

export function matchOne(l, prefs, home, unitsPerMile, { zipsFailed = false } = {}) {
  const why = [];
  let score = 0;
  let distance = null;
  let place = null;

  // Grade
  const grade = gradeNumber(prefs.grade);
  if (grade && !l.grades.includes(grade)) return { listing: l, fits: false, reason: `For ${gradesLabel(l.grades, l.outOnly).toLowerCase()}` };
  // College and Not in school share grade 13; a listing can be just for one of them (outOnly).
  const outKind = outOfSchoolKind(prefs.grade);
  if (grade === 13 && l.outOnly && outKind && l.outOnly !== outKind) return { listing: l, fits: false, reason: `For ${gradesLabel(l.grades, l.outOnly).toLowerCase()}` };

  // Where: online always fits; "Virtual only" rules out in-person listings; local listings need to be near you.
  const radius = prefs.radius && prefs.radius !== 'virtual' ? Number(prefs.radius) : null;
  if (prefs.radius === 'virtual' && l.format === 'in-person') return { listing: l, fits: false, reason: 'In person only' };
  if (l.reach === 'local' && l.format !== 'remote') {
    if (!home) {
      const check = zipsFailed ? 'Distances couldn’t load right now. Refresh the page to check.' : 'Add your ZIP on the map to check.';
      return { listing: l, fits: false, reason: `Only for students near ${placesLabel(l)}. ${check}` };
    }
    for (const p of l.places) {
      // Real distance on the globe when both points have lat/lng; otherwise the map's own scale
      // (good in the lower 48, but Alaska and Hawaii are resized insets on the map).
      const miles = Number.isFinite(home.lat) && Number.isFinite(p.lat)
        ? milesBetween(home, p)
        : Math.hypot(p.x - home.x, p.y - home.y) / unitsPerMile;
      if (distance === null || miles < distance) { distance = miles; place = p; }
    }
    const limit = Math.min(radius ?? Infinity, l.localMiles ?? Infinity, radius || l.localMiles ? Infinity : 25);
    if (distance > limit) return { listing: l, fits: false, reason: `Only for students near ${placesLabel(l)}`, distance, place };
    score += 1;
    why.push(`${Math.max(1, Math.round(distance))} miles from you`);
  }

  // Days: only matters when a listing names its days and the visitor has crossed all of them out.
  const avail = prefs.availability ?? {};
  if (Array.isArray(l.days) && l.days.length && l.days.every((d) => avail[d]?.state === 'off')) {
    return { listing: l, fits: false, reason: 'Meets on days you marked busy' };
  }

  // Goals and interests change the order. On topic shelves (like Competitions) a listing also has to
  // match one of your interests, so someone into art or planes isn't shown only coding contests.
  if (prefs.goal && l.goals.includes(prefs.goal)) { score += 3; why.push(GOAL_WHY[prefs.goal]); }
  const hay = `${l.title} ${l.summary} ${l.tags.join(' ')}`.toLowerCase();
  const interests = (prefs.interests ?? []).map((i) => i.trim()).filter((i) => i.length >= 2);
  let hits = 0;
  for (const interest of interests) {
    if (interestMatches(interest.toLowerCase(), l.tags, hay)) { hits += 1; score += 2; why.push(`Matches “${interest}”`); }
  }
  if (INTEREST_SHELVES.has(l.category) && interests.length && !hits) {
    return { listing: l, fits: false, reason: `About ${topicsLabel(l)}, not your interests`, distance, place };
  }
  return { listing: l, fits: true, score, why, distance, place };
}

// Shelves where every listing is about one topic, so it only fits if it matches an interest you picked.
export const INTEREST_SHELVES = new Set(['competition']);

// Whole-word match, plurals too ("art" matches "art history" and "arts", not "start" or "artificial";
// "planes" matches "plane").
export function interestMatches(word, tags, hay) {
  const stem = word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word;
  const re = new RegExp(`(^|[^a-z0-9])${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?(?![a-z0-9])`);
  return tags.some((t) => t === word || re.test(t) || (t.length > 3 && word.includes(t))) || re.test(hay);
}

const GENERIC_TAGS = new Set(['competition', 'online', 'online course', 'free', 'contest']);
function topicsLabel(l) {
  const topics = l.tags.filter((t) => !GENERIC_TAGS.has(t)).slice(0, 2);
  return topics.length ? topics.join(' and ') : 'other topics';
}

const GOAL_WHY = { 'dream-college': 'Helps college applications', resume: 'Builds your resume', scores: 'Helps with grades and scores' };

function byDeadline(a, b) {
  return (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.title.localeCompare(b.title);
}

// ---- words for the cards ----

const ORD = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

const OUT_WORDS = { college: 'college students', 'not-in-school': 'people not in school' };

export function gradesLabel(grades, outOnly = null) {
  const hs = grades.filter((g) => g <= 12);
  const out = grades.includes(13);
  const outWords = OUT_WORDS[outOnly] ?? 'students out of high school';
  let text = '';
  if (hs.length === 1) text = `${ORD(hs[0])} grade`;
  else if (hs.length === 2 && hs[1] === hs[0] + 1) text = `${ORD(hs[0])} and ${ORD(hs[1])} grade`;
  else if (hs.length > 1) {
    const run = hs.every((g, i) => i === 0 || g === hs[i - 1] + 1);
    text = run ? `Grades ${hs[0]} to ${hs.at(-1)}` : `Grades ${hs.join(', ')}`;
  }
  if (out) text = text ? `${text} and ${outWords}` : outWords[0].toUpperCase() + outWords.slice(1);
  return text;
}

export function placesLabel(l) {
  const names = l.places.map((p) => p.label);
  return names.length <= 2 ? names.join(' or ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export function formatLabel(l) {
  if (l.format === 'remote') return 'Online';
  if (l.format === 'hybrid') return 'Online or in person';
  return l.reach === 'national' ? 'Travel program' : 'In person';
}

export function whereLabel(l, m) {
  if (l.format === 'remote') return 'Online, from anywhere';
  if (m.place) return `${m.place.label}, ${Math.max(1, Math.round(m.distance))} mi`;
  if (l.reach === 'local') return placesLabel(l);
  return l.where || 'See the official site';
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const shortDate = (iso) => SHORT.format(new Date(`${iso}T00:00:00Z`));
export const longDate = (iso) => DATE.format(new Date(`${iso}T00:00:00Z`));

// The red "Apply by" stamp.
export function stamp(l, today) {
  if (l.recurring === 'monthly') return { small: 'Monthly, by', big: SHORT.format(new Date(`${l.deadline}T00:00:00Z`)), label: `Deadline: every month, next one ${longDate(l.deadline)}` };
  if (!l.deadline && l.datesVary) return { small: 'Deadline', big: 'Varies', label: 'Deadline: set by your local or state contest' };
  if (!l.deadline) return { small: 'Apply', big: 'Anytime', label: 'No deadline: apply anytime' };
  const days = Math.round((Date.parse(l.deadline) - Date.parse(today)) / 86_400_000);
  const small = l.deadlineConfirmed ? 'Apply by' : 'Usually by';
  return { small, big: SHORT.format(new Date(`${l.deadline}T00:00:00Z`)), soon: days >= 0 && days <= 14 ? (days === 0 ? 'Closes today' : `Closes in ${days} day${days === 1 ? '' : 's'}`) : '', label: `Deadline: ${l.deadlineConfirmed ? '' : 'usually '}${longDate(l.deadline)}` };
}
