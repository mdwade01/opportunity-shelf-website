import * as THREE from 'three';
import { VIEWS } from '../camera.js';
import { facing } from '../rig.js';
import { bookcaseOpen, showNudge, hideNudge } from '../progress.js';

const IDLE_MS = 25000; // the help card waits ~25 s of no hovering before it shows

// Phones (Marcus's concept, 2026-12-17): a two-line title, a speech bubble from the avatar, and the camera a little closer.
const isPhone = () => innerWidth <= 760;
// A small phone turned sideways: too short for the two-line title (responsive.css lays out the rest).
const isSideways = () => isPhone() && innerHeight <= 500 && innerWidth > innerHeight;
const BUBBLE_TEXT = 'Click on one of the boxes below to start!';
// Once the map and the mirror are done, the bubble sends them on to the bookcase (Marcus, 2026-12-17).
const BUBBLE_DONE = 'All set! Now click the bookcase to see your matches!';
const PHONE_ZOOM = 1.3;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ZONES = {
  bookcase: { route: '#/shelf', title: 'The bookcase', text: 'Pull a book to browse volunteer work, internships, camps, scholarships, certificates and competitions.' },
  map: { route: '#/map', title: 'The map', text: 'Add your ZIP code so listings are sorted by how close they are to you.' },
  mirror: { route: '#/mirror', title: 'The mirror', text: 'Tell us your grade, schedule, goals and interests so matches fit you.' },
};

