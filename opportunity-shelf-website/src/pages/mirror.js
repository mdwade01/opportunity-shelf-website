import { VIEWS } from '../camera.js';
import { facing } from '../rig.js';
import { DAYS, GOALS, GRADES } from '../config.js';
import { store } from '../store.js';
import { setupStatus } from '../progress.js';
import { screenRect, growFrom, shrinkInto } from '../morph.js';

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` }));
const NEXT = { undefined: 'open', open: 'off', off: undefined };

export function createMirror(ctx) {
  const { stage, world, rig, cam } = ctx;
  const ui = document.getElementById('mirror-ui');
  const items = [...ui.querySelectorAll('.orbit-item')];
  const grade = document.getElementById('grade');
  const goal = document.getElementById('goal');
  const collegeWrap = document.getElementById('college-wrap');
  const college = document.getElementById('college');
  const chipsEl = document.getElementById('interest-chips');
  const interestInput = document.getElementById('interest-input');
  const daysEl = document.getElementById('days');
  const savedNote = document.getElementById('saved-note');

  grade.innerHTML = '<option value="">Pick your grade</option>' + GRADES.map((g) => `<option>${g}</option>`).join('');
  goal.innerHTML = '<option value="">Pick a goal</option>' + GOALS.map((g) => `<option value="${g.id}">${g.label}</option>`).join('');

  let savedTimer;
  function save(patch) {
    store.setPrefs(patch);
    savedNote.textContent = 'Saved on this device';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { savedNote.textContent = ''; }, 2200);
  }

  grade.addEventListener('change', () => save({ grade: grade.value }));
  goal.addEventListener('change', () => {
    collegeWrap.hidden = goal.value !== 'dream-college';
    save({ goal: goal.value });
    if (!collegeWrap.hidden) college.focus();
  });
  college.addEventListener('change', () => save({ college: college.value.trim() }));

  // ---- interests: typed, shown as removable chips ----
  function renderChips() {
    const list = store.get().prefs.interests;
    chipsEl.innerHTML = list.map((t, i) => `<span class="chip" style="--bg:#fff;--fg:var(--f-green)">${escapeHtml(t)}<button type="button" data-i="${i}" aria-label="Remove ${escapeHtml(t)}">x</button></span>`).join('');
  }
  interestInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ',') return;
    e.preventDefault();
    const val = interestInput.value.trim().replace(/,$/, '');
    const list = store.get().prefs.interests;
    if (val && !list.some((x) => x.toLowerCase() === val.toLowerCase())) save({ interests: [...list, val] });
    interestInput.value = '';
    renderChips();
  });
  chipsEl.addEventListener('click', (e) => {
    const i = e.target.dataset?.i;
    if (i === undefined) return;
    save({ interests: store.get().prefs.interests.filter((_, k) => k !== Number(i)) });
    renderChips();
    interestInput.focus();
  });

  // ---- availability: click once for a time window, twice to cross the day out ----
  function renderDays() {
    const avail = store.get().prefs.availability;
    daysEl.innerHTML = DAYS.map((d) => {
      const a = avail[d.id] ?? {};
      const st = a.state;
      const stateText = st === 'open' ? 'free, set hours' : st === 'off' ? 'not available' : 'not set';
      const windowHtml = st === 'open'
        ? `<span class="window"><select data-day="${d.id}" data-edge="from" aria-label="${d.label} from">${opts(a.from ?? 15)}</select> to <select data-day="${d.id}" data-edge="to" aria-label="${d.label} until">${opts(a.to ?? 18)}</select></span>`
        : st === 'off' ? '<span class="day-note">Busy</span>' : '';
      return `<li class="day"><button type="button" class="day-btn" data-day="${d.id}" data-state="${st ?? ''}" aria-label="${d.label}: ${stateText}">${d.short}<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 5 27 27"/><path d="M27 5 5 27"/></svg></button>${windowHtml}</li>`;
    }).join('');
  }
  daysEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.day-btn');
    if (!btn) return;
    const avail = { ...store.get().prefs.availability };
    const cur = avail[btn.dataset.day]?.state;
    const next = NEXT[cur];
    if (next) avail[btn.dataset.day] = { ...avail[btn.dataset.day], state: next };
    else delete avail[btn.dataset.day];
    save({ availability: avail });
    renderDays();
    daysEl.querySelector(`.day-btn[data-day="${btn.dataset.day}"]`).focus();
  });
  daysEl.addEventListener('change', (e) => {
    const s = e.target;
    if (!s.dataset.edge) return;
    const avail = { ...store.get().prefs.availability };
    avail[s.dataset.day] = { ...avail[s.dataset.day], [s.dataset.edge]: Number(s.value) };
    save({ availability: avail });
  });

  function fillForm() {
    const p = store.get().prefs;
    grade.value = p.grade; goal.value = p.goal; college.value = p.college;
    collegeWrap.hidden = p.goal !== 'dream-college';
    renderChips(); renderDays();
  }

  // Ease the reflection's framing so the rig's shoulders show in the mirror.
  function shiftReflection(to) {
    const u = world.mirror.material.uniforms.shiftY;
    const from = u.value; const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 600);
      u.value = from + (to - from) * (1 - (1 - k) ** 3);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // WHO ARE YOU? stretches across the whole top of the screen.
  const heading = document.getElementById('mirror-heading');
  async function fitHeading() {
    await document.fonts.load('100px "Bebas Neue"').catch(() => {});
    const span = heading.querySelector('span');
    span.style.transform = 'none';
    const size = Math.min(innerHeight * 0.2, Math.max(170, innerHeight * 0.15)); // grows on very tall monitors
    heading.style.fontSize = `${size}px`;
    // Leaves room on the right for the profile icon when someone is signed in, and on the left for the
    // home button where the two share a line (paddings set in CSS; 16px or less is just the page edge).
    const css = getComputedStyle(heading), left = parseFloat(css.paddingLeft) || 0;
    const pad = (parseFloat(css.paddingRight) || 0) + (left > 16 ? left : 0);
    const target = innerWidth - 2 * Math.max(16, innerWidth * 0.02) - pad;
    span.style.transform = `scaleX(${target / (span.offsetWidth || 1)})`;
  }
  addEventListener('resize', () => { if (!ui.hidden) fitHeading(); });

  // The button at the bottom points at whatever is still missing.
  const done = document.getElementById('mirror-done');
  function updateNext() {
    const s = setupStatus();
    if (!s.location) { done.href = '#/map'; done.textContent = 'Next: set your location'; }
    else if (!s.profile) { done.href = '#/mirror'; done.textContent = 'Pick your grade to finish'; }
    else { done.href = '#/shelf'; done.textContent = 'See my matches'; }
  }
  store.subscribe(updateNext);

  return {
    async enter() {
      fillForm();
      // Face the mirror squarely and look straight into it.
      rig.lockLook = true;
      rig.lookForward();
      const v = VIEWS.mirror;
      await Promise.all([cam.fly(v.pos, v.target), rig.walkTo(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, ...v.rig.face))]);
      ui.hidden = false;
      fitHeading();
      shiftReflection(0.12);
      updateNext();
      stage.outline.selectedObjects = [world.mirror];
      await growFrom(items, screenRect(world.mirror, stage.camera, stage.renderer.domElement), { stagger: 90 });
      stage.outline.selectedObjects = [];
      grade.focus({ preventScroll: true });
    },
    async leave() {
      rig.lockLook = false;
      shiftReflection(0);
      await shrinkInto(items, screenRect(world.mirror, stage.camera, stage.renderer.domElement));
      ui.hidden = true;
      items.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    },
  };
}

const opts = (sel) => HOURS.map((h) => `<option value="${h.value}" ${h.value === sel ? 'selected' : ''}>${h.label}</option>`).join('');
const escapeHtml = (s) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
