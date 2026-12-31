// Preferences and the application tracker, saved in this browser's localStorage.
// Signed out, nothing leaves the browser. Signed in, src/account.js also keeps a copy with the
// account (Clerk unsafeMetadata.openShelf), so the same answers show up on other devices.
// public/legal.html's "Clear my saved info" button removes this key too.

const KEY = 'open-shelf:v1';

const empty = () => ({
  prefs: { zip: '', radius: '', grade: '', goal: '', college: '', interests: [], availability: {} },
  tracker: {}, // listingId -> 'saved' | 'progress' (shown as Saved / Applied)
});

// How far along each tracker status is: when two copies disagree, the further one wins.
const RANK = { saved: 1, progress: 2 };

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const data = JSON.parse(raw);
    const base = empty();
    return { prefs: { ...base.prefs, ...data.prefs }, tracker: realOnly(data.tracker) };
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
    state = { ...state, tracker }; write();
  },
  counts() {
    const c = { saved: 0, progress: 0 };
    Object.values(state.tracker).forEach((s) => { c[s] += 1; });
    return c;
  },
  // Swaps in a whole saved state (from a signed-in account) and saves it on this device too.
  replace(data) {
    const base = empty();
    state = { prefs: { ...base.prefs, ...(data?.prefs || {}) }, tracker: realOnly(data?.tracker) };
    write();
  },
  // Combines a signed-in account's copy with what's on this device. Each answer the account has wins;
  // answers only this device has are kept; each opportunity keeps its further-along status.
  // Returns true when the result differs from the account's copy (so it should be sent back).
  merge(data) {
    const base = empty();
    const theirs = { prefs: { ...base.prefs, ...(data?.prefs || {}) }, tracker: realOnly(data?.tracker) };
    const prefs = { ...theirs.prefs };
    for (const [k, v] of Object.entries(state.prefs)) {
      const unset = (x) => x === '' || x == null || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length);
      if (unset(prefs[k]) && !unset(v)) prefs[k] = v;
    }
    const tracker = { ...theirs.tracker };
    for (const [id, status] of Object.entries(state.tracker)) {
      if ((RANK[status] ?? 0) > (RANK[tracker[id]] ?? 0)) tracker[id] = status;
    }
    state = { prefs, tracker };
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