// Words painted into the room, so the labels sit in 3D with everything else.
function wallLabel(text, width, { size = 92, color = '#FD3DB5' } = {}) {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 260;
  const g = c.getContext('2d');
  g.font = `400 ${size}px "Bebas Neue", sans-serif`;
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = [];
  for (const para of text.split('\n')) { // '\n' forces a line break
    let line = '';
    for (const w of para.split(' ')) {
      const test = line ? `${line} ${w}` : w;
      if (g.measureText(test).width > c.width - 80 && line) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
  }
  const ys = lines.map((_, i) => c.height / 2 + (i - (lines.length - 1) / 2) * size * 1.05);
  // A small shadow like the title's: a hard, darker copy just below, plus a soft blur.
  // Each pass is also stroked in its own color so the thin letters read solid from across the room.
  g.lineJoin = 'round';
  const paint = (style, dy) => {
    g.fillStyle = g.strokeStyle = style; g.lineWidth = size * 0.03;
    lines.forEach((l, i) => { g.strokeText(l, c.width / 2, ys[i] + dy); g.fillText(l, c.width / 2, ys[i] + dy); });
  };
  g.save();
  g.shadowColor = 'rgba(60, 4, 38, .55)'; g.shadowBlur = size * 0.25; g.shadowOffsetY = size * 0.1;
  paint('rgba(120, 8, 76, .8)', Math.round(size * 0.06));
  g.restore();
  paint(color, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * c.height / c.width),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

export function createHome(ctx) {
  const { stage, world, rig, cam } = ctx;
  const raycaster = new THREE.Raycaster();
  const tip = document.getElementById('tip');
  const links = [...document.querySelectorAll('#hotspots a')];
  let hovered = null;

  const zoneOf = new Map();
  for (const [zone, meshes] of Object.entries(world.zones)) meshes.forEach((m) => zoneOf.set(m, zone));
  const pickables = [...zoneOf.keys()];

  const shelfLabel = wallLabel('Find your next opportunity', 10.5, { size: 130 });
  shelfLabel.position.set(-7.3, 12.2, -101.5);
  shelfLabel.rotation.y = Math.PI;
  // Floats in the upper middle between the map and the mirror, turned slightly toward the mirror wall.
  const mirrorLabel = wallLabel('Help us know you better\nto find good fits', 6.3, { size: 112 });
  mirrorLabel.position.set(-7.2, 10.15, -117.55);
  mirrorLabel.rotation.y = 0.8;
  stage.scene.add(shelfLabel, mirrorLabel);
  ctx.labels = { shelf: shelfLabel, mirror: mirrorLabel }; // handy for tuning in tests
  // Each wall label only appears while its object is hovered.
  const labelFor = { bookcase: shelfLabel, map: mirrorLabel, mirror: mirrorLabel };
  let idleTimer = null;
  let onHome = false;
  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (onHome && !hovered) showNudge('idle'); }, IDLE_MS);
  };

  // OPPORTUNITY SHELF spans about three quarters of the width and sits a little below the top of the screen,
  // above "Find your next opportunity" on the bookcase wall so it never covers it.
  const masthead = document.getElementById('masthead');
  const title = document.getElementById('site-title');
  const textBox = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  // How far the masthead is slid up while it fades in, so measurements give where it ends up.
  const slid = () => new DOMMatrix(getComputedStyle(masthead).transform).m42 || 0;
  // Phones: OPPORTUNITY across the top, SHELF centred under it with Log in on its right and the sound
  // button on its left (mobile.css places those two from --title-l2). The Log in panel opens below
  // --masthead-bottom, so it never covers the title.
  function placePhoneMasthead() {
    const [top, bottom] = title.children;
    if (!bottom) return;
    title.style.fontSize = '100px';
    let size = 100 * innerWidth * 0.92 / (textBox(top).width || 1);
    title.style.fontSize = `${size}px`;
    const btn = document.getElementById('account-btn').getBoundingClientRect();
    const right = Math.min(btn.width ? btn.left : innerWidth - 98, innerWidth - 104) - 10; // SHELF's right edge may go this far
    const half = textBox(bottom).width / 2;
    if (half && innerWidth / 2 + half > right) size *= (right - innerWidth / 2) / half;
    title.style.fontSize = `${size}px`;
    markMasthead(bottom);
  }
  // Tells the CSS where Log in goes (level with `lineEl`) and where the title area ends.
  function markMasthead(lineEl) {
    const dy = slid(), line = textBox(lineEl), about = masthead.querySelector('.about-link').getBoundingClientRect();
    const root = document.documentElement.style;
    root.setProperty('--title-l2', `${Math.round(line.top + line.height / 2 - dy)}px`);
    root.setProperty('--masthead-bottom', `${Math.round(about.bottom - dy)}px`);
  }
  function placeMasthead() {
    masthead.style.paddingTop = '';
    if (isPhone() && !isSideways()) { placePhoneMasthead(); return; }
    title.style.fontSize = '100px';
    const range = document.createRange();
    range.selectNodeContents(title); // the text's own width, not the full-width heading box
    // Up to 76% of the width: as big as it can be without reaching the Log in / Sign up button in the corner.
    let room = innerWidth * 0.76;
    const btn = document.getElementById('account-btn')?.getBoundingClientRect();
    if (btn?.width) room = Math.min(room, innerWidth - 2 * (innerWidth - btn.left + 12));
    title.style.fontSize = `${Math.min(100 * room / (range.getBoundingClientRect().width || 1), innerHeight * 0.19)}px`;
    masthead.style.paddingTop = `${Math.round(Math.max(14, innerHeight * 0.04))}px`;
    if (isSideways()) markMasthead(title);
  }

  // The speech bubble types its words one letter at a time; the words still to come hold their space,
  // so the bubble keeps its size. Screen readers get the whole sentence at once (index.html).
  const bubble = document.getElementById('home-bubble');
  const bubbleText = document.getElementById('home-bubble-text');
  const bubbleSr = bubble.querySelector('.sr-only');
  let typing = null;
  function typeBubble(text) {
    clearInterval(typing);
    bubbleSr.textContent = text;
    const show = (n) => {
      const rest = document.createElement('span');
      rest.className = 'rest'; rest.textContent = text.slice(n);
      bubbleText.replaceChildren(text.slice(0, n), rest);
    };
    if (reducedMotion()) { show(text.length); return; }
    let n = 0; show(0);
    typing = setInterval(() => { show(++n); if (n >= text.length) clearInterval(typing); }, 55);
  }
  // Keeps the bubble's tail just above the avatar's head, between the title and the menu.
  const head = new THREE.Vector3(), headBox = new THREE.Box3();
  let bubbleY = null;
  function placeBubble() {
    if (!rig.parts?.head || getComputedStyle(bubble).display === 'none') return;
    headBox.setFromObject(rig.parts.head);
    headBox.getCenter(head); head.y = headBox.max.y;
    head.project(stage.camera);
    const headTop = (1 - head.y) / 2 * innerHeight;
    const h = bubble.offsetHeight;
    const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--masthead-bottom')) + 10 || 0;
    const menu = document.getElementById('hotspots').getBoundingClientRect();
    const max = (menu.height ? menu.top : innerHeight) - 12 - h;
    const y = Math.round(Math.max(min, Math.min(max, headTop - 26 - h)));
    if (y !== bubbleY) { bubbleY = y; bubble.style.transform = `translateY(${y}px)`; }
  }
  addEventListener('resize', () => { if (onHome) placeMasthead(); });
  // A font that finishes loading late changes the title's width, so size it again.
  document.fonts?.addEventListener?.('loadingdone', () => { if (onHome) placeMasthead(); });

  function highlight(zone) {
    if (zone === hovered) return;
    hovered = zone;
    stage.outline.selectedObjects = zone ? world.zones[zone] : [];
    document.body.classList.toggle('hovering', !!zone);
    links.forEach((a) => a.classList.toggle('lit', a.dataset.zone === zone));
    if (!zone) tip.hidden = true;
    else { hideNudge('idle'); clearTimeout(idleTimer); }
  }

  function onMove(e, pointerNdc) {
    if (cam.flying) return highlight(null);
    raycaster.setFromCamera(pointerNdc, stage.camera);
    const hit = raycaster.intersectObjects(pickables, false).find((h) => h.object.visible);
    const zone = hit ? zoneOf.get(hit.object) : null;
    highlight(zone);
    if (zone) {
      const locked = zone === 'bookcase' && !bookcaseOpen();
      tip.innerHTML = `<strong>${ZONES[zone].title}</strong>${locked ? 'Opens after you set up the map and the mirror.' : ZONES[zone].text}`;
      tip.hidden = false;
      const x = Math.min(e.clientX + 18, innerWidth - tip.offsetWidth - 12);
      const y = Math.min(e.clientY + 18, innerHeight - tip.offsetHeight - 12);
      tip.style.transform = `translate(${x}px, ${y}px)`;
      tip.style.left = tip.style.top = '0';
    }
  }

  links.forEach((a) => {
    const on = () => highlight(a.dataset.zone);
    a.addEventListener('mouseenter', on); a.addEventListener('focus', on);
    a.addEventListener('mouseleave', () => highlight(null)); a.addEventListener('blur', () => highlight(null));
  });

  return {
    async enter(sub, from) {
      onHome = true;
      if (from) {
        const v = VIEWS.home;
        await Promise.all([cam.fly(v.pos, v.target), rig.walkTo(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, ...v.rig.face))]);
      }
      placeMasthead();
      const ready = bookcaseOpen();
      document.body.classList.toggle('bookcase-open', ready); // phones list the bookcase once it opens
      if (isPhone()) typeBubble(ready ? BUBBLE_DONE : BUBBLE_TEXT);
      if (sub === 'locked') showNudge('gate'); else armIdle();
    },
    leave() { onHome = false; clearTimeout(idleTimer); clearInterval(typing); hideNudge(); highlight(null); },
    update(dt) {
      // On a phone held upright the camera eases in a little closer, like the concept; elsewhere it eases back.
      const cam3 = stage.camera;
      const zoom = onHome && isPhone() && innerHeight > innerWidth ? PHONE_ZOOM : 1;
      if (Math.abs(cam3.zoom - zoom) > 0.001) {
        cam3.zoom = reducedMotion() ? zoom : cam3.zoom + (zoom - cam3.zoom) * (1 - Math.exp(-dt * 4));
        if (Math.abs(cam3.zoom - zoom) < 0.002) cam3.zoom = zoom;
        cam3.updateProjectionMatrix();
      }
      if (onHome && isPhone()) placeBubble();
      for (const label of new Set(Object.values(labelFor))) {
        const want = onHome && hovered && labelFor[hovered] === label ? 1 : 0;
        const m = label.material;
        m.opacity += (want - m.opacity) * (1 - Math.exp(-dt * 10));
        label.visible = m.opacity > 0.01;
      }
    },
    onMove,
    onClick() {
      if (!hovered) { armIdle(); return; }
      if (hovered === 'bookcase' && !bookcaseOpen()) { showNudge('gate'); return; }
      location.hash = ZONES[hovered].route;
    },
  };
}
