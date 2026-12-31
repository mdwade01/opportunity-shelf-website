import * as THREE from 'three';
import { VIEWS } from '../camera.js';
import { facing } from '../rig.js';
import { CATEGORIES, RADII } from '../config.js';
import { shelfFor, gradesLabel, formatLabel, whereLabel, stamp, longDate } from '../opportunities.js';
import { store } from '../store.js';
import { loadCareers, careersFor, careerUrl } from '../careers.js';
import { screenRect, morphIn, morphOut, growFrom, shrinkInto } from '../morph.js';
import { buildGroups, applyFilters, optionCounts, filtersHtml, updateFiltersUi } from '../shelf-filters.js';

// Pressing the status button: save it, take it back off, or move it along. Saved moves to Applied with the Apply? link beside it.
const STATUS_FLOW = { undefined: 'saved', saved: undefined, progress: 'applied', applied: undefined };
// Stored keys stay saved / progress / applied; people see them as Saved / Applied / Submitted (the account panel uses the same words).
const STATUS_LABEL = { undefined: 'Save for later', saved: 'Saved', progress: 'Applied. Mark submitted', applied: 'Submitted. Clear' };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createShelf(ctx) {
  const { stage, world, rig, cam } = ctx;
  const intro = document.getElementById('shelf-intro');
  const list = document.getElementById('book-list');
  const page = document.getElementById('page-category');
  const tip = document.getElementById('tip');
  const raycaster = new THREE.Raycaster();
  const bookMeshes = Object.values(world.books);
  const tweens = new Map(); // book -> { from, to, t }
  let hovered = null;
  let openCat = null;
  const filterState = {}; // category -> { group id: Set of picked option ids }, kept while the page is open
  // A click outside an open filter list closes it.
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('.filter-group')) page.querySelectorAll('.filter-group[open]').forEach((d) => { d.open = false; });
  });

  list.innerHTML = CATEGORIES.map((c) => `<li><a href="#/shelf/${c.id}" data-cat="${c.id}" style="--c:${c.color}">${c.plural}</a></li>`).join('');
  const listLinks = [...list.querySelectorAll('a')];
  listLinks.forEach((a) => {
    a.addEventListener('mouseenter', () => highlight(a.dataset.cat));
    a.addEventListener('focus', () => highlight(a.dataset.cat));
    a.addEventListener('mouseleave', () => highlight(null));
    a.addEventListener('blur', () => highlight(null));
  });

  function setGlow(level) {
    for (const b of bookMeshes) b.userData.glow.forEach((m) => { m.emissiveIntensity = level; });
  }

  function highlight(cat) {
    if (cat === hovered) return;
    hovered = cat;
    stage.outline.selectedObjects = cat ? [world.books[cat]] : bookMeshes;
    document.body.classList.toggle('hovering', !!cat);
    listLinks.forEach((a) => a.classList.toggle('lit', a.dataset.cat === cat));
    if (!cat) tip.hidden = true;
  }

  // Slide a book out toward the reader (or back onto the shelf).
  function pull(cat, out) {
    const b = world.books[cat];
    const to = b.userData.home.clone();
    const rot = out ? -0.35 : 0;
    if (out) { to.z -= 1.6; to.y += 0.25; }
    if (reducedMotion()) { b.position.copy(to); b.rotation.y = rot; return Promise.resolve(); }
    return new Promise((resolve) => tweens.set(b, { from: b.position.clone(), to, r0: b.rotation.y, r1: rot, t: 0, resolve }));
  }

  function trackerLine() {
    const c = store.counts();
    return `Tracker: ${c.saved} saved, ${c.progress} applied, ${c.applied} submitted`;
  }

  function matchedChips() {
    const p = store.get().prefs;
    const chips = [];
    const chip = (tint, text) => `<span class="chip" style="--bg:var(--t-${tint});--fg:var(--f-${tint})">${text}</span>`;
    if (p.grade) chips.push(chip('amber', p.grade));
    p.interests.slice(0, 3).forEach((i) => chips.push(chip('blue', escapeHtml(i))));
    if (p.zip && p.radius) {
      const r = RADII.find((x) => x.value === p.radius);
      chips.push(chip('pink', p.radius === 'virtual' ? 'Virtual only' : `Within ${r.label} of ${p.zip}`));
    } else if (p.zip) chips.push(chip('pink', `Near ${p.zip}`));
    if (p.goal) chips.push(chip('green', `Goal: ${goalLabel(p.goal)}`));
    return chips.length ? chips.join('') : '<span>Nothing yet. Tell the mirror your grade and interests, and add your ZIP on the map, to see matches here.</span>';
  }

  let showAll = false;
  let renderingFor = null;

  async function loadShelf(cat) {
    try { return await shelfFor(cat, store.get().prefs); }
    catch { return { fits: [], others: [], today: '', data: null, error: "The listings didn't load. Check your connection and open this book again." }; }
  }

  // "Careers to explore" under the Matched to bar: O*NET careers that fit the visitor's interests.
  // Shown only when there are interests and the careers file loads; otherwise the page looks as before.
  async function showCareers(cat) {
    const box = page.querySelector('#careers');
    const interests = store.get().prefs.interests;
    if (!box || !interests.length) return;
    let doc;
    try { doc = await loadCareers(); } catch { return; }
    if (cat !== renderingFor || !box.isConnected) return;
    const picks = careersFor(doc, interests);
    if (!picks.length) return;
    box.innerHTML = `<h3 id="careers-title">Careers to explore</h3>
      <p class="careers-why">Jobs that use your interests in ${escapeHtml(interests.slice(0, 3).join(', '))}. Each link opens the career on My Next Move.</p>
      <ul>${picks.map((p) => `<li><a href="${careerUrl(p.code)}" target="_blank" rel="noopener">${escapeHtml(p.title)}</a>${p.bright ? '<span class="bright" title="Lots of job openings are expected">Bright outlook</span>' : ''}</li>`).join('')}</ul>
      <p class="careers-credit">This site incorporates information from <a href="${doc.credit?.url ?? 'https://services.onetcenter.org/'}" target="_blank" rel="noopener">O*NET Web Services</a> by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). O*NET&reg; is a trademark of USDOL/ETA.</p>`;
    box.hidden = false;
  }

  async function renderCategory(cat) {
    renderingFor = cat;
    const c = CATEGORIES.find((x) => x.id === cat);
    const tracker = store.get().tracker;
    const fillers = [['#5E6B3A', 150, 34], ['#B26A45', 176, 40], ['#7E9A8C', 140, 30], ['#C9B27E', 130, 36], ['#8A5A3B', 168, 30], ['#5E6B3A', 120, 42], ['#7A8F86', 158, 30]];
    let fi = 0;
    const spines = CATEGORIES.map((x, i) => {
      const filler = fillers[fi++ % fillers.length];
      return `<span class="spine filler" style="--c:${filler[0]};--h:${filler[1]}px;--w:${filler[2]}px" aria-hidden="true"></span>
        <a class="spine" data-cat="${x.id}" href="#/shelf/${x.id}" style="--c:${x.color};--h:${172 + (i % 2) * 14}px" ${x.id === cat ? 'aria-current="page"' : ''}>${x.label}</a>`;
    }).join('') + '<span class="spine filler" style="--c:#7E9A8C;--h:150px;--w:36px" aria-hidden="true"></span>';

    const shelf = await loadShelf(cat);
    if (cat !== renderingFor) return; // the visitor already switched to another book
    const shown = showAll ? [...shelf.fits, ...shelf.others] : shelf.fits;
    const listings = shown.map((m) => m.listing);
    const groups = buildGroups(listings, shelf.today);
    const state = (filterState[cat] ??= {});
    // Forget picks for options this shelf no longer has (for example after "Show only listings that fit me").
    for (const g of Object.keys(state)) {
      const ids = new Set(groups.find((x) => x.id === g)?.options.map((o) => o.id) ?? []);
      for (const id of state[g]) if (!ids.has(id)) state[g].delete(id);
    }

    const counts = store.counts();
    page.innerHTML = `<div class="cat-wrap">
      <div class="cat-top">
        <h2 class="cat-title" id="cat-title">Bookshelf of Opportunities</h2>
        <p class="tracker" aria-label="Your tracker"><span><b>${counts.saved}</b> saved</span><span><b>${counts.progress}</b> applied</span><span><b>${counts.applied}</b> submitted</span></p>
      </div>
      <div class="cat-shelf-row">
        <nav class="mini-shelf" aria-label="Switch category">${spines}</nav>
        <div class="cat-about"><h3>${c.label}</h3><p>${c.blurb}</p></div>
      </div>
      <div class="matched"><span>Matched to</span>${matchedChips()}<span class="links"><a href="#/mirror">Edit in the mirror</a><a href="#/map">Change location</a></span></div>
      <section class="careers" id="careers" aria-labelledby="careers-title" hidden></section>
      ${shelf.error ? `<p class="shelf-empty" role="status">${shelf.error}</p>` : ''}
      ${!shelf.error && !shelf.fits.length ? `<p class="shelf-empty" role="status">Nothing on this shelf fits your answers yet.${shelf.others.length ? ` There ${shelf.others.length === 1 ? 'is 1 listing' : `are ${shelf.others.length} listings`} for other grades, places or interests.` : ' New listings are added as they open, so check back soon.'}</p>` : ''}
      ${shown.length > 1 && groups.length ? filtersHtml(groups, state, optionCounts(listings, groups, state)) : ''}
      <p class="shelf-empty filter-empty" role="status" hidden>No listings match these filters. Clear a filter to see more.</p>
      <div class="cards"></div>
      ${shelf.others.length ? `<button type="button" class="show-all" aria-pressed="${showAll}">${showAll ? 'Show only listings that fit me' : `Show ${shelf.fits.length ? `${shelf.others.length} more that don't fit my answers` : `all ${shelf.others.length} on this shelf`}`}</button>` : ''}
      ${shelf.data ? `<p class="shelf-note">Updated ${longDate(shelf.data.today)}. Dates and rules can change, so check the official site before you apply. Never pay money to apply for a scholarship. Listings come from ${sourceList(shelf.data.sources)}.</p>` : ''}
    </div>`;

    showCareers(cat);

    page.querySelector('.show-all')?.addEventListener('click', async () => {
      showAll = !showAll;
      const y = page.scrollTop;
      await renderCategory(cat);
      page.scrollTop = y;
      page.querySelector('.show-all')?.focus({ preventScroll: true });
    });

    // Moves one listing to a new status and redraws only that card's buttons.
    const setStatus = (id, next) => {
      store.setStatus(id, next);
      const actions = [...page.querySelectorAll('.cards .lib-card')].find((el) => el.dataset.id === id)?.querySelector('.card-actions');
      if (actions) {
        actions.innerHTML = actionsHtml(listings.find((l) => l.id === id), next);
        actions.querySelector('.status-btn').focus({ preventScroll: true });
      }
      const k = store.counts();
      page.querySelector('.tracker').innerHTML = `<span><b>${k.saved}</b> saved</span><span><b>${k.progress}</b> applied</span><span><b>${k.applied}</b> submitted</span>`;
    };

    // Cards, drawn again whenever a filter changes. The filter panel stays put so focus doesn't jump.
    const cardsEl = page.querySelector('.cards');
    const filtersEl = page.querySelector('.filters');
    const onAction = (e) => {
      const el = e.target.closest('.status-btn, .apply-btn, .apply-undo');
      if (!el) return;
      const { id } = el.closest('.lib-card').dataset;
      // Opening the application counts as applying. The link itself opens the new tab, so wait until it has.
      if (el.matches('.apply-btn')) { if (e.button < 2) setTimeout(() => setStatus(id, 'progress')); }
      else if (e.type === 'click') setStatus(id, el.matches('.apply-undo') ? 'saved' : STATUS_FLOW[store.get().tracker[id]]);
    };
    cardsEl.addEventListener('click', onAction);
    cardsEl.addEventListener('auxclick', onAction); // a middle click opens the link too
    const draw = () => {
      const visible = applyFilters(shown, groups, state, (m) => m.listing);
      const now = store.get().tracker;
      cardsEl.innerHTML = visible.map((m, i) => card(m, c, i, now, shelf.today)).join('');
      page.querySelector('.filter-empty').hidden = !(shown.length && !visible.length);
      if (filtersEl) updateFiltersUi(filtersEl, groups, state, optionCounts(listings, groups, state), visible.length, shown.length);
    };
    draw();
    if (filtersEl) {
      filtersEl.addEventListener('change', (e) => {
        const box = e.target.closest('input[data-group]');
        if (!box) return;
        const set = (state[box.dataset.group] ??= new Set());
        if (box.checked) set.add(box.dataset.opt); else set.delete(box.dataset.opt);
        draw();
      });
      filtersEl.querySelector('.filter-clear').addEventListener('click', () => {
        for (const k of Object.keys(state)) delete state[k];
        filtersEl.querySelectorAll('input[data-group]').forEach((b) => { b.checked = false; });
        filtersEl.querySelectorAll('.filter-group[open]').forEach((d) => { d.open = false; });
        draw();
        filtersEl.querySelector('summary')?.focus({ preventScroll: true });
      });
      // One list open at a time; Escape closes it and puts focus back on its button.
      filtersEl.querySelectorAll('.filter-group').forEach((d) => d.addEventListener('toggle', () => {
        if (d.open) filtersEl.querySelectorAll('.filter-group[open]').forEach((o) => { if (o !== d) o.open = false; });
      }));
      filtersEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const open = filtersEl.querySelector('.filter-group[open]');
        if (open) { open.open = false; open.querySelector('summary').focus(); e.stopPropagation(); }
      });
    }
  }

  async function goToShelfView() {
    const v = VIEWS.shelf;
    await Promise.all([cam.fly(v.pos, v.target), rig.walkTo(v.rig.x, v.rig.z, facing(v.rig.x, v.rig.z, ...v.rig.face))]);
  }

  return {
    async enter(sub, from) {
      setGlow(0.55);
      document.getElementById('tracker-line-shelf').textContent = trackerLine();
      if (sub) return this.openCategory(sub, from);
      if (from !== 'shelf') {
        stage.outline.selectedObjects = [];
        await goToShelfView();
      }
      if (openCat) {
        await morphOut(page, screenRect(world.books[openCat], stage.camera, stage.renderer.domElement), catColor(openCat));
        await pull(openCat, false);
        openCat = null;
      }
      intro.hidden = false;
      stage.outline.selectedObjects = bookMeshes;
      await growFrom([intro], screenRect(bookMeshes, stage.camera, stage.renderer.domElement));
      intro.querySelector('a')?.focus({ preventScroll: true });
    },

    async openCategory(cat, from) {
      if (!CATEGORIES.some((c) => c.id === cat)) { location.hash = '#/shelf'; return; }
      if (openCat && openCat !== cat) {
        // Switching books from inside the page: swap which one is pulled out, re-render in place.
        pull(openCat, false);
        pull(cat, true);
        openCat = cat;
        showAll = false;
        await renderCategory(cat);
        page.scrollTop = 0;
        page.querySelector('.spine[aria-current]')?.focus({ preventScroll: true });
        return;
      }
      if (from !== 'shelf') await goToShelfView();
      intro.hidden = true;
      highlight(null);
      stage.outline.selectedObjects = [world.books[cat]];
      openCat = cat;
      showAll = false;
      await Promise.all([pull(cat, true), renderCategory(cat)]);
      await morphIn(page, screenRect(world.books[cat], stage.camera, stage.renderer.domElement), catColor(cat));
      page.querySelector('.spine[aria-current]')?.focus({ preventScroll: true });
    },

    async leave(to) {
      highlight(null);
      tip.hidden = true;
      if (!intro.hidden) {
        await shrinkInto([intro], screenRect(bookMeshes, stage.camera, stage.renderer.domElement));
        intro.hidden = true; intro.getAnimations().forEach((a) => a.cancel());
      }
      if (to !== 'shelf' && openCat) {
        await morphOut(page, screenRect(world.books[openCat], stage.camera, stage.renderer.domElement), catColor(openCat));
        pull(openCat, false);
        openCat = null;
      }
      if (to !== 'shelf') { setGlow(0.25); stage.outline.selectedObjects = []; }
    },

    onMove(e, ndc) {
      if (openCat || cam.flying) return;
      raycaster.setFromCamera(ndc, stage.camera);
      const hit = raycaster.intersectObjects(bookMeshes, false)[0];
      const cat = hit?.object.userData.category ?? null;
      highlight(cat);
      if (cat) {
        const c = CATEGORIES.find((x) => x.id === cat);
        tip.innerHTML = `<strong>${c.plural}</strong>${c.blurb}`;
        tip.hidden = false;
        tip.style.left = tip.style.top = '0';
        tip.style.transform = `translate(${Math.min(e.clientX + 18, innerWidth - tip.offsetWidth - 12)}px, ${Math.min(e.clientY + 18, innerHeight - tip.offsetHeight - 12)}px)`;
      } else {
        stage.outline.selectedObjects = bookMeshes;
      }
    },

    onClick() { if (hovered && !openCat) location.hash = `#/shelf/${hovered}`; },

    update(dt) {
      for (const [b, tw] of tweens) {
        tw.t = Math.min(1, tw.t + dt / 0.55);
        const e = 1 - (1 - tw.t) ** 3;
        b.position.lerpVectors(tw.from, tw.to, e);
        b.rotation.y = THREE.MathUtils.lerp(tw.r0, tw.r1, e);
        if (tw.t >= 1) { tweens.delete(b); tw.resolve(); }
      }
    },
  };
}

