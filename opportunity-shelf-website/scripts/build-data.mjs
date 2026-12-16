// Builds the map + ZIP data the site loads at runtime.
// Run with: npm run data   (output goes to public/data/)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoAlbersUsa, geoDistance } from 'd3-geo';

const require = createRequire(import.meta.url);
const zipcodes = require('zipcodes');
const topo = JSON.parse(readFileSync(new URL('../node_modules/us-atlas/states-10m.json', import.meta.url)));

const W = 960, H = 600;
const FIPS = {
  '01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL','13':'GA',
  '15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME','24':'MD','25':'MA',
  '26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH','34':'NJ','35':'NM','36':'NY',
  '37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI','45':'SC','46':'SD','47':'TN','48':'TX',
  '49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY',
};

const states = feature(topo, topo.objects.states).features.filter((f) => FIPS[f.id]);
const projection = geoAlbersUsa().fitExtent([[10, 10], [W - 10], [H - 10]].length ? [[10, 10], [W - 10, H - 10]] : null, {
  type: 'FeatureCollection', features: states,
});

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

// Map units per mile, measured in the lower 48 (insets for AK/HI are scaled differently).
const a = [-98, 38], b = [-97, 38];
const unitsPerMile = Math.hypot(...projection(a).map((v, i) => v - projection(b)[i])) / (geoDistance(a, b) * 3958.8);

const zips = {};
for (const [zip, z] of Object.entries(zipcodes.codes)) {
  if (z.country !== 'US' || !/^\d{5}$/.test(zip)) continue;
  const p = projection([z.longitude, z.latitude]);
  if (!p) continue;
  zips[zip] = [round(p[0]), round(p[1]), z.state, z.city];
}

mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/states.json', import.meta.url), JSON.stringify({ width: W, height: H, unitsPerMile, states: stateOut }));
writeFileSync(new URL('../public/data/zips.json', import.meta.url), JSON.stringify(zips));
console.log(`states: ${stateOut.length}, zips: ${Object.keys(zips).length}, unitsPerMile: ${unitsPerMile.toFixed(3)}`);
