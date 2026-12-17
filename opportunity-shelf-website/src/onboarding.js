// First-visit onboarding for new accounts: a short burst of quiet welcome music and a speech
// bubble by the cursor that says what to do. Runs once, right after someone signs up.
// The track and its license are listed in docs/audio-credits.md.
//
// - Music: starts quiet, fades in, plays for about 30 s, then fades out. A sound button lets
//   people mute it or change the volume; muting is remembered on this device.
// - Browsers only allow sound after a click or key press, so primeMusic() runs inside the
//   Sign up / Confirm click and unlocks the player for later.
// - Bubble: follows the cursor on the room page. Any click, Escape, the close button or leaving the
//   room hides it, and it hides itself after a while. With reduced motion it sits still.

const TRACK = `${import.meta.env.BASE_URL}audio/welcome.m4a`;
const SOUND_KEY = 'open-shelf:sound'; // 'off' when someone has muted the music
const VOLUME = 0.4; // the loudest the slider goes; it starts at 35% of this (about 0.14), kept low on purpose
const PLAY_MS = 30000; // how long the music plays before fading out
const FADE_IN_MS = 1500, FADE_OUT_MS = 3000;
const TIP_MS = 15000; // how long the bubble waits before hiding itself
export const TIP_TEXT = 'Move your mouse to look around, then click the map or mirror to start!';
const TIP_TEXT_TOUCH = 'Tap the map or mirror to start!';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const noHover = () => matchMedia('(hover: none)').matches;
const muted = () => { try { return localStorage.getItem(SOUND_KEY) === 'off'; } catch { return false; } };
const remember = (off) => { try { off ? localStorage.setItem(SOUND_KEY, 'off') : localStorage.removeItem(SOUND_KEY); } catch { /* private mode */ } };

let audio = null;
let level = 0.35; // slider position, 0..1 (matches value="35" in index.html)
let fadeRaf = 0, stopTimer = 0;

function player() {
  if (!audio) {
    audio = new Audio(TRACK);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
  }
  return audio;
}

