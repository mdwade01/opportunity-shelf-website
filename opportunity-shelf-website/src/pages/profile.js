import '../profile.css';
import { morphIn, morphOut } from '../morph.js';
import { CATEGORIES, RADII } from '../config.js';
import { store } from '../store.js';
import { loadOpportunities, current, stamp, shortDate, todayET } from '../opportunities.js';

// The profile page: who's signed in and their map and mirror answers on one side, and the opportunities
// they saved or applied to on the other. Applied ones ask "Did you get in?" so people can keep track.
// Signed-out people who follow a link here see the same lists from this device and a way to log in.
const WOOD = '#6B3F22';
const GOAL = { 'dream-college': 'Dream college', resume: 'More resume experience', scores: 'Higher scores or grades' };
const PERSON = '<svg class="pf-person" viewBox="0 0 104 100" aria-hidden="true"><rect x="8" y="58" width="88" height="42" rx="6" fill="#D9A766"/><rect x="24" y="58" width="56" height="42" fill="#C8944F"/><rect x="27" y="8" width="50" height="50" rx="12" fill="#A9ADB1"/><rect x="39" y="28" width="6" height="10" rx="3" fill="#2B1A10"/><rect x="59" y="28" width="6" height="10" rx="3" fill="#2B1A10"/><path d="M42 45q10 7 20 0" fill="none" stroke="#2B1A10" stroke-width="3" stroke-linecap="round"/></svg>';
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// You win a scholarship or a competition; you get into everything else.
const isPrize = (category) => category === 'scholarship' || category === 'competition';

