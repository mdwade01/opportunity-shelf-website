// Builds the map + ZIP data the site loads at runtime.
// Run with: npm run data   (output goes to public/data/)
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoDistance } from 'd3-geo';
import { W, H, FIPS, usStates, usProjection } from './lib/us-projection.mjs';

const require = createRequire(import.meta.url);
const zipcodes = require('zipcodes');

// One projection for the map, the ZIP codes and the listings (scripts/lib/us-projection.mjs).
const states = usStates();
const projection = usProjection(states);

const round = (n) => Math.round(n * 10) / 10;

// Drop points closer than `tol` to the last kept point, to keep the 3D meshes light.
function thin(ring, tol = 1.2) {
  const out = [];
  for (const p of ring) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= tol) out.push(p);
  }
  return out.length >= 3 ? out : null;
}

const stateOut = states.map((f) => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const shapes = [];
  for (const poly of polys) {
    const rings = poly
      .map((ring) => ring.map((c) => projection(c)).filter(Boolean).map(([x, y]) => [round(x), round(y)]))
      .map((r) => thin(r))
      .filter(Boolean);
    if (rings.length) shapes.push(rings);
  }
  return { id: FIPS[f.id], shapes };
});

// Map units per mile, measured in the lower 48 (insets for AK/HI are scaled differently, which is why
// matching uses each ZIP's latitude and longitude instead when it has them).
const a = [-98, 38], b = [-97, 38];
const unitsPerMile = Math.hypot(...projection(a).map((v, i) => v - projection(b)[i])) / (geoDistance(a, b) * 3958.8);

const zips = {};
for (const [zip, z] of Object.entries(zipcodes.codes)) {
  if (z.country !== 'US' || !/^\d{5}$/.test(zip)) continue;
  const p = projection([z.longitude, z.latitude]);
  if (!p) continue;
  // Map position (for drawing) plus latitude and longitude (for real distances, src/opportunities.js).
  zips[zip] = [round(p[0]), round(p[1]), z.state, z.city, Math.round(z.latitude * 1e4) / 1e4, Math.round(z.longitude * 1e4) / 1e4];
}

mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/states.json', import.meta.url), JSON.stringify({ width: W, height: H, unitsPerMile, states: stateOut }));
writeFileSync(new URL('../public/data/zips.json', import.meta.url), JSON.stringify(zips));
console.log(`states: ${stateOut.length}, zips: ${Object.keys(zips).length}, unitsPerMile: ${unitsPerMile.toFixed(3)}`);
