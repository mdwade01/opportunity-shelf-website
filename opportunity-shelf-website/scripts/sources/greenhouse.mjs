// High school internships from employers' public job boards on Greenhouse (Job Board API).
// Docs: https://developers.greenhouse.io/job-board.html. Reading a board needs no key, account or payment.
//
// Almost every posting on these boards is for adults, so we keep only roles that say they're for
// high school students. To follow another employer, add its board token (the word after
// boards.greenhouse.io/ or job-boards.greenhouse.io/ in its jobs link) to BOARDS.

import zipcodes from 'zipcodes';

const API = 'https://boards-api.greenhouse.io/v1/boards';

// Employers we follow. Most have no high school roles most of the year; the daily run picks them up when they post one.
export const BOARDS = [
  'stripe', 'khanacademy', 'codeorg', 'duolingo', 'figma', 'roblox', 'databricks', 'janestreet', 'discord',
  'pinterest', 'mozilla', 'wikimedia', 'amnh', 'coursera', 'newsela', 'riotgames', 'epicgames', 'twitch',
];

const FOR_HS = /\bhigh[ -]?school\b/i;
// Programs for high school seniors and new graduates ("graduating high school students").
const GRADUATING = /\b(graduating high[ -]?school (students|seniors)|high[ -]?school seniors)\b/i;
const NOT_FOR_HS = /\b(teacher|instructor|counselor|recruiter|manager|director)\b/i; // jobs *working with* high schoolers

// Cities that boards often list without a state.
const BARE_CITIES = {
  'san francisco': 'CA', 'south san francisco': 'CA', 'los angeles': 'CA', 'san jose': 'CA', 'san diego': 'CA', 'palo alto': 'CA',
  'mountain view': 'CA', 'menlo park': 'CA', 'oakland': 'CA', 'seattle': 'WA', 'bellevue': 'WA', 'new york': 'NY', 'new york city': 'NY',
  'brooklyn': 'NY', 'boston': 'MA', 'cambridge': 'MA', 'chicago': 'IL', 'austin': 'TX', 'dallas': 'TX', 'houston': 'TX', 'denver': 'CO',
  'atlanta': 'GA', 'miami': 'FL', 'washington': 'DC', 'washington dc': 'DC', 'philadelphia': 'PA', 'pittsburgh': 'PA', 'portland': 'OR',
  'salt lake city': 'UT', 'phoenix': 'AZ', 'charlotte': 'NC', 'raleigh': 'NC', 'durham': 'NC', 'minneapolis': 'MN', 'detroit': 'MI',
};

export default {
  id: 'greenhouse',
  name: 'Employer job boards on Greenhouse',
  url: 'https://www.greenhouse.com/',
  ready: () => true,
  needs: 'nothing (public job boards)',

  async fetch(_env, { today }) {
    const out = [];
    const failed = [];
    for (const board of BOARDS) {
      try {
        const res = await fetch(`${API}/${board}/jobs?content=true`, { signal: AbortSignal.timeout(30_000) });
        if (res.status === 404) { failed.push(`${board} (board not found)`); continue; }
        if (!res.ok) { failed.push(`${board} (${res.status})`); continue; }
        const jobs = (await res.json())?.jobs ?? [];
        for (const job of jobs) {
          const l = toListing(job, board, today);
          if (l) out.push(l);
        }
      } catch (err) {
        failed.push(`${board} (${err.name})`);
      }
      await new Promise((r) => setTimeout(r, Number(process.env.GH_DELAY ?? 300))); // gentle on their servers
    }
    if (failed.length === BOARDS.length) throw new Error(`no boards answered: ${failed.join(', ')}`);
    if (failed.length) console.warn(`  Greenhouse boards skipped today: ${failed.join(', ')}`);
    return out;
  },
};

