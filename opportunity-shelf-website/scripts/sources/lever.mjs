// High school roles from employers' public job boards on Lever (Postings API).
// Docs: https://github.com/lever/postings-api. Reading a board needs no key, account or payment.
//
// Like the Greenhouse feed, almost every posting is for adults, so the same high school filter
// (toListing in greenhouse.mjs) decides what goes on the shelf. To follow another employer, add the
// word after jobs.lever.co/ in its jobs link to BOARDS, with the name to show on the card.

import { toListing } from './greenhouse.mjs';

const API = 'https://api.lever.co/v0/postings';

export const BOARDS = {
  palantir: 'Palantir', zoox: 'Zoox', hermeus: 'Hermeus', wealthfront: 'Wealthfront',
};

export default {
  id: 'lever',
  name: 'Employer job boards on Lever',
  url: 'https://www.lever.co/',
  ready: () => true,
  needs: 'nothing (public job boards)',

  async fetch(_env, { today }) {
    const out = [];
    const failed = [];
    const boards = Object.keys(BOARDS);
    for (const board of boards) {
      try {
        const res = await fetch(`${API}/${board}?mode=json`, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) { failed.push(`${board} (${res.status})`); continue; }
        for (const posting of (await res.json()) ?? []) {
          const l = toListing(fromLever(posting, board), board, today);
          if (l) out.push(l);
        }
      } catch (err) {
        failed.push(`${board} (${err.name})`);
      }
      await new Promise((r) => setTimeout(r, Number(process.env.GH_DELAY ?? 300)));
    }
    if (failed.length === boards.length) throw new Error(`no boards answered: ${failed.join(', ')}`);
    if (failed.length) console.warn(`  Lever boards skipped today: ${failed.join(', ')}`);
    return out;
  },
};

// Lever's posting, reshaped into the fields toListing reads.
export function fromLever(p, board) {
  const outsideUs = p?.country && p.country !== 'US';
  const locations = p?.categories?.allLocations?.length ? p.categories.allLocations : [p?.categories?.location ?? ''];
  return {
    source: 'lever',
    id: p?.id,
    title: p?.text,
    content: `${p?.descriptionPlain ?? ''} ${p?.additionalPlain ?? ''}`,
    absolute_url: p?.hostedUrl,
    company_name: BOARDS[board] ?? board,
    // Outside the U.S. there's no place we can match, so toListing drops it.
    location: { name: outsideUs ? '' : p?.workplaceType === 'remote' ? 'Remote' : locations.join('; ') },
    offices: [],
  };
}