const catColor = (id) => CATEGORIES.find((c) => c.id === id).color;
const goalLabel = (id) => ({ 'dream-college': 'dream college', resume: 'more resume experience', scores: 'higher scores' }[id] ?? id);
const escapeHtml = (s) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// The buttons at the bottom of a card. Once a listing is saved, Apply? shows up beside Saved: it opens the
// application page (applyUrl, or the official page when there's no separate one) and marks the listing applied.
function actionsHtml(l, status) {
  const title = escapeHtml(l.title);
  return `<button class="status-btn" type="button" data-id="${escapeHtml(l.id)}" data-status="${status ?? ''}"${status === 'saved' ? ` aria-label="Saved. Remove ${title} from your saved list"` : ''}>${STATUS_LABEL[status]}</button>
      ${status === 'saved' ? `<a class="apply-btn" href="${escapeHtml(l.applyUrl || l.url)}" target="_blank" rel="noopener" aria-label="Apply? Opens the application for ${title} in a new tab and marks it applied">Apply?</a>` : ''}
      <a class="source-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener" aria-label="Official site for ${title} (opens in a new tab)">Official site</a>
      ${status === 'progress' ? `<p class="apply-note">Didn’t apply yet? <button type="button" class="apply-undo" aria-label="Move ${title} back to Saved">Move back to Saved</button></p>` : ''}`;
}

