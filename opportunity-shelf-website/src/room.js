import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ROOM, CATEGORIES, BOOK_SLOTS, modelUrl } from './config.js';

const STATE_ABBR = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT',
  Delaware: 'DE', WashingtonDc: 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN',
  Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA',
  Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  NewHampshire: 'NH', NewJersey: 'NJ', NewMexico: 'NM', NewYork: 'NY', NorthCarolina: 'NC', NorthDakota: 'ND',
  Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', RhodeIsland: 'RI', SouthCarolina: 'SC',
  SouthDakota: 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA',
  WestVirginia: 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

const box = (z) => new THREE.Box3(new THREE.Vector3(...z.min), new THREE.Vector3(...z.max));

export async function loadRoom(scene) {
  const gltf = await new GLTFLoader().loadAsync(modelUrl('room'));
  const room = gltf.scene;
  room.updateMatrixWorld(true);

  const meshes = [];
  room.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    const m = o.material;
    // Parts that use the Paper1 texture are SmoothPlastic in Studio: flat colour, no pattern.
    if (m.map && /^(Paper1|Part1)_/.test(m.map.name)) { m.map = null; m.needsUpdate = true; }
    // Roblox stores each part's colour separately from its texture; multiply it back in.
    if (m.userData.kd && !m.userData.kdApplied) {
      m.color.setRGB(...m.userData.kd, THREE.SRGBColorSpace);
      // Studio's lighting shows the bookcase wood as a warm orange; lift it to match the screenshots.
      if (m.name.startsWith('Part66')) m.color.multiplyScalar(2.8);
      m.userData.kdApplied = true;
    }
    // The tall plant's Roblox colour turns its leaf texture nearly black, and its leaves are
    // single sheets: show the texture as painted, from both sides.
    if (m.name.startsWith('Object01')) {
      m.color.set('#ffffff');
      m.side = THREE.DoubleSide;
      m.emissive?.set('#000000');
      m.emissiveMap = null;
    }
    m.roughness = m.name.startsWith('Mirror') ? 0.2 : 0.85;
    m.metalness = 0;
    if (m.name.startsWith('Bulb')) {
      m.emissive = new THREE.Color('#ffb35c');
      m.emissiveIntensity = 2.2;
    }
  });
  scene.add(room);

  const centerOf = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  const zones = {};
  for (const [id, z] of Object.entries(ROOM.zones)) {
    const b = box(z);
    zones[id] = meshes.filter((o) => !/^(Wall|Floor)/.test(o.name) && b.containsPoint(centerOf(o)));
  }

  const books = addSpecialBooks(room, zones.bookcase);
  zones.bookcase.push(...Object.values(books));

  addSky(room);
  const mirror = addMirror(scene);
  zones.mirror.push(mirror);

  const stateMeshes = {};
  for (const o of meshes) {
    const key = o.name.replace(/\d+$/, '');
    if (STATE_ABBR[key]) stateMeshes[STATE_ABBR[key]] = o;
  }

  return { room, meshes, zones, books, mirror, stateMeshes };
}

// The six category books: a bit taller than the rest, pulled forward, glowing in their colour.
function addSpecialBooks(room, bookcaseMeshes) {
  const books = {};
  for (const cat of CATEGORIES) {
    const slot = BOOK_SLOTS[cat.id];
    const W = 0.6, H = 2.0, D = 1.5;
    const front = -101.15; // other spines sit at about -100.6
    const pos = new THREE.Vector3(slot.x, slot.shelfY + H / 2 + 0.01, front + D / 2);

    // Make room on the shelf: hide original books that overlap this slot.
    const slotBox = new THREE.Box3(new THREE.Vector3(slot.x - W / 2 - 0.12, slot.shelfY + 0.05, -101.2), new THREE.Vector3(slot.x + W / 2 + 0.12, slot.shelfY + 2.0, -98.4));
    for (const o of bookcaseMeshes) {
      const b = new THREE.Box3().setFromObject(o);
      const size = b.getSize(new THREE.Vector3());
      const isBook = size.x < 1.3 && size.y < 2.2 && size.y > 0.15; // skips shelf boards, frame and the plant
      if (isBook && b.intersectsBox(slotBox)) o.visible = false;
    }

    const color = new THREE.Color(cat.color);
    const side = new THREE.MeshStandardMaterial({ color, roughness: 0.7, emissive: color, emissiveIntensity: 0.25 });
    const pages = new THREE.MeshStandardMaterial({ color: '#f3ead2', roughness: 0.9 });
    const spine = new THREE.MeshStandardMaterial({ map: spineTexture(cat), roughness: 0.6, emissive: color, emissiveIntensity: 0.25 });
    // BoxGeometry face order: +x, -x, +y, -y, +z, -z. The spine faces the room (-z).
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [side, side, pages, pages, pages, spine]);
    mesh.position.copy(pos);
    mesh.name = `book-${cat.id}`;
    mesh.userData = { category: cat.id, home: pos.clone(), glow: [side, spine] };
    room.add(mesh);
    books[cat.id] = mesh;
  }
  return books;
}

