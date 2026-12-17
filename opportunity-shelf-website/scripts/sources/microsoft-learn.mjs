// Microsoft certifications from the Microsoft Learn Catalog API (free, no key needed).
// Docs: https://learn.microsoft.com/training/support/catalog-api
//
// The catalog has 150+ certifications, most of them for working IT pros. We keep a short, hand-picked
// list of beginner ones a student can study for on their own, with summaries in our own words.
// The API supplies the official title and link, and tells us when one is retired (it then drops off).
//
// Microsoft says this endpoint is "planned for deprecation" in favor of the Learn Platform API, which
// needs an app registration. If it ever stops answering, the morning refresh logs a warning and the
// rest of the shelf is untouched; the replacement would go in this file.

const API = 'https://learn.microsoft.com/api/catalog/?locale=en-us&type=certifications';

const FUNDAMENTALS = {
  grades: [9, 10, 11, 12, 13],
  cost: 'Free training; the exam has a fee',
  eligibility: 'The training is free on Microsoft Learn with a Microsoft account. Getting certified means passing a paid exam; Microsoft lists student exam discounts on its site.',
};
const OFFICE = {
  grades: [8, 9, 10, 11, 12, 13],
  cost: 'Free practice; the exam has a fee',
  eligibility: 'Exams are given through Certiport, often at schools and testing centers. Ask your school if it offers them.',
};

// uid (without "certification.") -> our summary and the interests it matches.
const PICKS = {
  'azure-fundamentals': { ...FUNDAMENTALS, summary: 'Learn what cloud computing is and how Microsoft Azure works, then take the AZ-900 exam. A common first step toward IT and cloud jobs.', tags: ['cloud', 'it', 'technology', 'computer science'] },
  'azure-ai-fundamentals': { ...FUNDAMENTALS, summary: 'Learn the basics of artificial intelligence and machine learning, and what Azure AI tools can do. No coding needed for the AI-900 exam.', tags: ['ai', 'machine learning', 'technology', 'computer science'] },
  'azure-data-fundamentals': { ...FUNDAMENTALS, summary: 'Learn how databases and data analytics work, from tables to dashboards, and prove it with the DP-900 exam.', tags: ['data', 'databases', 'technology', 'math'] },
  'security-compliance-and-identity-fundamentals': { ...FUNDAMENTALS, summary: 'Learn how companies keep accounts and data safe: passwords, sign-in, threats and privacy rules. Ends with the SC-900 exam.', tags: ['cybersecurity', 'it', 'technology', 'privacy'] },
  'power-platform-fundamentals': { ...FUNDAMENTALS, summary: 'Build simple apps, automations and dashboards without much code using Microsoft Power Platform, then take the PL-900 exam.', tags: ['apps', 'no-code', 'business', 'technology'] },
  'github-foundations': { ...FUNDAMENTALS, summary: 'Learn Git and GitHub, the tools programmers use to save and share code and work on projects together.', tags: ['coding', 'programming', 'git', 'technology', 'computer science'] },
  'mos-word-associate-m365-apps': { ...OFFICE, summary: 'Show you can build polished documents in Microsoft Word: formatting, tables, references and more.', tags: ['microsoft office', 'word', 'writing', 'business'] },
  'mos-excel-associate-m365-apps': { ...OFFICE, summary: 'Show you can organize data in Microsoft Excel with formulas, charts and tables. Useful for school projects and almost any job.', tags: ['microsoft office', 'excel', 'spreadsheets', 'math', 'business', 'data'] },
  'mos-powerpoint-associate-365-apps': { ...OFFICE, summary: 'Show you can make clear, good-looking presentations in Microsoft PowerPoint with slides, media and transitions.', tags: ['microsoft office', 'powerpoint', 'presentations', 'design', 'business'] },
};

export default {
  id: 'microsoft-learn',
  name: 'Microsoft Learn',
  url: 'https://learn.microsoft.com/credentials/',
  ready: () => true,
  needs: 'nothing (public catalog)',

  async fetch(_env, { today }) {
    const res = await fetch(API, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Microsoft Learn answered ${res.status}`);
    const certs = (await res.json())?.certifications;
    if (!Array.isArray(certs)) throw new Error('Microsoft Learn sent no certifications list');
    return certs.map((c) => toListing(c, today)).filter(Boolean);
  },
};

export function toListing(c, today) {
  const key = String(c?.uid ?? '').replace(/^certification\./, '');
  const pick = PICKS[key];
  if (!pick || !c.title || !c.url) return null;
  // Retired certifications stay in the catalog with a warning at the top of their description
  // ("This certification has been retired", "...and related exam, was retired on ..."). One that
  // "will be retired" can still be earned, so it stays until the warning changes.
  if (/\b(is|are|has been|have been|was|were) (fully )?retired\b/i.test(String(c.subtitle ?? '').replace(/<[^>]+>/g, ' '))) return null;
  const url = String(c.url);
  if (!url.startsWith('https://learn.microsoft.com/')) return null;

  return {
    id: `microsoft-learn-${key}`,
    category: 'certificate',
    title: c.title.trim(),
    org: 'Microsoft',
    summary: pick.summary,
    url,
    format: 'remote',
    reach: 'national',
    grades: pick.grades,
    eligibility: pick.eligibility,
    cost: pick.cost,
    free: false,
    deadline: null,
    ongoing: true,
    runs: 'Self-paced',
    goals: ['resume'],
    tags: ['microsoft', ...pick.tags],
    lastVerified: today,
  };
}
