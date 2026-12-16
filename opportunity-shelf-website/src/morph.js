import * as THREE from 'three';

// Shape-morph helpers: a 3D object's on-screen footprint stretches into a DOM page (and back).

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.7,0,.2,1)';

export function screenRect(objects, camera, canvas) {
  const b = new THREE.Box3();
  [].concat(objects).forEach((o) => b.expandByObject(o));
  const r = canvas.getBoundingClientRect();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
    const x = r.left + (p.x + 1) / 2 * r.width, y = r.top + (1 - p.y) / 2 * r.height;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX, height: maxY - minY };
}

function insetFrom(rect, el) {
  const p = el.getBoundingClientRect();
  const c = (v) => `${Math.max(0, v).toFixed(1)}px`;
  return `inset(${c(rect.top - p.top)} ${c(p.right - rect.right)} ${c(p.bottom - rect.bottom)} ${c(rect.left - p.left)} round 4px)`;
}

// The panel starts clipped to the object's footprint, filled with the object's colour,
// then opens to its full size while the colour skin fades away.
export async function morphIn(panel, fromRect, color = '#F6E9C9') {
  panel.hidden = false;
  const skin = document.createElement('div');
  skin.className = 'morph-skin';
  skin.style.background = color;
  panel.appendChild(skin);
  if (reducedMotion()) {
    skin.remove();
    await panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }).finished;
    return;
  }
  const clip = panel.animate(
    [{ clipPath: insetFrom(fromRect, panel) }, { clipPath: 'inset(0px 0px 0px 0px round 10px)' }],
    { duration: 650, easing: EASE },
  );
  skin.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' });
  await clip.finished;
  skin.remove();
}

export async function morphOut(panel, toRect, color = '#F6E9C9') {
  if (panel.hidden) return;
  if (!reducedMotion() && toRect) {
    const skin = document.createElement('div');
    skin.className = 'morph-skin';
    skin.style.background = color;
    panel.appendChild(skin);
    skin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
    await panel.animate(
      [{ clipPath: 'inset(0px 0px 0px 0px round 10px)' }, { clipPath: insetFrom(toRect, panel) }],
      { duration: 500, easing: EASE, fill: 'forwards' },
    ).finished;
    skin.remove();
  } else {
    await panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished;
  }
  panel.getAnimations().forEach((a) => a.cancel());
  panel.hidden = true;
}

// Each element grows out of the object's footprint into its own place (FLIP).
export function growFrom(elements, fromRect, { stagger = 60 } = {}) {
  const cx = fromRect.left + fromRect.width / 2, cy = fromRect.top + fromRect.height / 2;
  return Promise.all(elements.map((el, i) => {
    const r = el.getBoundingClientRect();
    if (reducedMotion()) return el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }).finished;
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const s = Math.min(1, Math.max(0.08, fromRect.width / Math.max(r.width, 1) * 0.5));
    return el.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }],
      { duration: 620, delay: i * stagger, easing: EASE, fill: 'backwards' },
    ).finished;
  }));
}

export function shrinkInto(elements, toRect) {
  const cx = toRect.left + toRect.width / 2, cy = toRect.top + toRect.height / 2;
  return Promise.all(elements.map((el) => {
    const r = el.getBoundingClientRect();
    if (reducedMotion() || !r.width) return Promise.resolve();
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    return el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(0.1)`, opacity: 0 }],
      { duration: 380, easing: EASE, fill: 'forwards' }).finished;
  }));
}
