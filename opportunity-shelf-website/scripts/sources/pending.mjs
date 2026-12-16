// Feeds we've asked for access to. Each one stays switched off until its key is in the environment
// AND its fetch() is written against the documentation that arrives with the key, so nothing here
// guesses at an API we haven't seen. See docs/data-sources.md for where each request stands.

const notYet = (name) => async () => {
  throw new Error(`${name}: the key is set, but this feed's code hasn't been written yet (see docs/data-sources.md).`);
};

export const careerOneStop = {
  id: 'careeronestop',
  name: 'CareerOneStop (U.S. Department of Labor)',
  url: 'https://www.careeronestop.org/',
  ready: (env) => Boolean(env.CAREERONESTOP_TOKEN && env.CAREERONESTOP_USER_ID),
  needs: 'CAREERONESTOP_TOKEN and CAREERONESTOP_USER_ID',
  // Scholarship data is licensed from Gale; confirm in the access approval that it may be shown on this site.
  fetch: notYet('CareerOneStop'),
};

export const volunteerMatch = {
  id: 'volunteermatch',
  name: 'VolunteerMatch, powered by Idealist',
  url: 'https://www.volunteermatch.org/',
  ready: (env) => Boolean(env.VOLUNTEERMATCH_API_KEY),
  needs: 'VOLUNTEERMATCH_API_KEY',
  // Their terms ask for a "Powered by VolunteerMatch" credit on every listing: the shelf shows it from `source`.
  fetch: notYet('VolunteerMatch'),
};

export const microsoftLearn = {
  id: 'microsoft-learn',
  name: 'Microsoft Learn',
  url: 'https://learn.microsoft.com/',
  ready: (env) => Boolean(env.MS_LEARN_CLIENT_ID && env.MS_LEARN_CLIENT_SECRET && env.MS_LEARN_TENANT_ID),
  needs: 'MS_LEARN_CLIENT_ID, MS_LEARN_CLIENT_SECRET and MS_LEARN_TENANT_ID',
  fetch: notYet('Microsoft Learn'),
};
