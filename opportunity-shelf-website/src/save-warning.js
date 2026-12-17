// "Warning!!" popup for signed-out visitors (look from Marcus's concept, 2026-12-17).
// Signed-out visitors keep their answers and saved opportunities only in this browser (src/store.js),
// so this pops up when they open the mirror, bookcase or map, or answer a question or save an
// opportunity (whichever comes first). It's a real <dialog>: focus moves into it, Esc closes it.
// - Shows once per visit. "Sign in" opens the log-in panel; "I'll stay signed out" closes it.
// - localStorage open-shelf:save-warning = '1' turns it off on this device (tests use this).
// - Never shown while signed in, and it closes as soon as someone signs in.
import './save-warning.css';
import { store } from './store.js';

const NEVER = 'open-shelf:save-warning'; // localStorage: '1' turns it off
const SHOWN = 'open-shelf:save-warning-shown'; // sessionStorage: '1' once it was shown this visit
const PAGES = ['mirror', 'shelf', 'map'];

const signedIn = () => document.body.classList.contains('signed-in');
const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const set = (s, k) => { try { s.setItem(k, '1'); } catch { /* storage unavailable */ } };

export function setupSaveWarning({ openAccount, accountReady = Promise.resolve() }) {
  const box = document.createElement('dialog');
  box.className = 'save-warning';
  box.id = 'save-warning';
  box.setAttribute('aria-labelledby', 'save-warning-title');
  box.setAttribute('aria-describedby', 'save-warning-body');
  box.innerHTML = `
    <h2 class="save-warning-title" id="save-warning-title">Warning!!</h2>
    <p class="save-warning-body" id="save-warning-body">Because <mark>you’re not signed in</mark>, your preferences will <mark>only be saved on this device</mark> and you <mark>won’t be able to access your saved opportunities</mark> on other devices.</p>
    <div class="save-warning-actions">
      <button type="button" data-act="login">Sign in</button>
      <button type="button" data-act="later">I’ll stay signed out</button>
    </div>`;
  document.body.append(box);

  function show(reason) {
    if (box.open || signedIn() || get(localStorage, NEVER) || get(sessionStorage, SHOWN)) return;
    if (!document.getElementById('account-panel')?.hidden) return; // they're already logging in
    box.dataset.reason = reason;
    box.showModal();
    set(sessionStorage, SHOWN);
  }
  function hide() { if (box.open) box.close(); }

  box.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    hide();
    if (act === 'login') openAccount('login');
  });

  let timer = null;
  // After the account check, so a signed-in visitor whose session is still loading never sees it,
  // and after a short pause so the camera has arrived and the page is in place.
  const later = (reason, stillOk = () => true) => {
    clearTimeout(timer);
    accountReady.then(() => { clearTimeout(timer); timer = setTimeout(() => { if (stillOk()) show(reason); }, 700); });
  };

  // Opening the mirror, bookcase or map.
  let page = null;
  function onPage() {
    if (document.body.dataset.page === page) return;
    page = document.body.dataset.page;
    if (PAGES.includes(page)) later('visit', () => PAGES.includes(document.body.dataset.page));
  }
  onPage();

  // Answering a question or saving an opportunity.
  let before = store.get();
  store.subscribe((now) => {
    const prev = before; before = now;
    if (store.isEmpty()) return; // cleared (logged out or "Clear my saved info")
    const savedNew = Object.keys(now.tracker).some((id) => !prev.tracker[id]);
    const answered = JSON.stringify(now.prefs) !== JSON.stringify(prev.prefs);
    if (savedNew || answered) later(savedNew ? 'saved' : 'answers');
  });

  // Page changes; signing in closes it straight away.
  new MutationObserver(() => {
    if (signedIn()) { clearTimeout(timer); hide(); }
    onPage();
  }).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-page'] });

  return { show, hide };
}
