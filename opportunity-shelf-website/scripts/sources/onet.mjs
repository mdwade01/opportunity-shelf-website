// Careers from O*NET Web Services (U.S. Department of Labor), for "Careers to explore" on the bookcase.
// Docs: https://services.onetcenter.org/reference/mnm. Free with a key (GitHub secret ONET_API_KEY).
// Terms (https://services.onetcenter.org/terms): show a link to O*NET Web Services next to the data,
// don't change the wording, and stay under 5 requests a second and 50,000 a day.
//
// We save each career's title, other names and keywords to public/data/careers.json. Visitors' interests
// are matched against that file in their own browser, so nothing about them is ever sent to O*NET.

const API = 'https://api-v2.onetcenter.org';
const REFRESH_DAYS = 30; // re-read each career about once a month
const MAX_DETAILS = 1200; // most careers we'll fetch in one run (there are about 900)

export const ONET_CREDIT = { name: 'O*NET Web Services', url: 'https://services.onetcenter.org/' };

export async function buildCareers(env, previous, { today, delay = 260 } = {}) {
  const key = env.ONET_API_KEY;
  if (!key) return null;
  const get = async (path) => {
    const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
      headers: { 'X-API-Key': key, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    await new Promise((r) => setTimeout(r, delay)); // under 5 requests a second
    if (!res.ok) throw new Error(`${res.status} for ${path.replace(API, '')}`);
    return res.json();
  };

  // 1. The full list of careers, page by page.
  const list = [];
  let next = '/mnm/careers/?start=1&end=100';
  for (let pages = 0; next && pages < 50; pages++) {
    const page = await get(next);
    list.push(...(page.career ?? []));
    next = page.next ?? null;
  }
  if (!list.length) throw new Error('the career list came back empty');

  // 2. Details for careers that are new or haven't been read in a month.
  const old = new Map((previous?.careers ?? []).map((c) => [c.code, c]));
  const stale = (c) => !c?.fetchedOn || daysBetween(c.fetchedOn, today) >= REFRESH_DAYS;
  const careers = [];
  let fetched = 0;
  let failed = 0;
  for (const item of list) {
    const before = old.get(item.code);
    if (before && !stale(before)) { careers.push({ ...before, title: item.title, bright: Boolean(item.tags?.bright_outlook) }); continue; }
    if (fetched >= MAX_DETAILS || failed >= 10) { if (before) careers.push(before); else careers.push(toCareer(item, null, today)); continue; }
    try {
      careers.push(toCareer(item, await get(`/mnm/careers/${encodeURIComponent(item.code)}/`), today));
      fetched++;
    } catch {
      failed++;
      careers.push(before ?? toCareer(item, null, today));
    }
  }
  careers.sort((a, b) => a.title.localeCompare(b.title));
  return { doc: { generatedAt: new Date().toISOString(), today, credit: ONET_CREDIT, careers }, fetched, failed };
}

export function toCareer(item, detail, today) {
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  return {
    code: item.code,
    title: clean(detail?.title ?? item.title),
    bright: Boolean((detail?.tags ?? item.tags)?.bright_outlook),
    also: asList(detail?.also_called).map((a) => clean(a?.title ?? a)).filter(Boolean).slice(0, 8),
    terms: asList(detail?.word_cloud_terms).map((t) => clean(t?.name ?? t?.title ?? t)).filter(Boolean).slice(0, 10),
    fetchedOn: detail ? today : null,
  };
}

// O*NET sometimes wraps a list in an object ({ title: [...] }); accept either shape.
function asList(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return Object.values(v).find(Array.isArray) ?? [];
  return [];
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