// One library card for a listing. `m` comes from matchOne(): it says whether it fits and why.
function card(m, c, i, tracker, today) {
  const l = m.listing;
  const status = tracker[l.id];
  const st = stamp(l, today);
  const rows = [
    ['Cost', `<span class="cost ${l.free ? 'free' : 'paid'}">${escapeHtml(l.cost || 'See site')}</span>`],
    l.award ? ['Award', escapeHtml(l.award)] : null,
    ['Where', escapeHtml(whereLabel(l, m))],
    ['Who', escapeHtml(gradesLabel(l.grades, l.outOnly))],
    l.runs ? ['When', escapeHtml(l.runs)] : null,
  ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const source = l.source === 'curated' ? `Hand-checked by Opportunity Shelf on ${longDate(l.lastVerified)}.` : `From ${escapeHtml(SOURCE_NAMES[l.source] ?? l.source)}, updated ${longDate(l.lastVerified)}.`;
  return `<article class="lib-card${m.fits ? '' : ' unfit'}" data-cat="${c.id}" data-id="${escapeHtml(l.id)}" style="--c:${c.color}">
    <div class="band"></div>
    <div class="row1"><span class="tag">${c.label}</span><span class="format">${formatLabel(l)}</span></div>
    <h3>${escapeHtml(l.title)}</h3>
    <p class="org">${escapeHtml(l.org)}</p>
    <div class="stamp" aria-label="${escapeHtml(st.label)}"><small>${st.small}</small>${st.big}</div>
    ${st.soon ? `<p class="soon">${st.soon}</p>` : ''}
    <p class="card-summary">${escapeHtml(l.summary)}</p>
    ${m.fits && m.why.length ? `<p class="card-why">${m.why.map(escapeHtml).join('. ')}.</p>` : ''}
    ${!m.fits ? `<p class="card-unfit">Not a fit: ${escapeHtml(m.reason)}.</p>` : ''}
    <dl>${rows}</dl>
    ${l.eligibility ? `<p class="card-rules">${escapeHtml(l.eligibility)}</p>` : ''}
    ${l.deadlineNote ? `<p class="card-rules">${escapeHtml(l.deadlineNote)}</p>` : ''}
    <div class="card-actions">
      ${actionsHtml(l, status)}
    </div>
    <p class="verified">${source}</p>
  </article>`;
}

const SOURCE_NAMES = { usajobs: 'USAJOBS', careeronestop: 'CareerOneStop', volunteermatch: 'VolunteerMatch (Powered by VolunteerMatch)', 'microsoft-learn': 'Microsoft Learn', openlearn: 'OpenLearn, The Open University', greenhouse: "the employer's job board", lever: "the employer's job board", ashby: "the employer's job board", codeforces: 'Codeforces', nps: 'the National Park Service (nps.gov)' };
const sourceList = (sources) => sources.filter((s) => s.count).map((s) => s.url
  ? `<a href="${s.url}" target="_blank" rel="noopener">${escapeHtml(s.name)}</a>`
  : escapeHtml(s.name)).join(', ') || 'our own checks';
