import * as THREE from 'three';
import { VIEWS } from '../camera.js';
import { facing } from '../rig.js';
import { RADII, asset } from '../config.js';
import { fitMap } from '../room.js';
import { store } from '../store.js';
import { setupStatus } from '../progress.js';
import { loadZips } from '../opportunities.js';
import { screenRect, growFrom, shrinkInto } from '../morph.js';

const RED = '#D62828';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createMap(ctx) {
  const { stage, world, rig, cam } = ctx;
  const ui = document.getElementById('map-ui');
  const form = document.getElementById('zip-form');
  const zipInput = document.getElementById('zip');
  const where = document.getElementById('zip-where');
  const radius = document.getElementById('radius');
  const panels = [...ui.querySelectorAll('.float-panel')];

  // On computers the ZIP box sits just left of the map board and the distance box just right of it,
  // instead of in the far corners of the screen (Marcus, 2026-12-17). Measured from the map view's own
  // framing, so it stays put while the camera zooms in on a ZIP code.
  const radiusPanel = ui.querySelector('.radius-panel');
  const roomy = matchMedia('(min-width: 761px) and (min-height: 501px)');
  function placePanels() {
    for (const el of [form, radiusPanel]) { el.style.left = el.style.top = el.style.right = el.style.bottom = ''; }
    if (!roomy.matches) return;
    const v = VIEWS.map, view = stage.camera.clone();
    view.position.set(...v.pos); view.zoom = 1; view.aspect = innerWidth / innerHeight;
    view.lookAt(new THREE.Vector3(...v.target)); view.updateProjectionMatrix(); view.updateMatrixWorld();
    const board = world.zones.map.filter((m) => !/^Part/.test(m.name)); // the map itself, not its easel legs
    const r = screenRect(board.length ? board : world.zones.map, view, stage.renderer.domElement);
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    const gap = 28, lift = innerHeight * 0.1; // the ZIP box sits a little above the map's top edge (Marcus)
    const z = form.getBoundingClientRect(), d = radiusPanel.getBoundingClientRect();
    // Very big monitors enlarge the panels with CSS zoom, which also multiplies these positions.
    const zoom = parseFloat(getComputedStyle(form).zoom) || 1, px = (v) => `${Math.round(v / zoom)}px`;
    Object.assign(form.style, {
      left: px(clamp(r.left - gap - z.width, 20, innerWidth - z.width - 20)),
      top: px(clamp(r.top - lift, 92, innerHeight - z.height - 20)),
    });
    Object.assign(radiusPanel.style, {
      left: px(clamp(r.right + gap, 20, innerWidth - d.width - 20)),
      top: px(clamp(r.bottom - d.height, 92, innerHeight - d.height - 24)),
      right: 'auto', bottom: 'auto',
    });
  }
  addEventListener('resize', () => { if (active) placePanels(); });

  const go = document.getElementById('map-go');
  function updateNext() {
    const s = setupStatus();
    if (!s.location) { go.href = '#/map'; go.textContent = 'Add your ZIP and distance'; }
    else if (!s.profile) { go.href = '#/mirror'; go.textContent = 'Next: tell us about you'; }
    else { go.href = '#/shelf'; go.textContent = 'Show opportunities near me'; }
  }
  store.subscribe(updateNext);

  radius.innerHTML = '<option value="">Pick a distance</option>' + RADII.map((r) => `<option value="${r.value}">${r.label}</option>`).join('');

  let data = null; // { zips, fit }
  let current = null; // { point, state, city, zip }
  let active = false;
  let seq = 0; // bumps on every new ZIP or radius, so an older sequence stops part-way

  // A pin at the ZIP, and the red radius circle that draws itself around it.
  const ring = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: RED, side: THREE.DoubleSide, depthTest: false, toneMapped: false });
  const band = new THREE.Mesh(new THREE.BufferGeometry(), ringMat);
  const fillMat = new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 96), fillMat);
  const pin = new THREE.Mesh(new THREE.CircleGeometry(1, 32), ringMat);
  band.renderOrder = fill.renderOrder = pin.renderOrder = 5;
  pin.scale.setScalar(0.011);
  ring.add(fill, band, pin);
  ring.visible = false;
  stage.scene.add(ring);
  const circle = { r: 0, draw: 0, drawing: false }; // draw: 0..1 of the way around

  // Rejects when the ZIP list or the state outlines can't be loaded; enter() then says so.
  async function loadData() {
    if (data) return data;
    const states = fetch(asset('data/states.json')).then((r) => { if (!r.ok) throw new Error(`states.json ${r.status}`); return r.json(); });
    const [zips, st] = await Promise.all([loadZips(), states]);
    data = { zips, fit: fitMap(world.stateMeshes, st) };
    return data;
  }
  const LOAD_FAILED = 'The map couldn’t load. Check your connection, then refresh the page to try again.';
  function showError(text) {
    where.classList.add('error');
    where.textContent = text;
  }

  // A ZIP that's rejected or erased no longer counts as "set up", so the bookcase locks again.
  function forgetZip() {
    current = null; ring.visible = false; rig.pointAt(null);
    stage.outline.selectedObjects = [];
    if (store.get().prefs.zip) store.setPrefs({ zip: '' });
  }

  function radiusUnits() {
    const v = radius.value;
    if (!v || v === 'virtual') return 0;
    return Number(v) * data.fit.unitsPerMile;
  }

  function placeRing() {
    if (!current) { ring.visible = false; return; }
    ring.position.copy(current.point).addScaledVector(data.fit.normal, 0.12);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), data.fit.normal);
    ring.visible = true;
  }

  // Rebuild the circle's stroke for how far round it has been drawn.
  function shapeCircle() {
    const { r, draw } = circle;
    band.visible = fill.visible = r > 0 && draw > 0;
    if (!band.visible) return;
    const stroke = Math.max(0.006, r * 0.07); // stays readable at any radius
    band.geometry.dispose();
    band.geometry = new THREE.RingGeometry(1 - stroke / r, 1, 128, 1, Math.PI / 2, Math.PI * 2 * draw);
    band.scale.setScalar(r);
    fill.scale.setScalar(r);
    fillMat.opacity = 0.16 * draw;
  }

  // Camera in front of the board, `dist` away from a point on it, looking straight at it.
  function flyToBoard(point, dist, duration = 1.1) {
    const pos = point.clone().addScaledVector(data.fit.normal, dist).add(new THREE.Vector3(0, dist * 0.12, 0));
    return cam.fly(pos.toArray(), point.toArray(), duration);
  }

  // Step 1 (ZIP): the rig turns and points at the state with its right arm, then the camera
  // zooms in on that state.
  async function showState(id) {
    const p = current.point, v = VIEWS.map;
    rig.pointAt(p);
    rig.lookAt(p);
    await rig.walkTo(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, p.x, p.z), 0.5);
    if (id !== seq || !active) return;
    if (!reducedMotion()) await wait(550); // let the point land before the camera moves
    if (id !== seq || !active) return;
    const mesh = world.stateMeshes[current.state];
    const box = mesh ? new THREE.Box3().setFromObject(mesh) : null;
    const size = box ? Math.max(box.max.y - box.min.y, box.max.z - box.min.z) : 1;
    const centre = box ? box.getCenter(new THREE.Vector3()) : p.clone();
    await flyToBoard(centre, THREE.MathUtils.clamp(size * 1.35, 1.1, 3.2));
  }

  // Step 2 (radius): settle closer on the pin, then draw the circle around it.
  async function drawCircle(id) {
    circle.r = radiusUnits();
    circle.draw = 0; circle.drawing = false;
    shapeCircle();
    if (!circle.r) return;
    // Wide circles (up to 150 miles) pull the camera back so the whole ring stays on screen.
    await flyToBoard(current.point, THREE.MathUtils.clamp(circle.r * 13, 0.75, 2.2), 0.9);
    if (id !== seq || !active) return;
    if (reducedMotion()) { circle.draw = 1; shapeCircle(); return; }
    circle.drawing = true;
  }

  function describe() {
    if (!current) return;
    const v = radius.value;
    const r = RADII.find((x) => x.value === v);
    where.classList.remove('error');
    where.textContent = !v ? `${current.city}, ${current.state}. Now pick how far you can travel.`
      : v === 'virtual' ? `${current.city}, ${current.state}. Showing virtual opportunities only.`
      : `${current.city}, ${current.state}. Showing opportunities within ${r.label}.`;
  }

  async function applyZip(zip) {
    const id = ++seq;
    try { await loadData(); } catch { showError(LOAD_FAILED); return; }
    if (id !== seq) return;
    const hit = data.zips[zip];
    if (!hit) {
      forgetZip();
      zipInput.setAttribute('aria-invalid', 'true');
      where.classList.add('error');
      where.textContent = `We couldn't find ${zip}. Check the number and try again.`;
      return;
    }
    const [u, v, state, city] = hit;
    zipInput.removeAttribute('aria-invalid');
    current = { point: data.fit.toWorld(u, v), state, city, zip };
    store.setPrefs({ zip });
    describe();
    circle.r = 0; circle.draw = 0; shapeCircle();
    placeRing();
    const stateMesh = world.stateMeshes[state];
    stage.outline.selectedObjects = stateMesh ? [stateMesh] : [];
    if (!active) return;
    await showState(id);
    if (id === seq && active && radius.value) await drawCircle(id);
  }

  zipInput.addEventListener('input', () => {
    zipInput.value = zipInput.value.replace(/\D/g, '').slice(0, 5);
    if (zipInput.value.length === 5) applyZip(zipInput.value);
    else {
      seq += 1; // a ZIP still loading no longer applies
      if (current || store.get().prefs.zip) forgetZip();
      zipInput.removeAttribute('aria-invalid'); where.classList.remove('error'); where.textContent = '';
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (zipInput.value.length !== 5) {
      zipInput.setAttribute('aria-invalid', 'true');
      where.classList.add('error');
      where.textContent = 'Enter a 5-digit ZIP, like 28214.';
    }
  });
  radius.addEventListener('change', () => {
    store.setPrefs({ radius: radius.value });
    if (!current) return;
    describe();
    drawCircle(++seq);
  });

  return {
    async enter() {
      active = true;
      const p = store.get().prefs;
      zipInput.value = p.zip; radius.value = p.radius;
      const v = VIEWS.map;
      const loading = loadData().then(() => true, (err) => { console.warn(err); return false; });
      await Promise.all([cam.fly(v.pos, v.target), rig.walkTo(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, ...v.rig.face))]);
      const loaded = await loading;
      ui.hidden = false;
      updateNext();
      placePanels();
      const mapMeshes = world.zones.map;
      await growFrom(panels, screenRect(mapMeshes, stage.camera, stage.renderer.domElement), { stagger: 120 });
      if (!loaded) { showError(LOAD_FAILED); return; }
      if (p.zip) await applyZip(p.zip);
      else zipInput.focus({ preventScroll: true });
    },
    async leave() {
      active = false;
      seq += 1;
      await shrinkInto(panels, screenRect(world.zones.map, stage.camera, stage.renderer.domElement));
      ui.hidden = true;
      panels.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      rig.pointAt(null);
      stage.outline.selectedObjects = [];
    },
    update(dt) {
      if (!circle.drawing) return;
      circle.draw = Math.min(1, circle.draw + dt / 0.9); // about a second to go all the way round
      shapeCircle();
      if (circle.draw >= 1) circle.drawing = false;
    },
  };
}
