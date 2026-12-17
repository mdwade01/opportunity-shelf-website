// Log in / Sign up panel. It grows out of the button and shrinks back into it.
// Accounts run on Clerk when VITE_CLERK_PUBLISHABLE_KEY is set (see README); without a key the
// site keeps everything on the device and the form says accounts aren't switched on.
// Accounts are 13+ only: a neutral birth month/year question, and under-13 answers are never sent.
import { store } from './store.js';
import { CATEGORIES } from './config.js';
import { loadOpportunities } from './opportunities.js';
import { primeMusic, startOnboarding } from './onboarding.js';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.7,0,.2,1)';
const KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '';
const AGE_BLOCK = 'open-shelf:age-block'; // set on this device when someone says they're under 13
const TERMS_VERSION = '2026-12-15';
const GOOGLE_RETURN = 'open-shelf:google'; // sessionStorage: what to finish after Google sends the person back
const AVATAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.6" r="4.4" fill="#FF7A1F"/><path d="M3.6 21.4c0-4.9 3.8-8.1 8.4-8.1s8.4 3.2 8.4 8.1z" fill="#FF7A1F"/></svg>';
const LIST_EMPTY = { saved: 'Nothing saved yet.', progress: 'Nothing marked applied yet.', applied: 'Nothing submitted yet.' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const COPY = {
  login: { title: 'Welcome back', sub: 'Log into your Opportunity Shelf account', submit: 'Log in', pitch: 'sign up to keep track of your saved opportunities and preferences', other: 'Sign up' },
  signup: { title: 'Make an account', sub: 'Save your opportunities and preferences', submit: 'Sign up', pitch: 'already have an account?', other: 'Log in' },
  verify: { title: 'Check your email', sub: 'We sent you a 6-digit code', submit: 'Confirm', pitch: 'wrong email?', other: 'Start over' },
  'reset-request': { title: 'Reset password', sub: 'We’ll email you a code', submit: 'Send code', pitch: 'remembered it?', other: 'Log in' },
  google: { title: 'Almost done', sub: 'Finish your account to use Google', submit: 'Finish', pitch: 'rather use your email?', other: 'Log in' },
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

const clerkError = (err, fallback) => err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || fallback;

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
  let clerk = null; // loaded lazily
  let pending = null; // the sign-up or reset in progress

  MONTHS.forEach((m, i) => month.add(new Option(m, String(i + 1))));
  const thisYear = new Date().getFullYear();
  for (let y = thisYear; y >= thisYear - 100; y--) year.add(new Option(String(y), String(y)));

  function setMode(mode) {
    const c = COPY[mode];
    panel.dataset.mode = mode;
    panel.querySelectorAll('[data-modes]').forEach((el) => { el.hidden = !el.dataset.modes.split(' ').includes(mode); });
    $('account-title').textContent = c.title;
    $('account-sub').textContent = c.sub;
    $('account-sub').hidden = !c.sub;
    $('account-submit').textContent = c.submit;
    $('account-pitch').textContent = c.pitch;
    $('account-switch').textContent = c.other;
    $('acc-pass-label').textContent = mode === 'reset' ? 'New password' : 'Password';
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    msg.textContent = '';
  }

  // ---------- Clerk ----------
  async function getClerk() {
    if (!KEY) return null;
    if (clerk) return clerk;
    const { Clerk } = await import('@clerk/clerk-js');
    const c = new Clerk(KEY);
    await c.load();
    clerk = c;
    clerk.addListener(({ user }) => {
      if (user) linkStore(user);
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

  // Signed in: the account's saved answers win; a new account takes over what was saved on this device.
  let unsub = null, saveTimer = null, linkedId = null;
  function linkStore(user) {
    if (linkedId === user.id) return;
    linkedId = user.id;
    const saved = user.unsafeMetadata?.openShelf;
    if (saved && (saved.prefs || saved.tracker)) store.replace(saved);
    else if (!store.isEmpty()) pushToAccount();
    unsub?.();
    unsub = store.subscribe(() => { clearTimeout(saveTimer); saveTimer = setTimeout(pushToAccount, 800); });
  }
  async function pushToAccount() {
    const user = clerk?.user;
    if (!user) return;
    const { prefs, tracker } = store.get();
    try {
      await user.update({ unsafeMetadata: { ...user.unsafeMetadata, openShelf: { prefs, tracker, savedAt: new Date().toISOString() } } });
    } catch (err) { console.warn('Could not save to account', err); }
  }
  function unlink() { unsub?.(); unsub = null; linkedId = null; clearTimeout(saveTimer); }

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
    showList(null);
  }

  // Saved / Applied / Submitted: the opportunities in each tracker state (stored as saved / progress / applied).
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
    ({ account: $('account-logout'), google: username }[panel.dataset.mode] || email).focus({ preventScroll: true });
    getClerk().catch((err) => console.warn('Accounts unavailable', err)); // warm up while they type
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
  const say = (text, focusEl) => { msg.textContent = text; focusEl?.focus(); };
  const notOn = () => say('Accounts aren’t switched on yet. Your saved opportunities stay on this device for now.');
  const signupMeta = () => ({ ageConfirmed13: true, termsVersion: TERMS_VERSION, agreedAt: new Date().toISOString() });

  // The sign-up questions (also asked when someone new arrives from Google). Returns false and says what to fix.
  function signupChecksPass() {
    if (localStorage.getItem(AGE_BLOCK)) { say('Accounts are for people 13 and older. You can still use everything on Opportunity Shelf without one.'); return false; }
    if (!/^[A-Za-z0-9_-]{4,24}$/.test(username.value.trim())) { say('Pick a username: 4 to 24 letters, numbers, - or _.', username); return false; }
    if (!month.value || !year.value) { say('Choose your birth month and year.', month.value ? year : month); return false; }
    if (ageFrom(Number(month.value), Number(year.value)) < 13) {
      // Nothing about this person is sent anywhere; the device remembers, so the form stays closed.
      try { localStorage.setItem(AGE_BLOCK, '1'); } catch { /* storage unavailable */ }
      form.reset();
      say('Accounts are for people 13 and older. You can still use everything on Opportunity Shelf without one, and your answers stay saved on this device.');
      return false;
    }
    if (!agree.checked) { say('Check the box to agree to the Terms and Privacy.', agree); return false; }
    return true;
  }

  // ---------- Google ----------
  // Log in: go straight to Google. Sign up: answer the sign-up questions first, then go to Google.
  // Google sends the person back to this page with ?google=1, and finishGoogle() picks up from there.
  async function startGoogle() {
    const mode = panel.dataset.mode;
    msg.textContent = '';
    if (mode === 'signup' && !signupChecksPass()) return;
    const c = await getClerk().catch(() => null);
    if (!c) return notOn();
    const back = `${location.origin}${location.pathname}?google=1`;
    try {
      sessionStorage.setItem(GOOGLE_RETURN, JSON.stringify(mode === 'signup' ? { username: username.value.trim() } : {}));
      await c.client.signIn.authenticateWithRedirect({ strategy: 'oauth_google', redirectUrl: back, redirectUrlComplete: back });
    } catch (err) { say(clerkError(err, 'Couldn’t reach Google. Try again in a moment.')); }
  }

  async function finishTransfer(c, name) {
    const res = await c.client.signUp.create({ transfer: true, username: name, unsafeMetadata: signupMeta() });
    if (res.status === 'complete') { justSignedIn = justSignedUp = true; await c.setActive({ session: res.createdSessionId }); return true; }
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
    if (!signIn) return;
    try {
      if (signIn.status === 'complete') { justSignedIn = true; await c.setActive({ session: signIn.createdSessionId }); return; }
      if (signIn.firstFactorVerification?.status === 'transferable') {
        // No account uses this Google email yet. Someone who started from Sign up already answered the questions.
        if (saved?.username && await finishTransfer(c, saved.username)) return;
        await open('google');
        say('No account uses that Google email yet. Answer these to finish making one.');
        return;
      }
      const err = signIn.firstFactorVerification?.error;
      if (err) { await open('login'); say(err.longMessage || err.message || 'Google sign-in didn’t finish. Try again.'); }
    } catch (err) {
      await open('google');
      say(clerkError(err, 'Something went wrong. Try again in a moment.'));
    }
  }

  async function submit() {
    const mode = panel.dataset.mode;
    if (['login', 'signup', 'reset-request'].includes(mode) && (!email.value.trim() || !email.checkValidity())) return say('Enter your email address.', email);
    if (['login', 'signup', 'reset'].includes(mode) && !pass.value) return say(mode === 'reset' ? 'Enter a new password.' : 'Enter your password.', pass);
    if (['verify', 'reset'].includes(mode) && !/^\d{6}$/.test(code.value.trim())) return say('Enter the 6-digit code from your email.', code);

    if ((mode === 'signup' || mode === 'google') && !signupChecksPass()) return;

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
        say('Check your email for a sign-in step, then try again.');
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
        setMode('login');
        say('Password saved. Log in with your new password.');
      }
    } catch (err) {
      say(clerkError(err, 'Something went wrong. Try again in a moment.'));
    } finally {
      submitBtn.disabled = false;
    }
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
  $('account-google').addEventListener('click', startGoogle);
  $('account-logout').addEventListener('click', async () => {
    unlink();
    store.clear(); // a logged-out device doesn't keep the account's answers (cleared first: signing out reloads the page)
    await clerk?.signOut();
    setMode('login');
    say('You’re logged out.');
  });
  $('account-delete').addEventListener('click', async () => {
    if (!confirm('Delete your Opportunity Shelf account? Your email, answers and saved opportunities will be removed. This can’t be undone.')) return;
    try {
      unlink();
      await clerk.user.delete();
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
      preview(user) { clerk = { user, signOut: async () => {}, addListener() {} }; renderButton(); },
      welcome,
    };
  }

  setMode('login');
  // Restore a signed-in session on load, so answers sync without opening the panel.
  // `ready` settles once we know whether someone is signed in (right away when accounts are off).
  const ready = KEY ? getClerk().then(renderButton).catch((err) => console.warn('Accounts unavailable', err)) : Promise.resolve();
  if (KEY) ready.then(finishGoogle);
  return { open, close, ready };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
