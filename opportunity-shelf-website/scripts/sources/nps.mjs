// Volunteer days from the National Park Service API (free key: nps.gov/subjects/developer/get-started.htm).
// Needs NPS_API_KEY in the environment (a GitHub secret). The key goes in the X-Api-Key header.
// We ask the parks' event calendars for "Volunteer Event"s in the next 90 days and keep the ones where
// people actually help out (cleanups, trail work, bird counts, restoration). Open houses and talks that
// happen to be run by volunteers are left out. NPS text is public domain, but we still write our own
// short summary and link to the event's page on nps.gov for the details and sign-up.

const API = 'https://developer.nps.gov/api/v1';
const DAYS_AHEAD = 90;
const MAX = 80;
const PAGE = 50; // the API returns at most 50 events a page

// Words that mean visitors do the work themselves.
const WORK = /volunteer|clean|trash|litter|restor|steward|trail|plant|weed|invasive|bird count|count\b|adopt|work ?day|day of service|service day|transcri|citizen science|community science|farm care|wreaths|m[aā]lama/i;
// Event types that are mostly shows for visitors. Kept only when the title says there's work to do.
const SHOW = /tour|talk|living history|demonstration|performance|exhibition|campfire|evening program|concert|lecture|workshop/i;
const NOT_WORK = /open house|birthday|dance|photography|cooking/i;

export default {
  id: 'nps',
  name: 'National Park Service',
  url: 'https://www.nps.gov/getinvolved/volunteer.htm',
  ready: (env) => Boolean(env.NPS_API_KEY),
  needs: 'NPS_API_KEY',

  async fetch(env, { today }) {
    const headers = { 'X-Api-Key': env.NPS_API_KEY, Accept: 'application/json' };
    const get = async (path, params) => {
      const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`NPS answered ${res.status}`);
      return res.json();
    };

    const events = [];
    const end = addDays(today, DAYS_AHEAD);
    for (let page = 1; page <= 10; page++) {
      const body = await get('events', { eventType: 'Volunteer Event', dateStart: today, dateEnd: end, pageSize: String(PAGE), pageNumber: String(page) });
      const data = body?.data ?? [];
      events.push(...data);
      if (data.length < PAGE || events.length >= Number(body?.total ?? 0)) break;
    }

    // Some events have no map point of their own; use their park's center instead.
    const missing = [...new Set(events.filter((e) => !hasPoint(e) && e.sitecode).map((e) => String(e.sitecode).toLowerCase()))];
    const parks = new Map();
    for (let i = 0; i < missing.length; i += 40) {
      const body = await get('parks', { parkCode: missing.slice(i, i + 40).join(','), limit: '50' });
      for (const p of body?.data ?? []) parks.set(String(p.parkCode).toLowerCase(), p);
    }

    return pick(events.map((e) => toListing(e, today, parks.get(String(e.sitecode ?? '').toLowerCase()))).filter(Boolean));
  },
};

// Keep the soonest of each repeating event (same title at the same park), then cap the shelf.
export function pick(listings) {
  const best = new Map();
  for (const l of listings) {
    const key = `${l.title.toLowerCase()}|${l.org.toLowerCase()}`;
    const old = best.get(key);
    if (!old || l.deadline < old.deadline) best.set(key, l);
  }
  return [...best.values()]
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title))
    .slice(0, MAX);
}

export function isHandsOn(e) {
  const types = (e.types ?? []).join(' ');
  const title = clean(e.title);
  if (!/volunteer event/i.test(types)) return false;
  if (NOT_WORK.test(title)) return false;
  if (SHOW.test(types)) return WORK.test(title);
  return true;
}

export function toListing(e, today, park) {
  const title = clean(e.title);
  if (!e?.id || !title || !isHandsOn(e)) return null;

  // Repeating events list every date; the plain "date" field can be an old one.
  const date = [...(e.dates ?? []), e.date, e.datestart].map((d) => String(d ?? '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today).sort()[0];
  if (!date) return null;

  const point = hasPoint(e) ? e : park && hasPoint(park) ? park : null;
  if (!point) return null;
  const lat = Number(point.latitude), lng = Number(point.longitude);

  const parkName = clean(e.parkfullname) || clean(park?.fullName) || clean(e.organizationname) || 'National Park Service';
  const where = clean(e.location);
  const free = String(e.isfree).toLowerCase() === 'true';
  const signUp = String(e.isregresrequired).toLowerCase() === 'true';
  const time = (e.times ?? [])[0];
  const repeats = String(e.isrecurring).toLowerCase() === 'true';
  const when = [longDate(date), time?.timestart ? (time.timeend ? `${time.timestart} to ${time.timeend}` : time.timestart) : ''].filter(Boolean).join(', ');

  return {
    id: `nps-${String(e.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
    category: 'volunteer',
    title,
    org: parkName,
    summary: `Volunteer with the National Park Service at ${parkName}${repeats ? '. This event repeats, and the date shown is the next one' : ''}.${signUp ? ' Sign up ahead of time on the event page.' : ''}`,
    url: `https://www.nps.gov/planyourvisit/event-details.htm?id=${encodeURIComponent(e.id)}`,
    format: 'in-person',
    reach: 'local',
    places: [{ label: where && where.length <= 60 && !where.includes(parkName) && !/https?:|www\./i.test(where) ? `${where}, ${parkName}` : parkName, lat, lng }],
    localMiles: 50,
    grades: [6, 7, 8, 9, 10, 11, 12, 13],
    eligibility: 'Check the event page for age rules. Volunteers under 18 usually need a parent or guardian with them or a signed permission form.',
    cost: free ? 'Free' : (clean(e.feeinfo).slice(0, 80) || 'See the event page'),
    free,
    deadline: date,
    deadlineConfirmed: true,
    runs: when,
    goals: ['resume'],
    tags: ['national parks', 'nature', 'outdoors', 'volunteering', 'community service',
      ...(e.tags ?? []).map((t) => clean(t).toLowerCase()).filter((t) => t && t.length <= 30)].filter((t, i, a) => a.indexOf(t) === i).slice(0, 12),
    lastVerified: today,
  };
}

function hasPoint(x) {
  return Boolean(x?.latitude && x?.longitude) && Number.isFinite(Number(x.latitude)) && Number.isFinite(Number(x.longitude));
}

function clean(s) {
  return String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
}

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const longDate = (iso) => DATE.format(new Date(`${iso}T00:00:00Z`));
