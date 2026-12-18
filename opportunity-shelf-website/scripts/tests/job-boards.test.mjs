// Tests for the Lever and Ashby feeds (scripts/sources/lever.mjs, ashby.mjs). Run with: node --test scripts/tests/*.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toListing } from '../sources/greenhouse.mjs';
import { fromLever } from '../sources/lever.mjs';
import { fromAshby } from '../sources/ashby.mjs';

const TODAY = '2026-12-18';

test('a Lever program for graduating seniors becomes a listing for 12th grade and out of school', () => {
  const posting = {
    id: 'abc-123', text: 'Meritocracy Fellowship', country: 'US', workplaceType: 'onsite', hostedUrl: 'https://jobs.lever.co/palantir/abc-123',
    categories: { location: 'New York, NY', allLocations: ['New York, NY'], commitment: 'Internship' },
    descriptionPlain: `${'About the company. '.repeat(60)}Based on merit, graduating high school students will be invited to interview.`,
  };
  const l = toListing(fromLever(posting, 'palantir'), 'palantir', TODAY);
  assert.equal(l.id, 'lever-palantir-abc-123');
  assert.equal(l.org, 'Palantir');
  assert.deepEqual(l.grades, [12, 13]);
  assert.equal(l.outOnly, 'not-in-school');
  assert.equal(l.places[0].label, 'New York, NY');
  assert.match(l.summary, /graduating high school seniors for its Meritocracy Fellowship/);
});

test('Lever adult roles and roles outside the U.S. are left out', () => {
  const adult = { id: 'x', text: 'Software Engineer, Internship', country: 'US', hostedUrl: 'https://jobs.lever.co/a/x', categories: { location: 'New York, NY' }, descriptionPlain: 'For university students.' };
  const abroad = { id: 'y', text: 'High School Intern', country: 'FR', hostedUrl: 'https://jobs.lever.co/a/y', categories: { location: 'Paris, France' } };
  assert.equal(toListing(fromLever(adult, 'a'), 'a', TODAY), null);
  assert.equal(toListing(fromLever(abroad, 'a'), 'a', TODAY), null);
});

test('an Ashby high school internship is placed on the map from its address', () => {
  const job = {
    id: 'j1', title: 'High School Summer 2027 Intern', jobUrl: 'https://jobs.ashbyhq.com/notion/j1', isListed: true, isRemote: false,
    location: 'SF HQ', descriptionPlain: 'Spend the summer with our design team.',
    address: { postalAddress: { addressLocality: 'San Francisco', addressRegion: 'California', addressCountry: 'United States' } },
  };
  const l = toListing(fromAshby(job, 'notion'), 'notion', TODAY);
  assert.equal(l.id, 'ashby-notion-j1');
  assert.equal(l.org, 'Notion');
  assert.deepEqual(l.grades, [9, 10, 11, 12]);
  assert.equal(l.places[0].label, 'San Francisco, CA');
  assert.equal(l.runs, 'Summer 2027');
});

test('a remote Ashby role for high schoolers is national', () => {
  const job = { id: 'j2', title: 'High School Ambassador', jobUrl: 'https://jobs.ashbyhq.com/speak/j2', isRemote: true, location: 'Remote', descriptionPlain: '' };
  const l = toListing(fromAshby(job, 'speak'), 'speak', TODAY);
  assert.equal(l.reach, 'national');
  assert.equal(l.format, 'remote');
});
