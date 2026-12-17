import * as THREE from 'three';
import { VIEWS } from '../camera.js';
import { facing } from '../rig.js';
import { bookcaseOpen, showNudge, hideNudge } from '../progress.js';

const IDLE_MS = 25000; // the help card waits ~25 s of no hovering before it shows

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
  function placeMasthead() {
    title.style.fontSize = '100px';
    const range = document.createRange();
    range.selectNodeContents(title); // the text's own width, not the full-width heading box
    // Up to 76% of the width: as big as it can be without reaching the Log in / Sign up button in the corner.
    // On phones the title sits below that button (mobile.css), so it can use 90% of the width.
    let room = innerWidth * (innerWidth <= 760 ? 0.9 : 0.76);
    const btn = document.getElementById('account-btn')?.getBoundingClientRect();
    if (innerWidth > 760 && btn?.width) room = Math.min(room, innerWidth - 2 * (innerWidth - btn.left + 12));
    title.style.fontSize = `${Math.min(100 * room / (range.getBoundingClientRect().width || 1), innerHeight * 0.19)}px`;
    masthead.style.paddingTop = innerWidth <= 760 ? '' : `${Math.round(Math.max(14, innerHeight * 0.04))}px`;
  }
  addEventListener('resize', () => { if (onHome) placeMasthead(); });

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
      if (sub === 'locked') showNudge('gate'); else armIdle();
    },
    leave() { onHome = false; clearTimeout(idleTimer); hideNudge(); highlight(null); },
    update(dt) {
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
