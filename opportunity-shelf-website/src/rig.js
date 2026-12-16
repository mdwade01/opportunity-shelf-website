import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelUrl } from './config.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The grey Roblox rig. After the turn in loadRig, its local forward is +X and its right side is +Z.
const DOWN = new THREE.Vector3(0, -1, 0);
const tmp = new THREE.Vector3();

export async function loadRig(scene, floorY) {
  const gltf = await new GLTFLoader().loadAsync(modelUrl('rig'));
  const root = new THREE.Group();
  root.name = 'rig';
  // The exported model looks down -X; turn it once so "forward" is +X for all the maths below.
  const body = new THREE.Group();
  body.rotation.y = Math.PI;
  root.add(body);
  const parts = {};
  for (const child of [...gltf.scene.children]) {
    parts[child.name] = child;
    body.add(child);
  }
  root.traverse((o) => { if (o.isMesh) o.material.roughness = 0.8; });
  assemble(parts);
  root.position.y = floorY;
  scene.add(root);

  // Rest pose is captured after assemble(), so it's the joined-up body.
  const rest = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, { pos: p.position.clone(), quat: p.quaternion.clone() }]));
  const look = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, active: true };
  const point = { target: null, quat: new THREE.Quaternion() };
  let walk = null;
  let clock = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const rig = {
    root, parts,

    place(x, z, facing) {
      root.position.set(x, floorY, z);
      root.rotation.y = facing;
    },

    // Smoothly walk to a spot and turn to face a direction.
    walkTo(x, z, facing, duration = 1.1) {
      if (reducedMotion) { rig.place(x, z, facing); return Promise.resolve(); }
      return new Promise((resolve) => {
        walk = {
          from: root.position.clone(), to: new THREE.Vector3(x, floorY, z),
          fromYaw: root.rotation.y, toYaw: root.rotation.y + shortestTurn(root.rotation.y, facing),
          t: 0, duration, resolve,
        };
      });
    },

    // While locked (the mirror page), the head stays on its own target instead of the cursor.
    lockLook: false,

    // Head follows a world-space point (the cursor projected into the room).
    lookAt(world) {
      const neck = parts.head.position;
      body.worldToLocal(tmp.copy(world)).sub(neck);
      tmp.y -= 0.7; // eyes sit above the neck pivot
      const yaw = Math.atan2(-tmp.z, tmp.x);
      const pitch = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z));
      look.targetYaw = THREE.MathUtils.clamp(yaw, -1.15, 1.15);
      look.targetPitch = THREE.MathUtils.clamp(pitch, -0.5, 0.6);
    },

    lookForward() { look.targetYaw = 0; look.targetPitch = 0; },

    // Right arm points at a world-space point, or drops back down with null.
    pointAt(world) { point.target = world ? world.clone() : null; },

    update(dt) {
      clock += dt;
      if (walk) {
        walk.t = Math.min(1, walk.t + dt / walk.duration);
        const e = easeInOut(walk.t);
        root.position.lerpVectors(walk.from, walk.to, e);
        root.rotation.y = THREE.MathUtils.lerp(walk.fromYaw, walk.toYaw, Math.min(1, walk.t * 1.6));
        const swing = Math.sin(walk.t * Math.PI * 6) * 0.55 * Math.sin(walk.t * Math.PI);
        parts.legL.rotation.z = swing; parts.legR.rotation.z = -swing;
        parts.armR.rotation.z = -swing * 0.8;
        if (!point.target) parts.armL.rotation.z = swing * 0.8;
        if (walk.t >= 1) {
          parts.legL.rotation.z = parts.legR.rotation.z = parts.armR.rotation.z = 0;
          const done = walk.resolve; walk = null; done();
        }
      }

      const k = 1 - Math.exp(-dt * 7);
      look.yaw += (look.targetYaw - look.yaw) * k;
      look.pitch += (look.targetPitch - look.pitch) * k;
      parts.head.rotation.set(0, look.yaw, look.pitch);

      // Breathing: the whole body rises a hair, so no gaps ever open between parts.
      body.position.y = reducedMotion ? 0 : Math.sin(clock * 1.6) * 0.02;

      const arm = parts.armL; // the rig's own right arm (the export names the sides mirrored)
      if (point.target) {
        body.worldToLocal(tmp.copy(point.target)).sub(arm.position).normalize();
        point.quat.setFromUnitVectors(DOWN, tmp);
      } else if (!walk) {
        point.quat.copy(rest.armL.quat);
      }
      if (point.target || !walk) arm.quaternion.slerp(point.quat, 1 - Math.exp(-dt * 6));
    },
  };
  return rig;
}