export function createProfile({ account, goHome }) {
  const page = document.getElementById('page-profile');
  const avatarBtn = document.getElementById('account-btn');
  let tab = 'saved'; // tracker status being shown: 'saved' or 'progress' (Applied)
  let listings = null; // id -> listing on the shelf today; null until loaded
  let failed = false;
  let problem = ''; // why deleting the account didn't work

  page.innerHTML = `<div class="pf-wrap">
    <h2 class="pf-title" id="profile-title" tabindex="-1">Your profile</h2>
    <div class="pf-cols">
      <section class="pf-card" id="pf-about" aria-label="About you"></section>
      <section class="pf-sheet" aria-labelledby="pf-opps">
        <div class="pf-top">
          <h3 class="pf-h" id="pf-opps">Your opportunities</h3>
          <div class="pf-tabs" role="group" aria-label="Which list to show">
            <button type="button" data-tab="saved"></button><button type="button" data-tab="progress"></button>
          </div>
        </div>
        <p class="pf-hint" id="pf-hint" role="status"></p>
        <ul class="pf-rows" id="pf-rows"></ul>
        <p class="pf-more"><a href="#/shelf">Find more on the bookshelf</a></p>
      </section>
    </div>
  </div>`;
  const about = page.querySelector('#pf-about'), rows = page.querySelector('#pf-rows'), hint = page.querySelector('#pf-hint');

  function drawAbout() {
    const { user, loading, error } = account()?.profile() ?? { loading: true };
    const p = store.get().prefs;
    const r = RADII.find((x) => x.value === p.radius);
    const near = p.radius === 'virtual' ? 'Virtual only' : p.zip ? (r ? `Within ${r.label} of ${p.zip}` : p.zip) : '';
    const goal = p.goal ? (p.goal === 'dream-college' && p.college ? `Dream college: ${p.college}` : GOAL[p.goal] ?? p.goal) : '';
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v ? escapeHtml(v) : 'Not set yet'}</dd></div>`;
    const name = user ? user.name : loading ? 'Loading…' : 'Not logged in';
    const sub = user ? user.email : loading ? '' : 'Your lists are saved on this device only.';
    about.innerHTML = `<div class="pf-id">${PERSON}<div><h3 class="pf-name" id="account-username">${escapeHtml(name)}</h3><p id="account-email">${escapeHtml(sub)}</p></div></div>
      <div class="pf-body">
        <dl>${row('Grade', p.grade)}${row('Goal', goal)}${row('Near', near)}</dl>
        <div><h4>Interests</h4>${p.interests.length ? `<ul class="pf-chips">${p.interests.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` : '<p>Not set yet</p>'}</div>
        <div class="pf-links"><a href="#/mirror">Edit in the mirror</a><a href="#/map">Change location</a></div>
        ${user ? `<div class="pf-account">
          <button type="button" class="pf-logout" id="account-logout">Log out</button>
          <button type="button" class="pf-delete" id="account-delete">Delete my account</button>
        </div>` : loading ? '' : '<div class="pf-account"><button type="button" class="pf-login" id="pf-login">Log in or sign up</button></div>'}
        <p class="pf-error" role="alert">${escapeHtml(problem || error || '')}</p>
      </div>`;
  }

  // Everything on one list, ready to draw. Listings that closed keep the name saved in store.details.
  function items(status) {
    const { tracker, results, details } = store.get();
    const today = todayET();
    return Object.keys(tracker).filter((id) => tracker[id] === status).map((id) => {
      const live = listings?.get(id);
      const l = live ? current(live, today) : details[id];
      const deadline = l?.deadline || '';
      return {
        id, live: live && l, deadline, result: results[id], today,
        title: l?.title ?? 'A listing that left the shelf', org: l?.org ?? '',
        category: CATEGORIES.find((c) => c.id === (l?.category ?? id.split('-')[0])),
        closed: Boolean(deadline && deadline < today) || Boolean(listings && !live),
      };
    }).sort((a, b) => Number(Boolean(a.result)) - Number(Boolean(b.result)) || Number(a.closed) - Number(b.closed)
      || (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.title.localeCompare(b.title));
  }

  function rowHtml(x) {
    const title = escapeHtml(x.title);
    const st = x.closed || !x.live ? { small: x.closed ? 'Closed' : 'Apply by', big: x.deadline ? shortDate(x.deadline) : x.closed ? '' : '…' } : stamp(x.live, x.today);
    const prize = isPrize(x.category?.id);
    let act;
    if (tab === 'saved') {
      act = `${x.live && !x.closed ? `<a class="pf-apply" data-act="apply" href="${escapeHtml(x.live.applyUrl || x.live.url)}" target="_blank" rel="noopener" aria-label="Apply? Opens the application for ${title} in a new tab and marks it applied">Apply?</a>` : ''}
        <button type="button" class="pf-link" data-act="remove" aria-label="Remove ${title}">Remove</button>`;
    } else if (!x.result) {
      const ask = prize ? 'Did you win?' : 'Did you get in?';
      act = `<div class="pf-ask" role="group" aria-label="${ask} ${title}"><span>${ask}</span><div><button type="button" class="pf-yes" data-act="yes">${prize ? 'I won' : 'I got in'}</button><button type="button" class="pf-no" data-act="no">Denied</button></div></div>
        <button type="button" class="pf-link" data-act="back" aria-label="Move ${title} back to Saved">Move back to Saved</button>`;
    } else {
      act = `<span class="pf-result" data-result="${x.result}">${x.result === 'yes' ? (prize ? 'Won' : 'Got in') : 'Denied'}</span>
        <button type="button" class="pf-link" data-act="again" aria-label="Change answer for ${title}">Change answer</button>`;
    }
    return `<li data-id="${escapeHtml(x.id)}">
      <div class="pf-stamp"><small>${st.small}</small>${st.big}</div>
      <div class="pf-what">
        <p class="pf-tags">${x.category ? `<span class="pf-tag" data-cat="${x.category.id}">${x.category.label}</span>` : ''}${st.soon ? `<span class="pf-soon">${st.soon}</span>` : ''}</p>
        <h4>${x.live ? `<a href="${escapeHtml(x.live.url)}" target="_blank" rel="noopener">${title}<span class="sr"> (official site, opens in a new tab)</span></a>` : title}</h4>
        ${x.org ? `<p>${escapeHtml(x.org)}</p>` : ''}
      </div>
      <div class="pf-act">${act}</div>
    </li>`;
  }

  function drawList() {
    const c = store.counts();
    page.querySelectorAll('.pf-tabs button').forEach((b) => {
      b.textContent = `${b.dataset.tab === 'saved' ? 'Saved' : 'Applied'} ${c[b.dataset.tab]}`;
      b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    });
    const list = items(tab);
    const n = (r) => list.filter((x) => x.result === r).length;
    const text = failed ? 'The listings didn’t load, so some details are missing. Check your connection and refresh the page.'
      : tab === 'saved' ? (list.length ? 'The next deadline is at the top.' : '')
        : list.length ? `${n(undefined)} waiting to hear back, ${n('yes')} accepted or won, ${n('no')} denied.` : '';
    if (hint.textContent !== text) hint.textContent = text;
    rows.innerHTML = list.map(rowHtml).join('') || `<li class="pf-empty">${tab === 'saved'
      ? 'Nothing saved yet. Pull a book off the shelf and press Save for later.'
      : 'Nothing here yet. Press Apply? on something you saved and it moves here.'}</li>`;
  }

  const draw = () => { if (!page.hidden) { drawAbout(); drawList(); } };
  store.subscribe(draw);
  addEventListener('account-change', () => { if (!page.hidden) drawAbout(); });

  async function load() {
    if (listings) return;
    try {
      const data = await loadOpportunities();
      listings = new Map(data.listings.map((l) => [l.id, l]));
      failed = false;
      store.remember(data.listings);
    } catch { failed = true; }
    draw();
  }

  // After a press the row is drawn again (or leaves the list), so put focus somewhere that makes sense.
  function focusRow(id, act) {
    const row = [...rows.children].find((el) => el.dataset.id === id);
    (row?.querySelector(`[data-act="${act}"]`) ?? page.querySelector('.pf-tabs [aria-pressed="true"]')).focus({ preventScroll: true });
  }
  function onRow(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const { id } = el.closest('li').dataset;
    const { act } = el.dataset;
    // Opening the application counts as applying. The link itself opens the new tab, so wait until it has.
    if (act === 'apply') { if (e.button < 2) setTimeout(() => { store.setStatus(id, 'progress'); focusRow(id); }); return; }
    if (e.type !== 'click') return;
    if (act === 'remove') store.setStatus(id, undefined);
    if (act === 'back') store.setStatus(id, 'saved');
    if (act === 'yes' || act === 'no') store.setResult(id, act);
    if (act === 'again') store.setResult(id, undefined);
    focusRow(id, act === 'again' ? 'yes' : 'again');
  }
  rows.addEventListener('click', onRow);
  rows.addEventListener('auxclick', onRow); // a middle click opens the link too
  page.querySelector('.pf-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { tab = b.dataset.tab; drawList(); }
  });
  about.addEventListener('click', async (e) => {
    const { id } = e.target.closest('button') ?? {};
    if (id === 'account-logout') account().logout();
    if (id === 'pf-login') { await goHome(); account().open('login'); }
    if (id === 'account-delete') { problem = (await account().deleteAccount()) ?? ''; if (problem) drawAbout(); }
  });

  // It grows out of the profile icon in the corner, and goes back into it.
  const from = () => avatarBtn.getBoundingClientRect();
  return {
    async enter() {
      problem = '';
      page.hidden = false;
      draw();
      page.scrollTop = 0;
      load();
      await morphIn(page, from(), WOOD);
      page.querySelector('#profile-title').focus({ preventScroll: true });
    },
    async leave() { await morphOut(page, from(), WOOD); },
  };
}
