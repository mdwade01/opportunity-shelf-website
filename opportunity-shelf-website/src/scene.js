import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ROOM } from './config.js';

// One renderer, one camera, one scene shared by every page.
export function createStage(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  // No cast shadows: the bulb's shadow map drew odd dark shapes and seam lines on real GPUs.
  // The room reads as lit by soft, warm light instead.
  renderer.shadowMap.enabled = false;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e7c99a');

  const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 200);
  camera.userData.target = new THREE.Vector3();

  // Warm room light: hemisphere fill, the hanging bulb, and daylight through the window.
  // Lamp-lit evening: orange from the bulb, a softer warm fill everywhere else.
  scene.add(new THREE.HemisphereLight('#ffd49a', '#7a4524', 1.9));
  scene.add(new THREE.AmbientLight('#ffb878', 0.35));
  const bulb = new THREE.PointLight('#ff9d45', 70, 34, 1.5);
  bulb.position.set(...ROOM.bulb);
  scene.add(bulb);
  const sun = new THREE.DirectionalLight('#ffc27a', 1.0);
  sun.position.set(-30, 18, -104);
  sun.target.position.set(-6, 2, -110);
  scene.add(sun, sun.target);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const outline = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
  outline.visibleEdgeColor.set('#ffc46b');
  outline.hiddenEdgeColor.set('#ffc46b');
  outline.edgeStrength = 5;
  outline.edgeGlow = 0.6;
  outline.edgeThickness = 2.2;
  outline.pulsePeriod = 0;
  composer.addPass(outline);
  composer.addPass(new OutputPass());

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // Keep the room framed on tall phone screens by widening the field of view.
    camera.fov = w / h < 0.9 ? 70 : 52;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return { renderer, scene, camera, composer, outline, resize };
}
