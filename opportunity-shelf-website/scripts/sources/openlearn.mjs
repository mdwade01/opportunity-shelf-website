// Free online courses from OpenLearn, The Open University's free learning site (no key needed).
// Feed: https://www.open.edu/openlearn/rss/content (the newest 250 items: articles, videos and courses).
//
// We keep only free courses (their links end in /content-section-...) at the Introductory level.
// Each one gives a free Statement of Participation when you finish it, which is why they sit on the
// Certificates shelf. OpenLearn's text is licensed CC BY-NC-SA; we don't copy it. We keep the facts
// (title, subject, level, length, link) and write the summary ourselves, and every card credits
// The Open University and links back to the course.

const FEED = 'https://www.open.edu/openlearn/rss/content';
const MAX_COURSES = 12; // newest first, so the certificate shelf isn't flooded
const MAX_HOURS = 30;

// OpenLearn subject -> words the mirror's interests can match.
const SUBJECT_TAGS = {
  'Digital & Computing': ['computing', 'technology', 'computer science', 'coding'],
  'Education & Development': ['education', 'teaching', 'psychology'],
  'Health, Sports & Psychology': ['health', 'sports', 'psychology', 'medicine'],
  'History & The Arts': ['history', 'art', 'arts', 'music', 'writing'],
  'Languages': ['languages', 'language', 'writing'],
  'Money & Business': ['business', 'money', 'finance', 'economics'],
  'Nature & Environment': ['environment', 'nature', 'science', 'climate'],
  'Science, Maths & Technology': ['science', 'math', 'technology', 'engineering'],
  'Society, Politics & Law': ['government', 'law', 'politics', 'social studies'],
};

export default {
  id: 'openlearn',
  name: 'OpenLearn (The Open University)',
  url: 'https://www.open.edu/openlearn/',
  ready: () => true,
  needs: 'nothing (public feed)',

  async fetch(_env, { today }) {
    const res = await fetch(FEED, { headers: { Accept: 'application/rss+xml, application/xml', 'User-Agent': 'OpportunityShelf/1.0 (student listings site; +https://opportunityshelf.vercel.app)' }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`OpenLearn answered ${res.status}`);
    const xml = await res.text();
    if (!xml.includes('<item')) throw new Error('OpenLearn sent a feed with no items');
    return parseFeed(xml, today);
  },
};

export function parseFeed(xml, today) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const out = [];
  for (const item of items) {
    const l = toListing(item, today);
    if (l && !out.some((x) => x.id === l.id)) out.push(l);
    if (out.length >= MAX_COURSES) break;
  }
  return out;
}

const tag = (item, name) => [...item.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => decode(m[1]).trim());

export function toListing(item, today) {
  const title = tag(item, 'title')[0];
  const link = tag(item, 'link')[0] ?? '';
  // Free courses live at .../<course>/content-section-0 (or -overview). Articles and videos don't.
  const m = link.match(/^(https:\/\/www\.open\.edu\/openlearn\/(?:[a-z0-9-]+\/)+)content-section-[a-z0-9-]+$/);
  if (!title || !m) return null;
  const cats = tag(item, 'category');
  const level = cats.find((c) => /^(Introductory|Intermediate|Advanced)$/i.test(c)) ?? '';
  const minutes = Number(cats.find((c) => /^\d+$/.test(c)));
  const subject = cats.find((c) => c !== level && !/^\d+$/.test(c)) ?? '';
  if (!/^Introductory$/i.test(level)) return null;
  const hours = Number.isFinite(minutes) && minutes > 0 ? Math.max(1, Math.round(minutes / 60)) : null;
  if (hours && hours > MAX_HOURS) return null;

  const slug = m[1].replace(/\/$/, '').split('/').pop();
  const topic = subject ? subject.replace(/&/g, 'and').toLowerCase() : 'a new subject';
  return {
    id: `openlearn-${slug}`.slice(0, 90),
    category: 'certificate',
    title: title.replace(/\s+/g, ' '),
    org: 'The Open University (OpenLearn)',
    summary: `A free online course in ${topic} for beginners${hours ? `, about ${hours} ${hours === 1 ? 'hour' : 'hours'} of study` : ''}. Finish every section and you get a free Statement of Participation from The Open University to show on a resume.`,
    url: link,
    format: 'remote',
    reach: 'national',
    grades: [9, 10, 11, 12, 13],
    eligibility: 'Free. Make a free OpenLearn account to track your progress and get the Statement of Participation. The Open University is in the UK, so some courses use UK examples.',
    cost: 'Free',
    free: true,
    deadline: null,
    ongoing: true,
    runs: hours ? `Self-paced, about ${hours} ${hours === 1 ? 'hour' : 'hours'}` : 'Self-paced',
    goals: ['resume'],
    tags: ['online course', 'openlearn', ...(SUBJECT_TAGS[subject] ?? [])],
    lastVerified: today,
  };
}

function decode(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
