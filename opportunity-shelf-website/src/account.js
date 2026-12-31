// Log in / Sign up panel. It grows out of the button and shrinks back into it.
// Accounts run on Clerk when VITE_CLERK_PUBLISHABLE_KEY is set (see README); without a key the
// site keeps everything on the device and the form says accounts aren't switched on.
// Clerk's code loads only when someone opens Log in / Sign up, comes back from Google, or was
// already signed in on this device (Privacy Policy, "Cookies and storage"). Signed-out visitors never load it.
// Accounts are 13+ only: a neutral birth month/year question, asked before any account step,
// Google included. The birth month and year are never sent or stored; only "confirmed 13+" is.
import { store } from './store.js';
import { CATEGORIES } from './config.js';
import { loadOpportunities } from './opportunities.js';
import { primeMusic, startOnboarding } from './onboarding.js';
import { NUMBERS_ONLY, PASSWORD_RULES, errorField, explainErrors, passwordNote, passwordProblem, usernameProblem } from './password.js';
import './password.css';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.7,0,.2,1)';
const KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '';
const AGE_BLOCK = 'open-shelf:age-block'; // localStorage: until when (ms) this device's account forms stay closed after an under-13 answer
const AGE_BLOCK_DAYS = 30; // the block lifts on its own, so a wrong year or a birthday this month isn't permanent
const AGE_OK = 'open-shelf:age-ok'; // sessionStorage: '1' once the age question was passed in this tab (no birth date kept)
const SIGNED_IN = 'open-shelf:signed-in'; // localStorage: '1' while an account is signed in here, so Clerk loads on the next visit
const TERMS_VERSION = '2026-12-17'; // the Effective date at the top of public/legal.html
const GOOGLE_RETURN = 'open-shelf:google'; // sessionStorage: what to finish after Google sends the person back
const AVATAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.6" r="4.4" fill="#FF7A1F"/><path d="M3.6 21.4c0-4.9 3.8-8.1 8.4-8.1s8.4 3.2 8.4 8.1z" fill="#FF7A1F"/></svg>';
const LIST_EMPTY = { saved: 'Nothing saved yet.', progress: 'Nothing marked applied yet.' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const COPY = {
  login: { title: 'Welcome back', sub: 'Log into your Opportunity Shelf account', submit: 'Log in', pitch: 'sign up to keep track of your saved opportunities and preferences', other: 'Sign up' },
  signup: { title: 'Make an account', sub: 'Save your opportunities and preferences', submit: 'Sign up', pitch: 'already have an account?', other: 'Log in' },
  verify: { title: 'Check your email', sub: 'We sent you a 6-digit code', submit: 'Confirm', pitch: 'wrong email?', other: 'Start over' },
  'login-code': { title: 'Check your email', sub: 'New device, so we sent a 6-digit code', submit: 'Confirm', pitch: 'wrong account?', other: 'Start over' },
  'reset-request': { title: 'Reset password', sub: 'We’ll email you a code', submit: 'Send code', pitch: 'remembered it?', other: 'Log in' },
  google: { title: 'Almost done', sub: 'Finish your account to use Google', submit: 'Finish', pitch: 'rather use your email?', other: 'Log in' },
  'google-age': { title: 'Continue with Google', sub: 'First, your birth month and year', submit: 'Continue with Google', pitch: 'rather use your email?', other: 'Log in' },
  reset: { title: 'New password', sub: 'Enter the code and a new password', submit: 'Save password', pitch: 'remembered it?', other: 'Log in' },
  account: { title: 'Your account', sub: '', submit: '', pitch: '', other: '' },
};

// Age in whole years, counted from the end of the birth month (rounds toward younger, so an under-13 never gets through).
function ageFrom(month, year) {
  const now = new Date();
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 <= month) age -= 1;
  return age;
}

// Storage helpers that never throw (private mode, blocked storage).
const read = (area, key) => { try { return area.getItem(key); } catch { return null; } };
const write = (area, key, value) => { try { if (value === null) area.removeItem(key); else area.setItem(key, value); } catch { /* storage unavailable */ } };

// True while an under-13 answer on this device is still recent. Older builds stored '1' with no date:
// those start a fresh 30-day block from now.
function ageBlocked() {
  const v = read(localStorage, AGE_BLOCK);
  if (!v) return false;
  const until = Number(v);
  if (v === '1' || !Number.isFinite(until)) { blockAge(); return true; }
  if (until > Date.now()) return true;
  write(localStorage, AGE_BLOCK, null);
  return false;
}
const blockAge = () => write(localStorage, AGE_BLOCK, String(Date.now() + AGE_BLOCK_DAYS * 86_400_000));

