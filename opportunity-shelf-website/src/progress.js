import { store } from './store.js';

// The bookcase opens only after the student has set up the map and the mirror,
// so the very first list of opportunities already fits them.
export function setupStatus() {
  const p = store.get().prefs;
  return { location: Boolean(p.zip && p.radius), profile: Boolean(p.grade) };
}

export const bookcaseOpen = () => {
  const s = setupStatus();
  return s.location && s.profile;
};

const nudge = () => document.getElementById('nudge');

function render({ title, body, withSteps = true }) {
  const s = setupStatus();
  document.getElementById('nudge-title').textContent = title;
  document.getElementById('nudge-body').textContent = body;
  document.getElementById('nudge-steps').innerHTML = withSteps ? [
    { done: s.location, href: '#/map', text: 'Set your location on the map' },
    { done: s.profile, href: '#/mirror', text: 'Tell the mirror about you' },
  ].map((x) => `<li class="${x.done ? 'done' : ''}"><a href="${x.href}">${x.text}</a>${x.done ? '<span class="sr"> (done)</span>' : ''}</li>`).join('') : '';
}

export function showNudge(kind) {
  const el = nudge();
  if (kind === 'idle' && bookcaseOpen()) {
    render({ title: "You're all set", body: 'Click the bookcase to find your next opportunity.', withSteps: false });
  } else if (kind === 'idle') {
    render({ title: 'Start with the map or the mirror', body: 'Click the map to add your ZIP code, or the mirror to tell us your grade and interests. The bookcase opens once both are done.' });
  } else {
    render({ title: 'Set these up first', body: 'The bookcase shows opportunities that fit you, so it needs your location and a little about you.' });
  }
  el.dataset.kind = kind;
  // Idle help is orange; once everything is set up it turns green.
  el.dataset.tone = kind !== 'idle' ? '' : bookcaseOpen() ? 'green' : 'orange';
  el.hidden = false;
}

export function hideNudge(kind) {
  const el = nudge();
  if (!kind || el.dataset.kind === kind) el.hidden = true;
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#nudge-close') || e.target.closest('#nudge a')) hideNudge();
});
