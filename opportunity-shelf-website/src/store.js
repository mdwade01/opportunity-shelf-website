// Preferences and the application tracker live in localStorage only.
// Nothing leaves the browser (privacy-first onboarding from the brief).

const KEY = 'open-shelf:v1';

const empty = () => ({
  prefs: { zip: '', radius: '', grade: '', goal: '', college: '', interests: [], availability: {} },
  tracker: {}, // listingId -> 'saved' | 'progress' | 'applied'
});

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
function realOnly(tracker) {
  return Object.fromEntries(Object.entries(tracker || {}).filter(([id]) => !/-placeholder-\d+$/.test(id)));
}

let state = read();
const listeners = new Set();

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
    const c = { saved: 0, progress: 0, applied: 0 };
    Object.values(state.tracker).forEach((s) => { c[s] += 1; });
    return c;
  },
  // Swaps in a whole saved state (from a signed-in account) and saves it on this device too.
  replace(data) {
    const base = empty();
    state = { prefs: { ...base.prefs, ...(data?.prefs || {}) }, tracker: realOnly(data?.tracker) };
    write();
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
