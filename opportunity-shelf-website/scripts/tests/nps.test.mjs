import test from 'node:test';
import assert from 'node:assert/strict';
import { toListing, pick, isHandsOn } from '../sources/nps.mjs';

const base = { id: 'ABC-123', title: 'Adopt-a-Trail: Ledges Trail', types: ['Volunteer Event'], tags: ['trails'], date: '2026-01-02',
  dates: ['2026-12-01', '2027-01-16', '2027-02-13'], latitude: '41.2236', longitude: '-81.5103', parkfullname: 'Cuyahoga Valley National Park',
  location: 'Ledges Trailhead', isfree: 'true', isregresrequired: 'true', isrecurring: 'true', times: [{ timestart: '09:00 AM', timeend: '12:00 PM' }], sitecode: 'cuva' };

test('a volunteer event becomes a local volunteer listing with its next date', () => {
  const l = toListing(base, '2026-12-31');
  assert.equal(l.category, 'volunteer');
  assert.equal(l.reach, 'local');
  assert.deepEqual(l.places, [{ label: 'Ledges Trailhead, Cuyahoga Valley National Park', lat: 41.2236, lng: -81.5103 }]);
  assert.equal(l.deadline, '2027-01-16');
  assert.equal(l.url, 'https://www.nps.gov/planyourvisit/event-details.htm?id=ABC-123');
  assert.match(l.summary, /repeats/);
  assert.match(l.summary, /Sign up ahead/);
  assert.equal(l.runs, 'January 16, 2027, 09:00 AM to 12:00 PM');
});

test('open houses, talks and shows run by volunteers are left out; hands-on work is kept', () => {
  assert.equal(isHandsOn({ title: 'Battery Townsley Open House', types: ['Guided Tour', 'Volunteer Event'] }), false);
  assert.equal(isHandsOn({ title: 'Garrison Life: Duties at Fort Washington', types: ['Living History', 'Volunteer Event'] }), false);
  assert.equal(isHandsOn({ title: 'Cooking Demonstration', types: ['Other', 'Volunteer Event'] }), false);
  assert.equal(isHandsOn({ title: 'Weekly Bird Walk and Count', types: ['Guided Tour', 'Volunteer Event', 'Walk'] }), true);
  assert.equal(isHandsOn({ title: 'Pension Transcription Program', types: ['Talk', 'Volunteer Event'] }), true);
  assert.equal(isHandsOn({ title: 'Presidio Litter Patrol', types: ['Volunteer Event'] }), true);
  assert.equal(isHandsOn({ title: 'Bird Walk', types: ['Walk'] }), false);
});

test('an event with no map point uses its park; one with no future date or place is dropped', () => {
  const noPoint = { ...base, latitude: '', longitude: '' };
  assert.equal(toListing(noPoint, '2026-12-31'), null);
  const l = toListing(noPoint, '2026-12-31', { latitude: '41.26', longitude: '-81.57', fullName: 'Cuyahoga Valley National Park' });
  assert.equal(l.places[0].lat, 41.26);
  assert.equal(toListing({ ...base, location: 'https://maps.app.goo.gl/abc' }, '2026-12-31').places[0].label, 'Cuyahoga Valley National Park');
  assert.equal(toListing({ ...base, dates: ['2026-12-01'], date: '2026-12-01' }, '2026-12-31'), null);
});

test('repeats of one event keep only the soonest date', () => {
  const a = toListing(base, '2026-12-31');
  const b = toListing({ ...base, id: 'ABC-124', dates: ['2027-01-09'] }, '2026-12-31');
  const out = pick([a, b]);
  assert.equal(out.length, 1);
  assert.equal(out[0].deadline, '2027-01-09');
});
