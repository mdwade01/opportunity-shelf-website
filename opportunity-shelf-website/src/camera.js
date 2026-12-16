import * as THREE from 'three';

// Camera framings, in room coordinates. "rig" is where the rig stands for that view.
export const VIEWS = {
  home:   { pos: [8.8, 8.4, -109.4], target: [-12, 7.2, -109.6], rig: { x: -2.6, z: -109.6, face: [-12, -109.6] } },
  shelf:  { pos: [-5.2, 7.6, -112.2], target: [-7.6, 6.9, -99.5], rig: { x: -12.1, z: -104.5, face: [-11.6, -100] } },
  map:    { pos: [0.6, 6.6, -110.9], target: [-10.4, 6.9, -114.6], rig: { x: -5.3, z: -110.5, face: [-10.6, -115.2] } },
  mirror: { pos: [-3.95, 9.7, -107.6], target: [-3.95, 7.9, -120], rig: { x: -3.95, z: -115.6, face: [-3.95, -125] } },
};

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createCameraRig(camera) {
  let flight = null;
  const target = camera.userData.target;

  function set(pos, look) {
    camera.position.set(...pos);
    target.set(...look);
    camera.lookAt(target);
  }

  return {
    set,
    snap(view) { set(VIEWS[view].pos, VIEWS[view].target); },

    // Flies along a gentle arc. Resolves when the camera arrives.
    fly(pos, look, duration = 1.4) {
      if (flight) flight.resolve();
      const to = { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look) };
      if (reducedMotion) { set(pos, look); return Promise.resolve(); }
      return new Promise((resolve) => {
        flight = { from: { pos: camera.position.clone(), look: target.clone() }, to, t: 0, duration, resolve };
      });
    },

    update(dt) {
      if (!flight) return;
      flight.t = Math.min(1, flight.t + dt / flight.duration);
      const e = ease(flight.t);
      camera.position.lerpVectors(flight.from.pos, flight.to.pos, e);
      camera.position.y += Math.sin(Math.PI * e) * 0.6; // lift through the middle of the move
      target.lerpVectors(flight.from.look, flight.to.look, e);
      camera.lookAt(target);
      if (flight.t >= 1) { const done = flight.resolve; flight = null; done(); }
    },

    get flying() { return !!flight; },
  };
}
