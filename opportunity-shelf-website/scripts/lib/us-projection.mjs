// The same map projection the 3D map uses (scripts/build-data.mjs), so listing locations,
// ZIP codes and the radius circle all line up and distances come out in miles.
import { readFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoAlbersUsa } from 'd3-geo';

export const W = 960, H = 600;
export const FIPS = {
  '01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL','13':'GA',
  '15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME','24':'MD','25':'MA',
  '26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH','34':'NJ','35':'NM','36':'NY',
  '37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI','45':'SC','46':'SD','47':'TN','48':'TX',
  '49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY',
};

export function usStates() {
  const topo = JSON.parse(readFileSync(new URL('../../node_modules/us-atlas/states-10m.json', import.meta.url)));
  return feature(topo, topo.objects.states).features.filter((f) => FIPS[f.id]);
}

export function usProjection(states = usStates()) {
  return geoAlbersUsa().fitExtent([[10, 10], [W - 10, H - 10]], { type: 'FeatureCollection', features: states });
}
