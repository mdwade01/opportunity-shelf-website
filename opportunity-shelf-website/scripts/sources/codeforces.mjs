// Online programming contests from the Codeforces API (free, no key needed for public data).
// Docs: https://codeforces.com/apiHelp. Limit: one request every two seconds (we make one a day).
//
// Codeforces runs several rated contests a week. We keep the ones a student can join without an
// expert rating (Div. 2, 3 and 4, Educational rounds, and holiday rounds) that start in the next
// six weeks. A contest leaves the shelf on the day it starts.

const API = 'https://codeforces.com/api/contest.list?gym=false';
const WINDOW_DAYS = 42;
const BEGINNER = /\bDiv\.?\s*[34]\b/i;
const OPEN = /\bDiv\.?\s*[234]\b|\bEducational\b|\bHello 20\d\d\b|\bGood Bye 20\d\d\b/i;
const SKIP = /\bDiv\.?\s*1\)|\bUnrated\b|\bMirror\b|\bKotlin\b|\bApril Fools\b/i;

export default {
  id: 'codeforces',
  name: 'Codeforces',
  url: 'https://codeforces.com/',
  ready: () => true,
  needs: 'nothing (public API)',

  async fetch(_env, { today }) {
    const res = await fetch(API, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Codeforces answered ${res.status}`);
    const body = await res.json();
    if (body?.status !== 'OK' || !Array.isArray(body.result)) throw new Error(`Codeforces said ${body?.comment ?? 'no contest list'}`);
    return body.result.map((c) => toListing(c, today)).filter(Boolean);
  },
};

const etDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
const etTime = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);

export function toListing(c, today) {
  if (c?.phase !== 'BEFORE' || !Number.isFinite(c.startTimeSeconds) || !c.name || !Number.isInteger(c.id)) return null;
  if (!OPEN.test(c.name) || SKIP.test(c.name)) return null;
  const start = new Date(c.startTimeSeconds * 1000);
  const day = etDate(start);
  const limit = new Date(`${today}T12:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + WINDOW_DAYS);
  if (day < today || day > limit.toISOString().slice(0, 10)) return null;
  const hours = Math.round((c.durationSeconds ?? 7200) / 1800) / 2;
  const beginner = BEGINNER.test(c.name);

  return {
    id: `codeforces-${c.id}`,
    category: 'competition',
    title: c.name.trim(),
    org: 'Codeforces',
    summary: beginner
      ? `A beginner-friendly online programming contest. You get ${hours} hours to solve as many problems as you can, in Python, C++, Java or another language, and you get a rating after your first contest.`
      : `An online programming contest for students who have practiced a few contests already. You get ${hours} hours to solve problems that get harder as you go, in Python, C++, Java or another language.`,
    url: `https://codeforces.com/contests/${c.id}`,
    format: 'remote',
    reach: 'national',
    grades: [6, 7, 8, 9, 10, 11, 12, 13],
    eligibility: 'Free. Make a free Codeforces account and register on the contest page before it starts.',
    cost: 'Free',
    free: true,
    deadline: day,
    deadlineNote: `Starts ${etTime(start)} Eastern. Register before then.`,
    runs: `${etTime(start)} ET, ${hours} hours`,
    goals: ['resume', 'dream-college'],
    tags: ['coding', 'programming', 'computer science', 'math', 'competition', 'technology'],
    lastVerified: today,
  };
}