function spineTexture(cat) {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = cat.color; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(43,26,16,0.55)'; g.lineWidth = 6;
  g.strokeRect(10, 14, c.width - 20, c.height - 28);
  g.save();
  g.translate(c.width / 2, c.height / 2);
  g.rotate(Math.PI / 2);
  g.fillStyle = cat.id === 'camp' ? '#2B1A10' : '#FFF7E6';
  g.font = '400 92px "Bebas Neue", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (cat.id === 'competition') { // light magenta: cream letters with a dark outline so they stay readable
    g.strokeStyle = '#2B1A10'; g.lineWidth = 9; g.lineJoin = 'round';
    g.strokeText(cat.label, 0, 4, c.height - 60);
  }
  g.fillText(cat.label, 0, 4, c.height - 60);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A blue sky with a few soft clouds behind the window glass (Part503), in front of the pane
// and behind the frame bars, so the bars still cross it.
function addSky(room) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#2F86DD');
  sky.addColorStop(0.6, '#6DB6EE');
  sky.addColorStop(1, '#BFE3F7');
  g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height);
  const cloud = (x, y, r) => {
    for (const [dx, dy, k] of [[0, 0, 1], [-0.9, 0.25, 0.75], [0.9, 0.2, 0.8], [0.35, -0.35, 0.7]]) {
      const cx = x + dx * r, cy = y + dy * r, rr = r * k;
      const puff = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
      puff.addColorStop(0, 'rgba(255,255,255,.95)');
      puff.addColorStop(0.6, 'rgba(255,255,255,.75)');
      puff.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = puff; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill();
    }
  };
  cloud(130, 150, 46); cloud(370, 250, 58); cloud(250, 400, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  plane.position.set(-14.84, 8.4, -106.65); // just in front of the pane (its face is at x ≈ -14.86)
  plane.rotation.y = Math.PI / 2; // face into the room (+x)
  plane.name = 'window-sky';
  room.add(plane);
}

// A real reflective surface laid over the Roblox mirror part.
function addMirror(scene) {
  const scale = Math.min(window.devicePixelRatio, 2) * 0.6;
  // The Roblox mirror hangs above the sink, higher than the rig's shoulders. A small,
  // adjustable shift in the reflection lets the mirror page frame the rig's head and shoulders.
  const shader = {
    ...Reflector.ReflectorShader,
    uniforms: { ...THREE.UniformsUtils.clone(Reflector.ReflectorShader.uniforms), shiftY: { value: 0 } },
    fragmentShader: Reflector.ReflectorShader.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\n\t\tuniform float shiftY;')
      .replace('texture2DProj( tDiffuse, vUv )', 'texture2DProj( tDiffuse, vec4( vUv.x, vUv.y - shiftY * vUv.w, vUv.z, vUv.w ) )'),
  };
  const mirror = new Reflector(new THREE.PlaneGeometry(3.3, 4.4), {
    textureWidth: Math.round(window.innerWidth * scale),
    textureHeight: Math.round(window.innerHeight * scale),
    color: '#d9e4dc',
    shader,
  });
  mirror.position.set(-3.95, 8.9, -119.86);
  mirror.name = 'mirror-glass';
  scene.add(mirror);
  return mirror;
}

// Fits an affine map from the data's Albers coordinates onto the Roblox map board,
// using matching state centres, so any ZIP can be placed on the 3D board.
export function fitMap(stateMeshes, statesData) {
  const rows = [];
  for (const s of statesData.states) {
    const mesh = stateMeshes[s.id];
    if (!mesh || ['AK', 'HI', 'DC'].includes(s.id)) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const shape of s.shapes) for (const [x, y] of shape[0]) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const c = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
    rows.push({ u: (minX + maxX) / 2, v: (minY + maxY) / 2, p: c });
  }
  // Least squares for each output axis: p = a*u + b*v + c.
  const coef = ['x', 'y', 'z'].map((a) => solve3Fit(rows, a));
  const toWorld = (u, v) => new THREE.Vector3(...coef.map(([a, b, c]) => a * u + b * v + c));
  const du = new THREE.Vector3(coef[0][0], coef[1][0], coef[2][0]);
  const dv = new THREE.Vector3(coef[0][1], coef[1][1], coef[2][1]);
  const normal = new THREE.Vector3().crossVectors(du, dv).normalize();
  if (normal.x < 0) normal.negate();
  const unitsPerMile = statesData.unitsPerMile * (du.length() + dv.length()) / 2;
  return { toWorld, normal, unitsPerMile, rows: rows.length };
}

function solve3Fit(rows, axis) {
  const s = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
  for (const { u, v, p } of rows) {
    const x = [u, v, 1];
    for (let i = 0; i < 3; i++) { r[i] += x[i] * p[axis]; for (let j = 0; j < 3; j++) s[i][j] += x[i] * x[j]; }
  }
  // Cramer's rule on the 3x3 normal equations.
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(s);
  return [0, 1, 2].map((k) => det(s.map((row, i) => row.map((val, j) => (j === k ? r[i] : val)))) / d);
}
