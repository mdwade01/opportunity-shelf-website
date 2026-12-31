// Preferences and the application tracker, saved in this browser's localStorage.
// Signed out, nothing leaves the browser. Signed in, src/account.js also keeps a copy with the
// account (Clerk unsafeMetadata.openShelf), so the same answers show up on other devices.
// public/legal.html's "Clear my saved info" button removes this key too.

const KEY = 'open-shelf:v1';

const empty = () => ({
  prefs: { zip: '', radius: '', grade: '', goal: '', college: '', interests: [], availability: {} },
  tracker: {}, // listingId -> 'saved' | 'progress' (shown as Saved / Applied)
  results: {}, // listingId -> 'yes' | 'no': the answer to "Did you get in?" on an Applied listing
  details: {}, // listingId -> { title, org, category, deadline }, so a listing keeps its name after it closes
});

// How far along each tracker status is: when two copies disagree, the further one wins.
const RANK = { saved: 1, progress: 2 };

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return tidy(JSON.parse(raw));
  } catch {
    return empty();
  }
}

// Before real listings existed the shelf showed sample cards (ids like "camp-placeholder-2"); forget those.
// There used to be a third step after Applied, stored as 'applied'; it's the same thing, so it now counts as Applied.
function realOnly(tracker) {
  return Object.fromEntries(Object.entries(tracker || {}).filter(([id]) => !/-placeholder-\d+$/.test(id))
    .map(([id, status]) => [id, status === 'applied' ? 'progress' : status]));
}

// Fills in anything missing, and drops answers and names for listings that aren't on a list anymore.
function tidy(data) {
  const base = empty();
  const tracker = realOnly(data?.tracker);
  const keep = (o, ok) => Object.fromEntries(Object.entries(o || {}).filter(([id, v]) => ok(id, v)));
  return {
    prefs: { ...base.prefs, ...(data?.prefs || {}) },
    tracker,
    results: keep(data?.results, (id, v) => tracker[id] === 'progress' && (v === 'yes' || v === 'no')),
    details: keep(data?.details, (id, v) => tracker[id] && typeof v?.title === 'string'),
  };
}

// The account can hold about 8 KB in all. Names are the only big part, so they're left out first
// (saved listings before applied ones); this device keeps every name either way.
const ACCOUNT_BYTES = 6500;
const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

let state = read();
const listeners = new Set();

// Another tab changed the saved answers: pick them up here, so this tab never sends an older copy.
addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return;
  state = read();
  listeners.forEach((fn) => fn(state));
});

function write() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep in memory */ }
  listeners.forEach((fn) => fn(state));
}

export const store = {
  get: () => state,
  setPrefs(patch) { state = { ...state, prefs: { ...state.prefs, ...patch } }; write(); },
  setStatus(id, status) {
    const tracker = { ...state.tracker };
    if (status) tracker[id] = status; else delete tracker[id];
    state = tidy({ ...state, tracker }); write();
  },
  // The answer to "Did you get in?": 'yes', 'no', or nothing to ask again.
  setResult(id, result) {
    const results = { ...state.results };
    if (result) results[id] = result; else delete results[id];
    state = tidy({ ...state, results }); write();
  },
  // Keeps the names of saved and applied listings, since closed ones leave the shelf's list.
  remember(listings) {
    let changed = false;
    const details = { ...state.details };
    for (const l of listings) {
      if (!state.tracker[l.id]) continue;
      const d = { title: l.title.slice(0, 120), org: (l.org || '').slice(0, 80), category: l.category, deadline: l.deadline || '' };
      if (JSON.stringify(details[l.id]) === JSON.stringify(d)) continue;
      details[l.id] = d; changed = true;
    }
    if (changed) { state = { ...state, details }; write(); }
  },
  // What a signed-in account keeps.
  forAccount() {
    const out = { ...state, details: { ...state.details } };
    const order = Object.keys(out.details).sort((a, b) => (RANK[state.tracker[a]] ?? 0) - (RANK[state.tracker[b]] ?? 0));
    while (order.length && bytes(out) > ACCOUNT_BYTES) delete out.details[order.shift()];
    return out;
  },
  counts() {
    const c = { saved: 0, progress: 0 };
    Object.values(state.tracker).forEach((s) => { c[s] += 1; });
    return c;
  },
  // Swaps in a whole saved state (from a signed-in account) and saves it on this device too.
  replace(data) {
    state = tidy(data);
    write();
  },
  // Combines a signed-in account's copy with what's on this device. Each answer the account has wins;
  // answers only this device has are kept; each opportunity keeps its further-along status.
  // Returns true when the result differs from the account's copy (so it should be sent back).
  merge(data) {
    const theirs = tidy(data);
    const prefs = { ...theirs.prefs };
    for (const [k, v] of Object.entries(state.prefs)) {
      const unset = (x) => x === '' || x == null || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length);
      if (unset(prefs[k]) && !unset(v)) prefs[k] = v;
    }
    const tracker = { ...theirs.tracker };
    for (const [id, status] of Object.entries(state.tracker)) {
      if ((RANK[status] ?? 0) > (RANK[tracker[id]] ?? 0)) tracker[id] = status;
    }
    state = tidy({ prefs, tracker, results: { ...state.results, ...theirs.results }, details: { ...state.details, ...theirs.details } });
    write();
    return JSON.stringify(state) !== JSON.stringify(theirs);
  },
  // True when nothing has been filled in or saved yet.
  isEmpty() {
    const p = state.prefs;
    return !p.zip && !p.radius && !p.grade && !p.goal && !p.college && !p.interests.length
      && !Object.keys(p.availability).length && !Object.keys(state.tracker).length;
  },
  // Removes everything Opportunity Shelf saved on this device (Privacy Policy: "Clear my saved info").
  clear() {
    state = empty();
    try { localStorage.removeItem(KEY); } catch { /* nothing saved */ }
    listeners.forEach((fn) => fn(state));
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
