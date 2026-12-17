import './styles.css';
import * as THREE from 'three';
import { createStage } from './scene.js';
import { loadRoom } from './room.js';
import { loadRig, facing } from './rig.js';
import { createCameraRig, VIEWS } from './camera.js';
import { createHome } from './pages/home.js';
import { createShelf } from './pages/shelf.js';
import { createMap } from './pages/map.js';
import { createMirror } from './pages/mirror.js';
import { createAbout } from './pages/about.js';
import { createLegal } from './pages/legal.js';
import { bookcaseOpen } from './progress.js';
import { revealRoom } from './loader.js';
import { setupAccount } from './account.js';
import { setupSaveWarning } from './save-warning.js';
import { ROOM, SITE_NAME } from './config.js';

// ?manual=1 stops the animation loop so tests can step time with window.__app.step(seconds).
const manual = new URLSearchParams(location.search).has('manual');

async function boot() {
  document.getElementById('site-title').textContent = SITE_NAME;
  const [first, ...rest] = SITE_NAME.split(' ');
  document.getElementById('loader-title').innerHTML = `<span>${first}</span><span>${rest.join(' ')}</span>`;
  await Promise.all([document.fonts.load('800 32px "Archivo"'), document.fonts.load('64px "Bebas Neue"'), document.fonts.load('64px "Bungee"')]).catch(() => {});

  const stage = createStage(document.getElementById('stage'));
  const [world, rig] = await Promise.all([loadRoom(stage.scene), loadRig(stage.scene, ROOM.floorY)]);
  const cam = createCameraRig(stage.camera);

  const v = VIEWS.home;
  cam.snap('home');
  rig.place(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, ...v.rig.face));

  const ctx = { stage, world, rig, cam };
  const pages = { home: createHome(ctx), shelf: createShelf(ctx), map: createMap(ctx), mirror: createMirror(ctx), about: createAbout(),
    morgan: createLegal('morgan') };

  // ---------- routing ----------
  let current = null;
  let navigating = false;
  let busy = Promise.resolve();
  const parse = () => {
    const [page = '', sub] = location.hash.replace(/^#\/?/, '').split('/');
    return { page: pages[page] ? page : 'home', sub };
  };
  function route() {
    busy = busy.then(async () => {
      let { page, sub } = parse();
      // The bookcase waits until the map and the mirror are set up.
      if (page === 'shelf' && !bookcaseOpen()) {
        history.replaceState(null, '', '#/');
        page = 'home'; sub = 'locked';
      }
      const from = current;
      if (from && from !== page) await pages[from].leave?.(page);
      document.body.dataset.page = page;
      document.getElementById('home-btn').hidden = page === 'home';
      current = page;
      await pages[page].enter(sub, from);
      app.route = sub === 'locked' ? '#/' : (location.hash || '#/');
    }).catch((err) => console.error(err));
    return busy;
  }
  addEventListener('hashchange', () => { if (!navigating) route(); });

  // ---------- pointer: head follows the cursor, hotspots react ----------
  const ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const lookPoint = new THREE.Vector3();
  const canvas = stage.renderer.domElement;
  addEventListener('pointermove', (e) => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, stage.camera);
    ray.ray.at(stage.camera.position.distanceTo(rig.root.position) + 6, lookPoint);
    if (!rig.lockLook) rig.lookAt(lookPoint);
    if (e.target === canvas) pages[current]?.onMove?.(e, ndc);
  });
  canvas.addEventListener('click', () => pages[current]?.onClick?.());

  // ---------- loop ----------
  let last = performance.now();
  function frame(dt) {
    cam.update(dt);
    rig.update(dt);
    pages.home.update(dt);
    pages.shelf.update(dt);
    pages.map.update(dt);
    stage.composer.render(dt);
  }
  function tick(now) {
    frame(Math.min(0.05, (now - last) / 1000));
    last = now;
    requestAnimationFrame(tick);
  }

  const app = window.__app = {
    ready: false, route: null, ctx,
    // Test helper: advance the scene by `seconds` in fixed steps and render.
    step(seconds = 0.5, fps = 30) { for (let t = 0; t < seconds; t += 1 / fps) frame(1 / fps); },
    // Test helper for manual mode: change route and keep stepping until it settles.
    async go(hash) {
      let done = false;
      navigating = true;
      location.hash = hash;
      await new Promise((r) => setTimeout(r, 0));
      navigating = false;
      const p = route().then(() => { done = true; });
      while (manual && !done) { app.step(0.1); await new Promise((r) => setTimeout(r, 16)); }
      await p;
    },
  };

  if (manual) { await app.go(location.hash || '#/'); frame(0); } else { requestAnimationFrame(tick); await route(); }
  const account = setupAccount();
  // Signed-out visitors get a heads-up that their answers stay on this device; its buttons open the log-in panel on the home page.
  setupSaveWarning({ accountReady: account.ready, openAccount: async (mode) => { if (current !== 'home') await app.go('#/'); account.open(mode); } });
  await revealRoom(document.body.dataset.page === 'home');
  app.ready = true;
}

boot().catch((err) => {
  console.error(err);
  document.querySelector('.loader-spin')?.remove();
  document.getElementById('loader-msg').textContent = 'The room did not load. Refresh the page to try again.';
});