// Someone was signed in here before: Clerk's own "signed in" cookie, or our flag from last time.
function hadSession() {
  if (read(localStorage, SIGNED_IN) === '1') return true;
  const m = document.cookie.match(/(?:^|;\s*)__client_uat(?:_[^=]*)?=([^;]*)/);
  return Boolean(m && m[1] && m[1] !== '0');
}

const clerkError = explainErrors;

export function setupAccount() {
  const $ = (id) => document.getElementById(id);
  const btn = $('account-btn');
  const panel = $('account-panel');
  const form = $('account-form');
  const msg = $('account-msg');
  const email = $('acc-email'), pass = $('acc-pass'), code = $('acc-code');
  const month = $('acc-month'), year = $('acc-year'), agree = $('acc-agree'), username = $('acc-username');
  const bubble = $('welcome-bubble'), bubbleText = $('welcome-text');
  let justSignedIn = false; // set by this form, so a restored session doesn't get the welcome
  let justSignedUp = false; // a brand-new account: also gets the welcome music and the cursor tip
  let busy = null;
  let clerk = null; // loaded lazily (see the note at the top)
  let clerkP = null;
  let previewing = false; // tests: a stand-in user, and Clerk never loads
  let pending = null; // the sign-up or reset in progress
  let ageConfirmed = false; // in-memory backup if sessionStorage is blocked
  let googleBusy = false;
  const isAgeOk = () => ageConfirmed || read(sessionStorage, AGE_OK) === '1';

  MONTHS.forEach((m, i) => month.add(new Option(m, String(i + 1))));
  const thisYear = new Date().getFullYear();
  for (let y = thisYear; y >= thisYear - 100; y--) year.add(new Option(String(y), String(y)));

  // The live checklist under a new password: each rule ticks off while typing.
  const rules = $('acc-rules');
  function showRules() {
    rules.replaceChildren(...PASSWORD_RULES.map((r) => {
      const ok = r.ok(pass.value);
      const li = document.createElement('li');
      li.className = ok ? 'is-ok' : '';
      li.dataset.rule = r.id;
      const text = document.createElement('span');
      text.textContent = r.label;
      const state = document.createElement('span');
      state.className = 'sr';
      state.textContent = ok ? ' (done)' : ' (still needed)';
      text.append(state);
      li.append(text);
      return li;
    }));
  }
  // A box that needs something gets a red outline. The reason is read out by screen readers, and only shows as a
  // note under the box when nothing else on the form explains it (a taken username, for example).
  const notes = new Map([email, username, pass, month, year, agree].map((el) => [el, null]));
  for (const [el, after] of [[email, email], [username, $('acc-username-hint')], [pass, rules], [month, month.parentElement], [agree, agree.closest('label')]]) {
    const p = document.createElement('p');
    p.className = 'acc-note';
    p.id = `${el.id}-note`;
    p.hidden = true;
    after.after(p);
    notes.set(el, p);
  }
  notes.set(year, notes.get(month)); // one note for the month and year together
  function note(el, text, show = false) {
    const p = notes.get(el);
    p.textContent = text;
    p.hidden = !text;
    p.classList.toggle('is-quiet', !show);
    const ids = (el.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== p.id);
    if (text) ids.push(p.id);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
    if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    if (text && p === notes.get(month)) [month, year].forEach((s) => { if (!s.value) s.setAttribute('aria-invalid', 'true'); });
  }
  const clearNotes = () => notes.forEach((p, el) => note(el, ''));
  let listing = false; // the notes are up after a try at signing up, so each goes away as its box is fixed
  form.addEventListener('input', (e) => {
    if (e.target === pass) showRules();
    if (listing) showTodo(panel.dataset.mode); else if (notes.has(e.target)) note(e.target, '');
  });
  form.addEventListener('reset', () => { listing = false; setTimeout(showRules); }); // the boxes empty just after this event
  // Sign up and New password: everything that needs fixing, all at once. Returns the first box to fix, if any.
  function showTodo(mode) {
    const signup = mode === 'signup';
    const problem = passwordProblem(pass.value, signup ? { email: email.value, username: username.value } : {});
    const name = signup ? usernameProblem(username.value) : '';
    const todo = [
      signup && !email.value.trim() && ['Enter your email address.', email],
      signup && email.value.trim() && !email.checkValidity() && ['Enter a full email address, like name@example.com.', email],
      name && [name, username],
      problem && [problem, pass],
      signup && (!month.value || !year.value) && ['Choose your birth month and year.', month.value ? year : month],
      signup && !agree.checked && ['Check the box to agree to the Terms and Privacy.', agree],
    ].filter(Boolean);
    rules.classList.toggle('is-checked', Boolean(problem));
    clearNotes();
    msg.textContent = '';
    // The checklist already shows which password rules are missing; its note only adds what the checklist can't.
    todo.forEach(([text, el]) => (el === pass ? note(el, passwordNote(pass.value, text), true) : note(el, text, text === NUMBERS_ONLY)));
    if (problem) pass.setAttribute('aria-invalid', 'true');
    listing = todo.length > 0;
    return todo[0]?.[1];
  }
  function newPasswordPasses(mode) {
    const first = showTodo(mode);
    first?.focus();
    return !first;
  }

  function setMode(mode) {
    const c = COPY[mode];
    panel.dataset.mode = mode;
    panel.querySelectorAll('[data-modes]').forEach((el) => { el.hidden = !el.dataset.modes.split(' ').includes(mode); });
    // Back from Google with the age question already passed in this tab: don't ask it again.
    if (mode === 'google' && isAgeOk()) panel.querySelector('.acc-birth').hidden = true;
    $('account-title').textContent = c.title;
    $('account-sub').textContent = c.sub;
    $('account-sub').hidden = !c.sub;
    $('account-submit').textContent = c.submit;
    $('account-pitch').textContent = c.pitch;
    $('account-switch').textContent = c.other;
    $('acc-pass-label').textContent = mode === 'reset' ? 'New password' : 'Password';
    if (['signup', 'reset'].includes(mode)) pass.setAttribute('aria-describedby', 'acc-rules'); else pass.removeAttribute('aria-describedby');
    clearNotes();
    rules.classList.remove('is-checked');
    listing = false;
    showRules();
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    msg.textContent = '';
  }

  // ---------- Clerk ----------
  function getClerk() {
    if (previewing) return Promise.resolve(clerk);
    if (!KEY) return Promise.resolve(null);
    clerkP ??= loadClerk().catch((err) => { clerkP = null; throw err; });
    return clerkP;
  }
  async function loadClerk() {
    const { Clerk } = await import('@clerk/clerk-js');
    const c = new Clerk(KEY);
    await c.load();
    if (previewing) return clerk; // a test swapped in a stand-in while Clerk was loading
    clerk = c;
    clerk.addListener(({ user }) => {
      write(localStorage, SIGNED_IN, user ? '1' : null);
      if (user) { ageConfirmed = false; write(sessionStorage, AGE_OK, null); } // the next person to sign up in this tab gets the age question
      if (user) linkStore(user); else if (linkedId) unlink();
      renderButton();
      if (user && justSignedIn) {
        const isNew = justSignedUp;
        justSignedIn = justSignedUp = false;
        close({ refocus: false }).then(() => {
          const done = welcome(displayName(user));
          if (isNew) startOnboarding(done);
        });
      }
    });
    return clerk;
  }

  // Signed in: what's saved with the account and what's saved on this device are merged (store.merge:
  // the further-along status of each opportunity wins, the account's answers win where both have one),
  // and from then on every change is sent to the account 0.8 s after it's made.
  // What leaves the device: prefs (ZIP, distance, grade, goal, college, interests, days) and the tracker,
  // in the account's unsafeMetadata.openShelf (see public/legal.html, "If you have an account").
  let unsub = null, saveTimer = null, linkedId = null, syncError = '';
  const SYNC_FAILED = 'Couldn’t save your latest changes to your account. They’re still on this device, and we’ll try again with your next change.';
  function linkStore(user) {
    if (linkedId === user.id) return;
    linkedId = user.id;
    const saved = user.unsafeMetadata?.openShelf;
    const changed = saved && (saved.prefs || saved.tracker) ? store.merge(saved) : !store.isEmpty();
    if (changed) pushToAccount();
    unsub?.();
    unsub = store.subscribe(() => { clearTimeout(saveTimer); saveTimer = setTimeout(pushToAccount, 800); });
  }
  async function pushToAccount() {
    saveTimer = null;
    const user = clerk?.user;
    if (!user || !linkedId) return;
    const { prefs, tracker } = store.get();
    try {
      await user.update({ unsafeMetadata: { ...user.unsafeMetadata, openShelf: { prefs, tracker, savedAt: new Date().toISOString() } } });
      if (syncError) { syncError = ''; if (panel.dataset.mode === 'account' && msg.textContent === SYNC_FAILED) msg.textContent = ''; }
    } catch (err) {
      console.warn('Could not save to account', err);
      syncError = SYNC_FAILED;
      if (!panel.hidden && panel.dataset.mode === 'account') msg.textContent = SYNC_FAILED;
    }
  }
  // Sends a change that's still waiting (the tab is closing, or the person is signing out).
  function flush() {
    if (!saveTimer) return Promise.resolve();
    clearTimeout(saveTimer);
    return pushToAccount();
  }
  addEventListener('pagehide', () => { flush(); });
  function unlink() { unsub?.(); unsub = null; linkedId = null; clearTimeout(saveTimer); saveTimer = null; }

  const displayName = (user) => user.username || (user.primaryEmailAddress?.emailAddress || '').split('@')[0] || 'friend';

  function renderButton() {
    const signedIn = Boolean(clerk?.user);
    btn.classList.toggle('is-avatar', signedIn);
    btn.innerHTML = signedIn ? AVATAR : '<span>Log in /</span> <span>Sign up</span>';
    if (signedIn) btn.setAttribute('aria-label', 'Your account'); else btn.removeAttribute('aria-label');
    document.body.classList.toggle('signed-in', signedIn);
    document.querySelectorAll('[data-device-note]').forEach((el) => { el.hidden = signedIn; });
    dispatchEvent(new Event('resize')); // the mirror heading makes room for the profile icon
    if (!panel.hidden && signedIn && !justSignedIn) showAccount();
  }
  function showAccount() {
    setMode('account');
    $('account-username').textContent = displayName(clerk.user);
    $('account-email').textContent = clerk.user.primaryEmailAddress?.emailAddress || '';
    if (syncError) msg.textContent = syncError;
    showList(null);
  }

  // Saved / Applied: the opportunities in each tracker state (stored as saved / progress).
  const list = $('acc-list');
  async function showList(status) {
    panel.querySelectorAll('.acc-lists button').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.list === status)));
    list.hidden = !status;
    if (!status) return;
    const ids = Object.entries(store.get().tracker).filter(([, s]) => s === status).map(([id]) => id);
    if (!ids.length) { list.innerHTML = `<li class="acc-empty">${LIST_EMPTY[status]}</li>`; return; }
    const byId = new Map(((await loadOpportunities().catch(() => null))?.listings ?? []).map((l) => [l.id, l]));
    list.innerHTML = ids.map((id) => {
      const l = byId.get(id);
      const c = CATEGORIES.find((x) => x.id === (l?.category ?? id.split('-')[0]));
      if (!l) return `<li>${c ? `${c.label}: ` : ''}a listing that has closed or left the shelf</li>`;
      return `<li><a href="#/shelf/${l.category}">${c.label}: ${escapeHtml(l.title)}</a>, ${escapeHtml(l.org)}</li>`;
    }).join('');
  }
  panel.querySelectorAll('.acc-lists button').forEach((b) => b.addEventListener('click', () => {
    showList(b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.list);
  }));

  // "Welcome, NAME!" typed into the speech bubble, held long enough to read, then slid off screen.
  let welcomeRun = 0;
  async function welcome(name) {
    const run = ++welcomeRun;
    const text = `Welcome,\n${name}!`;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    bubble.getAnimations().forEach((a) => a.cancel());
    bubble.hidden = false;
    if (reducedMotion()) {
      bubbleText.textContent = text;
      await wait(4500);
    } else {
      bubbleText.textContent = '';
      await bubble.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1.2)' }).finished;
      for (let i = 1; i <= text.length; i++) {
        if (run !== welcomeRun) return;
        bubbleText.textContent = text.slice(0, i);
        await wait(text[i - 1] === ',' ? 260 : 85);
      }
      await wait(3000);
    }
    if (run !== welcomeRun) return;
    await bubble.animate(reducedMotion() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none', opacity: 1 }, { transform: 'translateX(140%)', opacity: 0 }],
      { duration: reducedMotion() ? 300 : 700, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }).finished;
    if (run !== welcomeRun) return;
    bubble.hidden = true;
    bubble.getAnimations().forEach((a) => a.cancel());
  }

  // ---------- open / close animation ----------
  // Opens below the OPPORTUNITY SHELF title (whose size follows the window), never over it.
  function place() {
    panel.style.top = '';
    panel.style.maxHeight = '';
    if (innerWidth <= 760) return;
    const underButton = btn.getBoundingClientRect().bottom + 10;
    let below = underButton;
    // On the home page it opens below the title (whose size follows the window), never over it.
    if (document.body.dataset.page === 'home') {
      const range = document.createRange(); range.selectNodeContents($('site-title'));
      // The text box runs a little below the letters, so tuck the panel up into that space.
      const t = range.getBoundingClientRect();
      below = Math.max(t.bottom - t.height * 0.1, underButton);
    }
    panel.style.top = `${Math.round(Math.max(below, panel.getBoundingClientRect().top))}px`;
    panel.style.maxHeight = `${innerHeight - parseFloat(panel.style.top) - 12}px`;
  }
  // The starting shape: the panel moved up onto the button and clipped to the button's size,
  // so it looks like the pill itself stretches into the panel.
  function fromButton() {
    const b = btn.getBoundingClientRect(), p = panel.getBoundingClientRect();
    const px = (v) => `${Math.max(0, v).toFixed(1)}px`;
    return {
      transform: `translate(${(b.right - p.right).toFixed(1)}px, ${(b.top - p.top).toFixed(1)}px)`,
      clipPath: `inset(0px 0px ${px(p.height - b.height)} ${px(p.width - b.width)} round ${(b.height / 2).toFixed(1)}px)`,
    };
  }
  const full = () => ({ transform: 'none', clipPath: `inset(0px 0px 0px 0px round ${getComputedStyle(panel).borderTopLeftRadius})` });

  async function open(mode = 'login') {
    if (!panel.hidden || busy) return;
    bubble.hidden = true;
    if (clerk?.user) showAccount(); else setMode(['signup', 'google'].includes(mode) ? mode : 'login');
    panel.hidden = false;
    place();
    btn.setAttribute('aria-expanded', 'true');
    if (reducedMotion()) {
      busy = panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }).finished;
    } else {
      // The orange shape stretches from the pill to the full panel; the contents rise in just behind it.
      busy = panel.animate([fromButton(), full()], { duration: 600, easing: EASE }).finished;
      [...panel.children].forEach((el, i) => el.animate(
        [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 0, offset: 0.35 }, { opacity: 1, transform: 'none' }],
        { duration: 620, delay: i * 35, easing: 'ease-out', fill: 'backwards' },
      ));
    }
    await busy; busy = null;
    ({ account: $('account-logout'), google: username, 'google-age': month }[panel.dataset.mode] || email).focus({ preventScroll: true });
    // Opening Log in / Sign up is the first moment Clerk loads for a signed-out visitor; it warms up while they type.
    if (KEY && !clerk) getClerk().then(renderButton).catch((err) => console.warn('Accounts unavailable', err));
  }

  async function close({ refocus = true } = {}) {
    if (panel.hidden || busy) return;
    btn.setAttribute('aria-expanded', 'false');
    if (reducedMotion()) {
      busy = panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }).finished;
    } else {
      [...panel.children].forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }));
      busy = panel.animate([full(), fromButton()], { duration: 440, easing: EASE, fill: 'forwards' }).finished;
    }
    await busy; busy = null;
    panel.hidden = true;
    panel.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    form.reset(); pending = null;
    if (refocus) btn.focus({ preventScroll: true });
  }

  // ---------- actions ----------
  // Sign-up problems with one box go under that box; everything else goes under the button.
  const say = (text, focusEl, show = text === NUMBERS_ONLY) => {
    const beside = notes.has(focusEl) && ['signup', 'google', 'google-age', 'reset'].includes(panel.dataset.mode);
    clearNotes();
    msg.textContent = beside ? '' : text;
    if (beside) note(focusEl, text, show);
    focusEl?.focus();
  };
  const notOn = () => say('Accounts aren’t switched on yet. Your saved opportunities stay on this device for now.');
  const signupMeta = () => ({ ageConfirmed13: true, termsVersion: TERMS_VERSION, agreedAt: new Date().toISOString() });

  const UNDER_13 = 'Accounts are for people 13 and older. You can still use everything on Opportunity Shelf without one, and your answers stay saved on this device.';
  const blockedMsg = () => say('Accounts are for people 13 and older. You can still use everything on Opportunity Shelf without one.');

  // The age question on its own: true when 13 or older. An under-13 answer closes the account forms on
  // this device for 30 days; nothing about the person is sent or kept, not even the month and year.
  function ageCheckPasses() {
    if (ageBlocked()) { blockedMsg(); return false; }
    if (panel.dataset.mode === 'google' && isAgeOk()) return true; // answered before going to Google
    if (!month.value || !year.value) { say('Choose your birth month and year.', month.value ? year : month, panel.dataset.mode === 'google-age'); return false; }
    if (ageFrom(Number(month.value), Number(year.value)) < 13) {
      blockAge();
      ageConfirmed = false;
      write(sessionStorage, AGE_OK, null);
      form.reset();
      say(UNDER_13);
      return false;
    }
    ageConfirmed = true;
    write(sessionStorage, AGE_OK, '1');
    return true;
  }

  // The sign-up questions (also asked when someone new arrives from Google). Returns false and says what to fix.
  function signupChecksPass() {
    if (ageBlocked()) { blockedMsg(); return false; }
    const nameProblem = usernameProblem(username.value);
    if (nameProblem) { say(nameProblem, username); return false; }
    if (!ageCheckPasses()) return false;
    if (!agree.checked) { say('Check the box to agree to the Terms and Privacy.', agree); return false; }
    return true;
  }

  // ---------- Google ----------
  // Nobody reaches Google (or Clerk) before the age question. From either Log in or Sign up:
  // answer the birth month and year once in this tab (mode 'google-age'), then go to Google.
  // Google sends the person back to this page with ?google=1, and finishGoogle() picks up from there.
  async function startGoogle({ ageVerified = false } = {}) {
    if (googleBusy) return;
    const mode = panel.dataset.mode;
    msg.textContent = '';
    if (ageBlocked()) return blockedMsg();
    if (!ageVerified && !isAgeOk()) {
      if (mode === 'signup' && month.value && year.value) {
        if (!ageCheckPasses()) return;
      } else {
        setMode('google-age');
        month.focus();
        return;
      }
    }
    const googleBtn = $('account-google');
    const submitBtn = $('account-submit');
    const prevSubmit = submitBtn.textContent;
    googleBusy = true;
    googleBtn.disabled = true;
    submitBtn.disabled = true;
    if (mode === 'google-age') submitBtn.textContent = 'Connecting to Google…';
    try {
      const c = await getClerk().catch(() => null);
      if (!c) return notOn();
      const back = `${location.origin}${location.pathname}?google=1`;
      const keepName = mode === 'signup' && !usernameProblem(username.value) && agree.checked ? username.value.trim() : '';
      write(sessionStorage, GOOGLE_RETURN, JSON.stringify(keepName ? { username: keepName } : {}));
      await c.client.signIn.authenticateWithRedirect({ strategy: 'oauth_google', redirectUrl: back, redirectUrlComplete: back });
    } catch (err) {
      say(clerkError(err, 'Couldn’t reach Google. Try again in a moment.'));
    } finally {
      googleBusy = false;
      googleBtn.disabled = false;
      submitBtn.disabled = false;
      if (panel.dataset.mode === 'google-age') submitBtn.textContent = prevSubmit;
    }
  }

  async function finishTransfer(c, name) {
    const res = await c.client.signUp.create({ transfer: true, username: name, unsafeMetadata: signupMeta() });
    if (res.status === 'complete') { justSignedIn = justSignedUp = true; await c.setActive({ session: res.createdSessionId }); return true; }
    if (res.missingFields?.length || res.unverifiedFields?.length) {
      console.warn('Google sign-up incomplete', { status: res.status, missingFields: res.missingFields, unverifiedFields: res.unverifiedFields });
    }
    return false;
  }

  async function finishGoogle() {
    const params = new URLSearchParams(location.search);
    if (!params.has('google')) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(GOOGLE_RETURN) || 'null'); sessionStorage.removeItem(GOOGLE_RETURN); } catch { /* storage unavailable */ }
    params.delete('google');
    history.replaceState(history.state, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
    const c = await getClerk().catch(() => null);
    const signIn = c?.client?.signIn;
    const signUp = c?.client?.signUp;
    if (!signIn && !signUp) return;
    try {
      if (signIn?.status === 'complete') { justSignedIn = true; await c.setActive({ session: signIn.createdSessionId }); return; }
      if (signUp?.status === 'complete') { justSignedIn = justSignedUp = true; await c.setActive({ session: signUp.createdSessionId }); return; }
      if (signIn?.firstFactorVerification?.status === 'transferable') {
        // No account uses this Google email yet. Someone who started from Sign up already answered the questions.
        if (ageBlocked()) { await dropAttempt(c); await open('login'); blockedMsg(); return; }
        if (saved?.username && isAgeOk() && await finishTransfer(c, saved.username)) return;
        await open('google');
        say(isAgeOk()
          ? 'No account uses that Google email yet. Pick a username and agree to the terms to finish.'
          : 'No account uses that Google email yet. Answer these to finish making one.');
        return;
      }
      const err = signIn?.firstFactorVerification?.error || signUp?.verifications?.externalAccount?.error;
      if (err) { await open('login'); say(err.longMessage || err.message || 'Google sign-in didn’t finish. Try again.'); return; }
      if (!c.user) { await open('login'); say('Google sign-in didn’t finish. Try again.'); }
    } catch (err) {
      await open('google');
      say(clerkError(err, 'Something went wrong. Try again in a moment.'));
    }
  }

  // An under-13 answer after Google came back: forget the half-finished Google sign-in on this browser.
  async function dropAttempt(c) {
    try { await (c ?? clerk)?.client?.destroy?.(); } catch { /* nothing to forget */ }
  }

  async function submit() {
    const mode = panel.dataset.mode;
    if (mode === 'signup') {
      // Age comes first: nobody fixes a password only to hear they're too young.
      if (ageBlocked()) return blockedMsg();
      if (month.value && year.value && ageFrom(Number(month.value), Number(year.value)) < 13) { ageCheckPasses(); return; }
      if (!newPasswordPasses(mode)) return;
    }
    if (['login', 'signup', 'reset-request'].includes(mode) && (!email.value.trim() || !email.checkValidity())) return say('Enter your email address.', email);
    if (['login', 'signup', 'reset'].includes(mode) && !pass.value) return say(mode === 'reset' ? 'Enter a new password.' : 'Enter your password.', pass);
    if (['verify', 'login-code', 'reset'].includes(mode) && !/^\d{6}$/.test(code.value.trim())) return say('Enter the 6-digit code from your email.', code);
    if (mode === 'reset' && !newPasswordPasses(mode)) return;

    if (mode === 'google-age') { if (ageCheckPasses()) await startGoogle({ ageVerified: true }); return; }
    if ((mode === 'signup' || mode === 'google') && !signupChecksPass()) {
      if (mode === 'google' && ageBlocked()) await dropAttempt();
      return;
    }

    // These clicks finish a sign-up: unlock the welcome music while the click still counts.
    if (mode === 'verify' || mode === 'google') primeMusic();
    const c = await getClerk().catch(() => null);
    if (!c) return notOn();
    const submitBtn = $('account-submit');
    submitBtn.disabled = true;
    try {
      if (mode === 'login') {
        const res = await c.client.signIn.create({ identifier: email.value.trim(), password: pass.value });
        if (res.status === 'complete') { justSignedIn = true; await c.setActive({ session: res.createdSessionId }); pass.value = ''; return; }
        if (await askLoginCode(res)) return;
        say('That didn’t finish. Try logging in again.');
      } else if (mode === 'login-code') {
        const res = await pending.attemptSecondFactor({ strategy: 'email_code', code: code.value.trim() });
        if (res.status === 'complete') { justSignedIn = true; await c.setActive({ session: res.createdSessionId }); pending = null; return; }
        say('That didn’t finish. Check the code and try again.', code);
      } else if (mode === 'signup') {
        // The birth date isn't stored: only that the person confirmed 13+ and when they agreed.
        pending = await c.client.signUp.create({
          emailAddress: email.value.trim(), password: pass.value, username: username.value.trim(),
          unsafeMetadata: signupMeta(),
        });
        await pending.prepareEmailAddressVerification({ strategy: 'email_code' });
        pass.value = '';
        setMode('verify'); code.focus();
      } else if (mode === 'verify') {
        const res = await pending.attemptEmailAddressVerification({ code: code.value.trim() });
        if (res.status === 'complete') { justSignedIn = justSignedUp = true; await c.setActive({ session: res.createdSessionId }); pending = null; return; }
        say('That didn’t finish. Check the code and try again.', code);
      } else if (mode === 'google') {
        if (await finishTransfer(c, username.value.trim())) return;
        say('That didn’t finish. Try Continue with Google again.');
      } else if (mode === 'reset-request') {
        pending = await c.client.signIn.create({ strategy: 'reset_password_email_code', identifier: email.value.trim() });
        setMode('reset'); code.focus();
      } else if (mode === 'reset') {
        const res = await pending.attemptFirstFactor({ strategy: 'reset_password_email_code', code: code.value.trim(), password: pass.value });
        if (res.status === 'complete') { justSignedIn = true; await c.setActive({ session: res.createdSessionId }); pending = null; pass.value = ''; return; }
        if (await askLoginCode(res)) return;
        setMode('login');
        say('Password saved. Log in with your new password.');
      }
    } catch (err) {
      const field = { email, username, password: pass }[errorField(err)];
      listing = false;
      say(clerkError(err, 'Something went wrong. Try again in a moment.'), field?.closest('.acc-field').hidden ? null : field, true);
    } finally {
      submitBtn.disabled = false;
    }
  }

  // Clerk's Device Trust: a right password on a device it hasn't seen also needs a code from the account's email.
  // Sends the code and shows the box for it. False when this sign-in doesn't need (or can't use) an email code.
  async function askLoginCode(res) {
    if (!['needs_client_trust', 'needs_second_factor'].includes(res.status)) return false;
    const factor = res.supportedSecondFactors?.find((f) => f.strategy === 'email_code');
    if (!factor) return false;
    await res.prepareSecondFactor({ strategy: 'email_code', emailAddressId: factor.emailAddressId });
    pending = res;
    pass.value = '';
    code.value = '';
    setMode('login-code'); code.focus();
    return true;
  }

  btn.addEventListener('click', () => (panel.hidden ? open() : close()));
  addEventListener('resize', () => { if (!panel.hidden) place(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  $('account-switch').addEventListener('click', () => {
    const mode = panel.dataset.mode;
    pending = null; form.reset();
    setMode(mode === 'login' || mode === 'verify' ? 'signup' : 'login');
  });
  $('account-reset').addEventListener('click', () => setMode('reset-request'));
  $('account-google').addEventListener('click', () => startGoogle());
  $('account-logout').addEventListener('click', async () => {
    await flush();
    unlink();
    write(localStorage, SIGNED_IN, null);
    store.clear(); // a logged-out device doesn't keep the account's answers (cleared first: signing out reloads the page)
    await clerk?.signOut();
    setMode('login');
    say('You’re logged out.');
  });
  $('account-delete').addEventListener('click', async () => {
    if (!confirm('Delete your Opportunity Shelf account? Your email, answers and saved opportunities will be removed. This can’t be undone.')) return;
    try {
      await clerk.user.delete();
      unlink();
      write(localStorage, SIGNED_IN, null);
      store.clear();
      setMode('login');
      say('Your account is deleted.');
    } catch (err) { say(clerkError(err, 'Couldn’t delete the account. Try again, or email us.')); }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });
  addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) close({ refocus: false });
  });
  addEventListener('hashchange', () => close({ refocus: false }));

  // Development-only hook so tests can show the signed-in look without a live Clerk session.
  if (import.meta.env.DEV) {
    window.__account = {
      preview(user, client, setActive) { previewing = true; clerk = { user, client, setActive, signOut: async () => {}, addListener() {} }; renderButton(); },
      welcome,
      finishGoogle,
    };
  }

  setMode('login');
  // Restore a signed-in session on load (so answers sync without opening the panel) only when someone
  // was signed in here before, or is coming back from Google. Everyone else never loads Clerk.
  // `ready` settles once we know whether someone is signed in.
  const returning = new URLSearchParams(location.search).has('google');
  const ready = KEY && (returning || hadSession())
    ? getClerk().then(renderButton).catch((err) => console.warn('Accounts unavailable', err))
    : Promise.resolve();
  if (KEY && returning) ready.then(finishGoogle);
  return { open, close, ready };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
