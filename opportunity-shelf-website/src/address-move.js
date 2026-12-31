// The site moved from opportunityshelf.vercel.app to opportunityshelf.com. Browsers keep saved answers per
// address, so a plain redirect would leave them behind. This file is imported first in main.js:
// - at the old address it forwards to the same page at the new one, with this browser's saved answers
//   in the part of the link after "#" (browsers never send that part to a server);
// - at the new address it takes them out of the link, keeps them on this device, and shows the page asked for.
import { store } from './store.js';

const OLD_HOST = 'opportunityshelf.vercel.app';
const NEW_SITE = 'https://opportunityshelf.com';
const MARK = '#moved=';
const AGE_BLOCK = 'open-shelf:age-block'; // see account.js: the under-13 pause moves along too
const AGE_BLOCK_MAX = 30 * 86_400_000;
// Not an open-shelf:* key on purpose: "Clear my saved info" leaves it, so an old link can't bring cleared answers back.
const DONE = 'opportunity-shelf-moved';

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const text = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const hour = (edge, v) => (Number.isFinite(v) && v >= 0 && v <= 24 ? { [edge]: v } : {});
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// Anyone can write a link, so only the shapes the site itself saves are let in.
function clean(data) {
  const p = isObject(data?.prefs) ? data.prefs : {};
  const prefs = {
    zip: /^\d{5}$/.test(p.zip) ? String(p.zip) : '',
    radius: text(String(p.radius ?? ''), 20), grade: text(p.grade, 40), goal: text(p.goal, 40), college: text(p.college),
    interests: Array.isArray(p.interests) ? p.interests.filter((x) => typeof x === 'string' && x).slice(0, 50).map((x) => text(x)) : [],
    availability: Object.fromEntries(Object.entries(isObject(p.availability) ? p.availability : {})
      .filter(([day, a]) => /^\w{1,12}$/.test(day) && ['open', 'off'].includes(a?.state))
      .map(([day, a]) => [day, { state: a.state, ...hour('from', a.from), ...hour('to', a.to) }])),
  };
  const tracker = Object.fromEntries(Object.entries(isObject(data?.tracker) ? data.tracker : {})
    .filter(([id, status]) => /^[\w.:-]{1,200}$/.test(id) && ['saved', 'progress', 'applied'].includes(status)));
  return { prefs, tracker };
}

function forward() {
  const block = Number(get(AGE_BLOCK)) || 0;
  const carry = {};
  if (!store.isEmpty()) carry.saved = store.get();
  if (block > Date.now()) carry.ageBlock = block;
  const page = location.hash;
  const hash = Object.keys(carry).length ? MARK + encodeURIComponent(JSON.stringify({ ...carry, page })) : page;
  location.replace(NEW_SITE + location.pathname + location.search + hash);
}

function receive() {
  let data = null;
  try { data = JSON.parse(decodeURIComponent(location.hash.slice(MARK.length))); } catch { /* a cut-off link: just open the site */ }
  const page = typeof data?.page === 'string' && data.page.startsWith('#/') ? data.page : '#/';
  history.replaceState(null, '', location.pathname + location.search + page);
  if (!data || get(DONE)) return; // once per browser
  if (isObject(data.saved)) {
    const here = store.get();
    store.replace(clean(data.saved));
    store.merge(here); // answers already given at the new address win; saved opportunities are combined
  }
  const block = Number(data.ageBlock) || 0;
  if (block > Date.now() && block <= Date.now() + AGE_BLOCK_MAX && !get(AGE_BLOCK)) set(AGE_BLOCK, String(block));
  set(DONE, '1');
}

if (location.hostname === OLD_HOST) forward();
else if (location.hash.startsWith(MARK)) receive();
