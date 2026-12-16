// Federal internships from the USAJOBS Search API (free key: developer.usajobs.gov).
// Needs USAJOBS_API_KEY and USAJOBS_EMAIL (the email you registered with) in the environment.
// Keeps only student postings that mention high school, since most federal student jobs are for college students.

const API = 'https://data.usajobs.gov/api/search';

const OPEN_TO_HS = [
  /(enrolled|accepted for enrollment)[^.]{0,90}\bhigh school\b/i,
  /accredited high school,/i,
  /such as a high school/i,
  /\bhigh school (juniors|seniors|students)\b/i,
];
const CLOSED_TO_HS = [/student above (the )?high school level/i, /scholarship for service/i, /doctoral|post[- ]?grad|graduate student|law clerk/i];

export default {
  id: 'usajobs',
  name: 'USAJOBS',
  url: 'https://www.usajobs.gov/',
  ready: (env) => Boolean(env.USAJOBS_API_KEY && env.USAJOBS_EMAIL),
  needs: 'USAJOBS_API_KEY and USAJOBS_EMAIL',

  async fetch(env, { today }) {
    const headers = { Host: 'data.usajobs.gov', 'User-Agent': env.USAJOBS_EMAIL, 'Authorization-Key': env.USAJOBS_API_KEY };
    const out = [];
    for (let page = 1; page <= 5; page++) {
      const q = new URLSearchParams({ HiringPath: 'student', ResultsPerPage: '500', Page: String(page), Fields: 'Full' });
      const res = await fetch(`${API}?${q}`, { headers, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`USAJOBS answered ${res.status}`);
      const items = (await res.json())?.SearchResult?.SearchResultItems ?? [];
      for (const item of items) {
        const listing = toListing(item.MatchedObjectDescriptor, today);
        if (listing) out.push(listing);
      }
      if (items.length < 500) break;
    }
    return out;
  },
};

function toListing(d, today) {
  if (!d?.PositionID || !d.PositionURI) return null;
  const details = d.UserArea?.Details ?? {};
  const text = [d.QualificationSummary, details.JobSummary, details.Education].filter(Boolean).join(' ');
  // Many federal postings mention high school only as a requirement already met ("education above the
  // high school level"). Keep a posting only when it says current high school students can apply.
  if (!OPEN_TO_HS.some((re) => re.test(text))) return null;
  if (CLOSED_TO_HS.some((re) => re.test(`${d.PositionTitle} ${text}`))) return null;
  if (process.env.USAJOBS_DEBUG || globalThis.USAJOBS_DEBUG) {
    const at = text.search(/high school/i);
    console.log(`DEBUG ${d.PositionID} | ${d.PositionTitle} | ${text.slice(Math.max(0, at - 160), at + 120).replace(/\s+/g, ' ')}`);
  }

  const remote = (d.PositionLocation ?? []).some((l) => /remote|anywhere in the u\.?s/i.test(l.LocationName ?? ''));
  const places = (d.PositionLocation ?? [])
    .filter((l) => Number.isFinite(Number(l.Latitude)) && Number.isFinite(Number(l.Longitude)))
    .slice(0, 12)
    .map((l) => ({ label: placeLabel(l), lat: Number(l.Latitude), lng: Number(l.Longitude) }));
  const pay = d.PositionRemuneration?.[0];
  const deadline = (d.ApplicationCloseDate ?? '').slice(0, 10) || null;
  if (deadline && deadline < today) return null;

  return {
    id: `usajobs-${String(d.PositionID).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
    category: 'internship',
    title: tidyTitle(d.PositionTitle),
    org: d.OrganizationName || d.DepartmentName || 'U.S. federal government',
    // Federal job text is public domain; we still keep only a short opening line and link to the full posting.
    summary: firstSentence(details.JobSummary) || 'A federal student position. Read the full posting for duties and who can apply.',
    url: d.PositionURI,
    format: remote ? 'remote' : 'in-person',
    reach: remote ? 'national' : 'local',
    places: remote ? [] : places,
    grades: [10, 11, 12, 13],
    eligibility: 'Federal jobs usually require you to be 16 or older and a U.S. citizen. Read the posting for exactly who can apply.',
    cost: pay && Number(pay.MinimumRange) > 0 ? 'Paid' : 'See posting',
    free: true,
    deadline,
    deadlineConfirmed: true,
    runs: d.PositionSchedule?.[0]?.Name || '',
    goals: ['resume'],
    tags: ['government', 'federal', ...(d.JobCategory ?? []).map((c) => String(c.Name || '').toLowerCase()).filter(Boolean)],
    lastVerified: today,
  };
}

function firstSentence(s) {
  if (!s) return '';
  const clean = String(s).replace(/\s+/g, ' ').trim().replace(/^(about the position|summary|position summary|duties)\s*:\s*/i, '');
  const cut = clean.match(/^.{20,220}?[.!?](\s|$)/)?.[0] ?? clean.slice(0, 200);
  return cut.trim() + (cut.length < clean.length && !/[.!?]$/.test(cut.trim()) ? '…' : '');
}

// USAJOBS city names usually carry the state already ("Fort Jackson, South Carolina").
function placeLabel(l) {
  const city = String(l.CityName || '').trim();
  const state = String(l.CountrySubDivisionCode || '').trim();
  if (city && (city.includes(',') || !state)) return city;
  return [city, state].filter(Boolean).join(', ') || l.LocationName;
}

// Some postings shout their titles ("STUDENT TRAINEE (PHYSICAL SCIENCE)"); show them in normal case.
function tidyTitle(t) {
  const title = String(t || '').trim();
  if (title !== title.toUpperCase()) return title;
  const small = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'to', 'a', 'an']);
  return title.toLowerCase().replace(/[a-z][a-z']*/g, (w, i) => (i > 0 && small.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
}