export function toListing(job, board, today) {
  const title = String(job?.title ?? '').trim();
  const fullText = plainText(job?.content ?? '');
  const text = fullText.slice(0, 600);
  const seniors = GRADUATING.test(fullText) || GRADUATING.test(title);
  const forHs = FOR_HS.test(title) || /\b(for|open to) (current )?high[ -]?school students\b/i.test(text) || seniors;
  if (!title || !forHs || NOT_FOR_HS.test(title)) return null;
  const url = String(job.absolute_url ?? '');
  if (!/^https:\/\//.test(url)) return null;

  const deadline = /^\d{4}-\d{2}-\d{2}/.test(job.application_deadline ?? '') ? job.application_deadline.slice(0, 10) : null;
  if (deadline && deadline < today) return null;
  const org = String(job.company_name ?? board).trim();
  const remote = /\bremote\b/i.test(job.location?.name ?? '');
  const places = remote ? [] : placesFor(job);
  if (!remote && !places.length) return null; // can't tell where it is, so we can't match it to anyone
  const summer = title.match(/\bsummer\s+(20\d\d)\b/i);
  const kind = /intern/i.test(title) ? 'internship' : /fellow/i.test(title) ? 'fellowship' : 'job';
  const field = title.replace(/\(.*?\)/g, '').replace(/high[ -]?school/ig, '').replace(/\b(internship|intern)\b/ig, '').replace(/[,\-–]+/g, ' ').replace(/\s+/g, ' ').trim();

  const source = job.source ?? 'greenhouse';
  return {
    id: `${source}-${board}-${job.id}`.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    category: 'internship',
    title,
    org,
    summary: `${org} is ${seniors ? 'looking for graduating high school seniors' : 'hiring high school students'} for ${kind === 'fellowship' ? `its ${title}` : `this ${kind}${field ? ` in ${field.toLowerCase()}` : ''}`}. Read the posting for the dates, pay and what they want to see in your application.`,
    url,
    format: remote ? 'remote' : 'in-person',
    reach: remote ? 'national' : 'local',
    where: remote ? 'Remote' : places.map((p) => p.label).join(' or '),
    places,
    localMiles: 50,
    grades: seniors ? [12, 13] : [9, 10, 11, 12],
    // Seniors' programs are for new grads instead of college, so not for people already in college.
    ...(seniors ? { outOnly: 'not-in-school' } : {}),
    eligibility: 'Check the posting for age, grade and work permit rules.',
    cost: 'Free to apply',
    free: true,
    deadline,
    deadlineConfirmed: Boolean(deadline),
    deadlineNote: deadline ? '' : 'No deadline is posted. Companies often close internships once they have enough applicants, so apply early.',
    ongoing: !deadline,
    runs: summer ? `Summer ${summer[1]}` : '',
    goals: ['resume'],
    tags: ['internship', 'job', ...field.toLowerCase().split(' ').filter((w) => w.length > 3)],
    lastVerified: today,
  };
}

// "San Francisco, California, United States" from offices, then "Seattle, San Francisco" style location names.
function placesFor(job) {
  const out = [];
  const add = (city, state) => {
    const hit = zipcodes.lookupByName(city, state)?.[0];
    if (hit && !out.some((p) => p.zip === hit.zip || p.label === `${hit.city}, ${hit.state}`)) out.push({ label: `${hit.city}, ${hit.state}`, zip: hit.zip });
  };
  for (const o of job.offices ?? []) {
    const parts = String(o.location ?? '').split(',').map((s) => s.trim());
    if (parts.length >= 3 && /united states|usa/i.test(parts.at(-1))) {
      const st = stateCode(parts[1]);
      if (st) add(parts[0], st);
    }
  }
  for (const raw of String(job.location?.name ?? '').split(/;|\bor\b|\//)) {
    const bits = raw.split(',').map((s) => s.trim()).filter(Boolean);
    for (let i = 0; i < bits.length; i++) {
      const st = stateCode(bits[i + 1] ?? '');
      if (st) { add(bits[i].replace(/\s+HQ$/i, ''), st); i++; continue; }
      const city = bits[i].replace(/\s+HQ$/i, '').toLowerCase();
      if (BARE_CITIES[city]) add(bits[i].replace(/\s+HQ$/i, ''), BARE_CITIES[city]);
    }
  }
  return out;
}

function stateCode(s) {
  const t = String(s).trim().toUpperCase();
  const full = zipcodes.states?.full ?? {};
  if (/^[A-Z]{2}$/.test(t) && Object.values(full).includes(t)) return t;
  return full[t] ?? null;
}

function plainText(html) {
  const once = String(html).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return once.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
}
