// Filters on a category page of the bookshelf: Interests, Format, Cost, Grade, Deadline, Who runs it, Checked by.
// Each option shows how many listings it would show, counting the other filters already picked
// (so the numbers always add up to what you'd see). Inside one group, picking two options shows
// listings that match either; across groups, a listing has to match every group.
import './shelf-filters.css';

// Topics people can filter by. A listing is in a topic when one of its tags is one of the topic's
// words, or contains it as a whole word ("engineering and architecture student trainee" is Engineering).
export const INTEREST_TOPICS = [
  { id: 'tech', label: 'Technology and coding', words: ['technology', 'coding', 'computer science', 'programming', 'python', 'ai', 'data science', 'data', 'machine learning', 'cybersecurity', 'computing', 'it', 'databases', 'sql', 'javascript', 'cloud', 'video games'] },
  { id: 'science', label: 'Science', words: ['science', 'biology', 'chemistry', 'physics', 'research', 'forensics', 'stem'] },
  { id: 'math', label: 'Math', words: ['math', 'statistics'] },
  { id: 'engineering', label: 'Engineering', words: ['engineering', 'architecture', 'drones'] },
  { id: 'space', label: 'Space and aviation', words: ['space', 'aerospace', 'astronomy', 'aviation', 'planes', 'airplanes', 'pilot', 'flight', 'flying'] },
  { id: 'health', label: 'Health and medicine', words: ['health', 'medicine', 'nursing', 'mental health'] },
  { id: 'psychology', label: 'Psychology', words: ['psychology'] },
  { id: 'business', label: 'Business and money', words: ['business', 'money', 'finance', 'accounting', 'entrepreneurship', 'marketing'] },
  { id: 'government', label: 'Government and law', words: ['government', 'politics', 'law', 'civics', 'criminal justice', 'criminology', 'international relations', 'federal'] },
  { id: 'history', label: 'History and social studies', words: ['history', 'social studies', 'geography', 'philosophy', 'ethics'] },
  { id: 'writing', label: 'Writing and English', words: ['writing', 'english', 'literature', 'poetry', 'journalism', 'creative writing', 'essay'] },
  { id: 'languages', label: 'Languages', words: ['language', 'languages'] },
  { id: 'art', label: 'Art and design', words: ['art', 'arts', 'design', 'painting', 'drawing', 'photography'] },
  { id: 'media', label: 'Music, film and theater', words: ['music', 'film', 'filmmaking', 'video', 'documentary', 'theater', 'performance'] },
  { id: 'environment', label: 'Environment and animals', words: ['environment', 'nature', 'climate', 'animals'] },
  { id: 'teaching', label: 'Teaching and kids', words: ['education', 'teaching', 'child care', 'coaching', 'study skills'] },
  { id: 'community', label: 'Community and leadership', words: ['community', 'leadership', 'activism', 'social work', 'peace'] },
  { id: 'sports', label: 'Sports and fitness', words: ['sports', 'fitness'] },
  { id: 'office', label: 'Office and career skills', words: ['careers', 'microsoft office', 'excel'] },
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TOPIC_RES = new Map(INTEREST_TOPICS.map((t) => [t.id, t.words.map((w) => new RegExp(`(^|[^a-z0-9])${escapeRe(w)}(?![a-z0-9])`))]));
export function inTopic(l, topicId) {
  const res = TOPIC_RES.get(topicId);
  return (l.tags ?? []).some((tag) => res.some((re) => re.test(String(tag).toLowerCase())));
}

const daysUntil = (iso, today) => Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
const ORD = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

// All filter groups for the listings on this shelf. Options that no listing on the shelf has are left
// out, and a group with fewer than two options left is dropped (it couldn't narrow anything down).
export function buildGroups(listings, today) {
  const orgCounts = new Map();
  for (const l of listings) orgCounts.set(l.org, (orgCounts.get(l.org) ?? 0) + 1);
  const topOrgs = [...orgCounts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([o]) => o);
  const topSet = new Set(topOrgs);

  const groups = [
    { id: 'interest', label: 'Interests', options: INTEREST_TOPICS.map((t) => ({ id: t.id, label: t.label, test: (l) => inTopic(l, t.id) })) },
    { id: 'format', label: 'Online or in person', options: [
      { id: 'remote', label: 'Online', test: (l) => l.format === 'remote' },
      { id: 'in-person', label: 'In person', test: (l) => l.format === 'in-person' },
      { id: 'hybrid', label: 'Mix of both', test: (l) => l.format === 'hybrid' },
    ] },
    { id: 'cost', label: 'Cost', options: [
      { id: 'free', label: 'Free', test: (l) => l.free === true },
      { id: 'paid', label: 'Costs money', test: (l) => l.free !== true },
    ] },
    { id: 'grade', label: 'Grade', options: [6, 7, 8, 9, 10, 11, 12].map((g) => ({ id: String(g), label: `${ORD(g)} grade`, test: (l) => l.grades.includes(g) }))
      .concat({ id: '13', label: 'College or out of school', test: (l) => l.grades.includes(13) }) },
    { id: 'deadline', label: 'Deadline', options: [
      { id: 'soon', label: 'Closes in the next 2 weeks', test: (l) => l.deadline && l.recurring !== 'monthly' && daysUntil(l.deadline, today) <= 14 },
      { id: 'month', label: 'Closes in 2 to 4 weeks', test: (l) => l.deadline && l.recurring !== 'monthly' && daysUntil(l.deadline, today) > 14 && daysUntil(l.deadline, today) <= 31 },
      { id: 'later', label: 'Closes after a month', test: (l) => l.deadline && l.recurring !== 'monthly' && daysUntil(l.deadline, today) > 31 },
      { id: 'monthly', label: 'Every month', test: (l) => l.recurring === 'monthly' },
      { id: 'anytime', label: 'Anytime or varies', test: (l) => !l.deadline },
    ] },
    { id: 'org', label: 'Who runs it', options: topOrgs.map((o) => ({ id: o, label: o, test: (l) => l.org === o }))
      .concat(topOrgs.length && listings.some((l) => !topSet.has(l.org)) ? [{ id: '__other', label: 'Other groups', test: (l) => !topSet.has(l.org) }] : []) },
    { id: 'source', label: 'Checked by', options: [
      { id: 'curated', label: 'Hand-checked by us', test: (l) => l.source === 'curated' },
      { id: 'feed', label: 'Official listing feeds', test: (l) => l.source !== 'curated' },
    ] },
  ];
  return groups
    .map((g) => ({ ...g, options: g.options.filter((o) => listings.some(o.test)) }))
    .filter((g) => g.options.length >= 2);
}

// state: { [groupId]: Set(optionId) }
function passes(l, groups, state, skipGroup = null) {
  for (const g of groups) {
    if (g.id === skipGroup) continue;
    const picked = state[g.id];
    if (!picked?.size) continue;
    if (!g.options.some((o) => picked.has(o.id) && o.test(l))) return false;
  }
  return true;
}

export function applyFilters(items, groups, state, get = (x) => x) {
  return items.filter((x) => passes(get(x), groups, state));
}

// How many listings each option would show, given the picks in the other groups.
export function optionCounts(listings, groups, state) {
  const counts = {};
  for (const g of groups) {
    const pool = listings.filter((l) => passes(l, groups, state, g.id));
    counts[g.id] = Object.fromEntries(g.options.map((o) => [o.id, pool.filter(o.test).length]));
  }
  return counts;
}

export const pickedCount = (state) => Object.values(state).reduce((n, s) => n + (s?.size ?? 0), 0);

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function filtersHtml(groups, state, counts) {
  const group = (g) => {
    const n = state[g.id]?.size ?? 0;
    const opts = g.options.map((o, i) => {
      const k = counts[g.id][o.id];
      const on = state[g.id]?.has(o.id);
      return `<label class="filter-opt${!k && !on ? ' empty' : ''}"><input type="checkbox" data-group="${esc(g.id)}" data-opt="${esc(o.id)}" id="f-${esc(g.id)}-${i}"${on ? ' checked' : ''}>
        <span class="filter-name">${esc(o.label)}</span><span class="filter-n" data-n="${esc(g.id)}|${esc(o.id)}">${k}<span class="sr-only"> listings</span></span></label>`;
    }).join('');
    return `<details class="filter-group" data-group="${esc(g.id)}">
      <summary><span class="filter-label">${esc(g.label)}</span><span class="filter-badge"${n ? '' : ' hidden'}>${n}<span class="sr-only"> picked</span></span></summary>
      <fieldset class="filter-pop"><legend class="sr-only">${esc(g.label)}</legend>${opts}</fieldset>
    </details>`;
  };
  return `<section class="filters" aria-label="Filter these listings">
    <div class="filter-bar"><span class="filter-title">Filter by</span>${groups.map(group).join('')}
      <button type="button" class="filter-clear"${pickedCount(state) ? '' : ' hidden'}>Clear filters</button></div>
    <p class="filter-status" role="status"></p>
  </section>`;
}

// Puts new counts and badges into an existing filter panel without rebuilding it (keeps focus where it is).
export function updateFiltersUi(root, groups, state, counts, shown, total) {
  for (const g of groups) {
    const n = state[g.id]?.size ?? 0;
    const badge = root.querySelector(`.filter-group[data-group="${CSS.escape(g.id)}"] .filter-badge`);
    if (badge) { badge.hidden = !n; badge.firstChild.nodeValue = String(n); }
    for (const o of g.options) {
      const el = root.querySelector(`[data-n="${CSS.escape(`${g.id}|${o.id}`)}"]`);
      if (!el) continue;
      const k = counts[g.id][o.id];
      el.firstChild.nodeValue = String(k);
      el.closest('.filter-opt').classList.toggle('empty', !k && !state[g.id]?.has(o.id));
    }
  }
  root.querySelector('.filter-clear').hidden = !pickedCount(state);
  root.querySelector('.filter-status').textContent = pickedCount(state)
    ? `Showing ${shown} of ${total} listing${total === 1 ? '' : 's'}`
    : '';
}