// The exported parts float apart. Snap them into one body: legs straight under the torso,
// arms flush against its sides with shoulders level, head centred on top.
function assemble(parts) {
  // The export's torso, arms and legs are open-topped shells. Rebuild them as solid
  // Roblox-style blocks of the same size; the head keeps the original mesh (it has the face).
  for (const name of ['torso', 'armL', 'armR', 'legL', 'legR']) {
    const p = parts[name];
    p.geometry.computeBoundingBox();
    const g = p.geometry.boundingBox;
    const size = g.getSize(new THREE.Vector3()), c = g.getCenter(new THREE.Vector3());
    const solid = new RoundedBoxGeometry(size.x, size.y, size.z, 3, 0.09);
    solid.translate(c.x, c.y, c.z);
    p.geometry.dispose();
    p.geometry = solid;
    p.material = p.material.clone();
    p.material.map = null; // the body texture is plain grey; the block takes the same tone
    p.material.color.set('#b9ad8e');
  }

  const boxOf = (p) => {
    p.geometry.computeBoundingBox();
    return p.geometry.boundingBox.clone().translate(p.position);
  };
  const moveBox = (p, box, minTarget) => p.position.add(minTarget.clone().sub(box.min));
  const T = boxOf(parts.torso);
  const tc = T.getCenter(new THREE.Vector3());
  const side = (p) => Math.sign(boxOf(p).getCenter(new THREE.Vector3()).z - tc.z) || 1;

  // Legs straight under the torso, each filling half its width.
  for (const name of ['legL', 'legR']) {
    const b = boxOf(parts[name]); const s = b.getSize(new THREE.Vector3());
    const zMin = side(parts[name]) > 0 ? tc.z : T.min.z;
    moveBox(parts[name], b, new THREE.Vector3(tc.x - s.x / 2, T.min.y - s.y, zMin + (T.max.z - T.min.z) / 4 - s.z / 2));
  }
  // Arms flush against the torso sides, shoulders level with its top.
  for (const name of ['armL', 'armR']) {
    const b = boxOf(parts[name]); const s = b.getSize(new THREE.Vector3());
    const zMin = side(parts[name]) > 0 ? T.max.z : T.min.z - s.z;
    moveBox(parts[name], b, new THREE.Vector3(tc.x - s.x / 2, T.max.y - s.y, zMin));
    // Pivot at the shoulder joint, so a raised arm swings without cutting into the torso.
    const top = boxOf(parts[name]);
    const pivot = new THREE.Vector3((top.min.x + top.max.x) / 2, top.max.y - s.z / 2, (top.min.z + top.max.z) / 2);
    parts[name].geometry.translate(...parts[name].position.clone().sub(pivot).toArray());
    parts[name].position.copy(pivot);
  }
  // Head centred on top of the torso.
  const hb = boxOf(parts.head); const hs = hb.getSize(new THREE.Vector3());
  moveBox(parts.head, hb, new THREE.Vector3(tc.x - hs.x / 2, T.max.y, tc.z - hs.z / 2));
}

function shortestTurn(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Rotation (about Y) that makes the rig face from one point toward another.
export function facing(fromX, fromZ, toX, toZ) {
  return Math.atan2(-(toZ - fromZ), toX - fromX);
}
