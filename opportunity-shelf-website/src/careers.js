// "Careers to explore": careers from O*NET (public/data/careers.json, rebuilt by the daily refresh)
// that match the visitor's interests. The matching runs here in the browser; nothing is sent anywhere.

import { asset } from './config.js';
import { interestMatches } from './opportunities.js';

let careersP = null;

export function loadCareers() {
  careersP ??= fetch(asset('data/careers.json'))
    .then((r) => { if (!r.ok) throw new Error(`careers.json ${r.status}`); return r.json(); })
    .catch((err) => { careersP = null; throw err; });
  return careersP;
}

// The best few careers for these interests: a match in the title counts most, then another name
// for the job, then O*NET's keywords. Careers with a Bright Outlook come first on a tie.
export function careersFor(doc, interests, max = 6) {
  const words = (interests ?? []).map((i) => i.trim().toLowerCase()).filter((i) => i.length >= 2);
  if (!words.length || !doc?.careers?.length) return [];
  const scored = [];
  for (const c of doc.careers) {
    let score = 0;
    for (const w of words) {
      if (interestMatches(w, [], c.title.toLowerCase())) score += 6;
      else if (c.also?.some((a) => interestMatches(w, [], a.toLowerCase()))) score += 3;
      else if (c.terms?.some((t) => interestMatches(w, [], t.toLowerCase()))) score += 1;
    }
    if (score) scored.push({ c, score });
  }
  scored.sort((a, b) => b.score - a.score || Number(b.c.bright) - Number(a.c.bright) || a.c.title.localeCompare(b.c.title));
  return scored.slice(0, max).map((s) => s.c);
}

// Each career's page on My Next Move, O*NET's own site for students and job seekers.
export const careerUrl = (code) => `https://www.mynextmove.org/profile/summary/${encodeURIComponent(code)}`;
