// High school roles from employers' public job boards on Ashby (Job Postings API).
// Docs: https://developers.ashbyhq.com/docs/public-job-posting-api. Reading a board needs no key, account or payment.
//
// Like the Greenhouse feed, almost every posting is for adults, so the same high school filter
// (toListing in greenhouse.mjs) decides what goes on the shelf. To follow another employer, add the
// word after jobs.ashbyhq.com/ in its jobs link to BOARDS, with the name to show on the card.

import { toListing } from './greenhouse.mjs';

const API = 'https://api.ashbyhq.com/posting-api/job-board';

export const BOARDS = {
  openai: 'OpenAI', notion: 'Notion', ramp: 'Ramp', perplexity: 'Perplexity', replit: 'Replit', linear: 'Linear',
  supabase: 'Supabase', elevenlabs: 'ElevenLabs', cohere: 'Cohere', 'the-exploration-company': 'The Exploration Company',
  magicschool: 'MagicSchool', outschool: 'Outschool', speak: 'Speak',
};

export default {
  id: 'ashby',
  name: 'Employer job boards on Ashby',
  url: 'https://www.ashbyhq.com/',
  ready: () => true,
  needs: 'nothing (public job boards)',

  async fetch(_env, { today }) {
    const out = [];
    const failed = [];
    const boards = Object.keys(BOARDS);
    for (const board of boards) {
      try {
        const res = await fetch(`${API}/${board}`, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) { failed.push(`${board} (${res.status})`); continue; }
        for (const job of (await res.json())?.jobs ?? []) {
          if (job?.isListed === false) continue;
          const l = toListing(fromAshby(job, board), board, today);
          if (l) out.push(l);
        }
      } catch (err) {
        failed.push(`${board} (${err.name})`);
      }
      await new Promise((r) => setTimeout(r, Number(process.env.GH_DELAY ?? 300)));
    }
    if (failed.length === boards.length) throw new Error(`no boards answered: ${failed.join(', ')}`);
    if (failed.length) console.warn(`  Ashby boards skipped today: ${failed.join(', ')}`);
    return out;
  },
};

// Ashby's job, reshaped into the fields toListing reads.
export function fromAshby(j, board) {
  const addresses = [j?.address, ...(j?.secondaryLocations ?? []).map((s) => s?.address)].map((a) => a?.postalAddress).filter(Boolean);
  const offices = addresses
    .filter((a) => /^(us|usa|united states)/i.test(String(a.addressCountry ?? '')) && a.addressLocality && a.addressRegion)
    .map((a) => ({ location: `${a.addressLocality}, ${a.addressRegion}, United States` }));
  const names = [j?.location, ...(j?.secondaryLocations ?? []).map((s) => s?.location)].filter(Boolean);
  return {
    source: 'ashby',
    id: j?.id,
    title: j?.title,
    content: j?.descriptionPlain ?? '',
    absolute_url: j?.jobUrl,
    company_name: BOARDS[board] ?? board,
    location: { name: j?.isRemote || j?.workplaceType === 'Remote' ? 'Remote' : names.join('; ') },
    offices,
  };
}