// Call inside the click that submits the sign-up, so the browser lets the music play later.
export function primeMusic() {
  if (muted()) return;
  const a = player();
  a.muted = true;
  a.play().then(() => { if (!playing) a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
}

let playing = false;
function fadeTo(target, ms) {
  cancelAnimationFrame(fadeRaf);
  const a = player(), from = a.volume, start = performance.now();
  return new Promise((done) => {
    const step = (now) => {
      const t = ms ? Math.min(1, (now - start) / ms) : 1;
      a.volume = Math.max(0, Math.min(1, from + (target - from) * t));
      if (t < 1) fadeRaf = requestAnimationFrame(step); else done();
    };
    fadeRaf = requestAnimationFrame(step);
  });
}

async function startMusic() {
  if (muted()) { showSound(false); return; }
  const a = player();
  a.currentTime = 0;
  a.volume = 0;
  a.muted = false;
  playing = true;
  try {
    await a.play();
  } catch {
    // The browser blocked it: show the button so people can start it themselves.
    playing = false;
    showSound(false);
    return;
  }
  showSound(true);
  fadeTo(VOLUME * level, FADE_IN_MS);
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => stopMusic(), PLAY_MS);
}

async function stopMusic({ fade = true } = {}) {
  clearTimeout(stopTimer);
  if (!audio || !playing) { hideSound(); return; }
  playing = false;
  await fadeTo(0, fade ? FADE_OUT_MS : 0);
  if (!playing) { audio.pause(); hideSound(); }
}

// ---------- sound button + volume slider ----------
// The round button shows what it will do: a crossed-out speaker to mute, a plain speaker to play again.
const ICON_MUTE = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 12.5h4.5l7-5.5v18l-7-5.5H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M20 13a4.5 4.5 0 0 1 0 6M23 10a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m4 5 24 23" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 12.5h4.5l7-5.5v18l-7-5.5H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M20 13a4.5 4.5 0 0 1 0 6M23 10a8.5 8.5 0 0 1 0 12M26 7a12.5 12.5 0 0 1 0 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

let sound = null;
function soundEls() {
  if (sound) return sound;
  const box = document.getElementById('sound-control');
  sound = { box, btn: box.querySelector('.sound-btn'), slider: box.querySelector('.sound-volume') };
  sound.btn.addEventListener('click', () => {
    if (playing) { remember(true); stopMusic({ fade: false }).then(() => showSound(false)); }
    else { remember(false); startMusic(); }
  });
  sound.slider.addEventListener('input', () => {
    level = Number(sound.slider.value) / 100;
    if (playing) { cancelAnimationFrame(fadeRaf); player().volume = VOLUME * level; }
  });
  return sound;
}
function showSound(on) {
  const s = soundEls();
  s.box.hidden = false;
  s.btn.innerHTML = on ? ICON_MUTE : ICON_PLAY;
  s.btn.setAttribute('aria-label', on ? 'Mute music' : 'Play music');
  s.btn.setAttribute('aria-pressed', String(!on));
}
function hideSound() {
  if (!sound) return;
  sound.box.hidden = true;
}

// ---------- the cursor speech bubble ----------
let tipCleanup = null;
export function showCursorTip() {
  hideCursorTip();
  if (document.body.dataset.page !== 'home') return;
  const tip = document.getElementById('cursor-tip');
  const text = document.getElementById('cursor-tip-text');
  const close = document.getElementById('cursor-tip-close');
  const touch = noHover();
  text.textContent = touch ? TIP_TEXT_TOUCH : TIP_TEXT;
  tip.classList.toggle('is-fixed', touch);
  // On a phone the room is a menu at the bottom: sit just above it, pointing at the map and mirror.
  const menu = document.getElementById('hotspots')?.getBoundingClientRect();
  tip.style.bottom = touch && menu?.height > 40 ? `${Math.round(innerHeight - menu.top + 12)}px` : '';
  tip.hidden = false;

  // Start just below the middle of the screen until the mouse moves.
  let x = innerWidth / 2, y = innerHeight * 0.55, tx = x, ty = y, raf = 0;
  const place = () => {
    // Keep the whole bubble on screen.
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const left = Math.min(Math.max(8, x + 22), innerWidth - w - 8);
    const top = Math.min(Math.max(8, y + 22), innerHeight - h - 8);
    tip.style.transform = `translate(${left}px, ${top}px)`;
  };
  const follow = () => {
    x += (tx - x) * 0.25; y += (ty - y) * 0.25;
    place();
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(follow) : 0;
  };
  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    tx = e.clientX; ty = e.clientY;
    if (reducedMotion()) { x = tx; y = ty; place(); } else if (!raf) raf = requestAnimationFrame(follow);
  };
  const onDown = (e) => { if (!tip.contains(e.target)) hideCursorTip(); };
  const onKey = (e) => { if (e.key === 'Escape') hideCursorTip(); };
  const onRoute = () => hideCursorTip();
  const timer = setTimeout(hideCursorTip, TIP_MS);
  if (!touch) place();

  addEventListener('pointermove', onMove);
  addEventListener('pointerdown', onDown, true);
  addEventListener('keydown', onKey);
  addEventListener('hashchange', onRoute);
  close.onclick = hideCursorTip;
  if (!reducedMotion()) tip.animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1.2)' });

  tipCleanup = () => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerdown', onDown, true);
    removeEventListener('keydown', onKey);
    removeEventListener('hashchange', onRoute);
    tip.hidden = true;
  };
}
export function hideCursorTip() { tipCleanup?.(); tipCleanup = null; }

// Called when a brand-new account is welcomed: music now, the bubble once the welcome is done.
export function startOnboarding(welcomeDone) {
  startMusic();
  Promise.resolve(welcomeDone).then(() => showCursorTip());
}

// Development-only hook for tests.
if (import.meta.env.DEV) window.__onboarding = { startOnboarding, showCursorTip, hideCursorTip, stopMusic, get playing() { return playing; } };
