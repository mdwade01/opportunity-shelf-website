import { morphIn, morphOut } from '../morph.js';

// About: a book on the wood background. It arrives closed, the cover swings open to the mission, and
// the pages turn through Morgan, how it works, where opportunities come from and what's next. Turning
// past the last page closes the book on its back cover. Spread n means the first n leaves have turned:
// 0 is closed on the front cover, leaves.length is closed on the back cover.
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const WOOD = '#6B3F22';

export function createAbout() {
  const page = document.getElementById('page-about');
  const book = document.getElementById('about-book');
  const leaves = [...book.querySelectorAll('.leaf')];
  const prev = document.getElementById('book-prev');
  const next = document.getElementById('book-next');
  const LAST = leaves.length;
  let spread = 0;

  // The handwriting grows until it fills its page: the largest size whose lines still fit the paper's height.
  const fitPages = [...book.querySelectorAll('.paper[data-fit]')];
  function fitOne(paper) {
    const hand = [...paper.querySelectorAll('.book-hand')];
    const cs = getComputedStyle(paper);
    const room = paper.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const used = () => hand.reduce((sum, el) => sum + el.offsetHeight + parseFloat(getComputedStyle(el).marginTop), 0);
    let lo = 6, hi = 120;
    while (hi - lo > 0.25) {
      const mid = (lo + hi) / 2;
      hand.forEach((el) => { el.style.fontSize = mid + 'px'; });
      if (used() <= room * 0.99) lo = mid; else hi = mid;
    }
    hand.forEach((el) => { el.style.fontSize = lo + 'px'; });
  }
  function fit() {
    if (page.hidden) return;
    if (innerWidth <= 700) { // phones stack the pages, so the CSS size is used there
      fitPages.forEach((p) => p.querySelectorAll('.book-hand').forEach((el) => { el.style.fontSize = ''; }));
      return;
    }
    fitPages.forEach(fitOne);
  }
  new ResizeObserver(fit).observe(book);
  document.fonts?.ready.then(fit);

  const fromTitle = () => {
    const r = document.getElementById('site-title').getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };

  // Leaves stack so the next one to turn is always on top: unturned in reverse order, turned in order.
  function stack(turning) {
    leaves.forEach((leaf, i) => {
      leaf.style.zIndex = leaf === turning ? 10 : leaf.hasAttribute('data-flipped') ? i + 1 : leaves.length - i + 1;
    });
  }

  function show(n) {
    const target = Math.max(0, Math.min(LAST, n));
    if (target === spread) return;
    const forward = target > spread;
    const leaf = leaves[forward ? spread : target];
    spread = target;
    book.dataset.spread = String(spread);
    book.dataset.closed = spread === 0 ? 'front' : spread === LAST ? 'end' : '';
    leaf.toggleAttribute('data-flipped', forward);
    stack(leaf);
    if (!reducedMotion()) {
      leaf.classList.remove('turning'); void leaf.offsetWidth; leaf.classList.add('turning');
    }
    setTimeout(() => { leaf.classList.remove('turning'); stack(null); }, reducedMotion() ? 0 : 1150);
    prev.disabled = spread === 0;
    next.disabled = spread === LAST;
    labels();
  }

  function labels() {
    next.setAttribute('aria-label', spread === 0 ? 'Open the book' : spread === LAST - 1 ? 'Close the book' : 'Next page');
    prev.setAttribute('aria-label', spread === 1 ? 'Close the book' : spread === LAST ? 'Open the book from the back' : 'Previous page');
  }

  function reset() {
    leaves.forEach((l) => { l.removeAttribute('data-flipped'); l.classList.remove('turning'); });
    spread = 0;
    book.dataset.spread = '0';
    book.dataset.closed = 'front';
    stack(null);
    prev.disabled = true; next.disabled = false;
    labels();
  }

  prev.addEventListener('click', () => show(spread - 1));
  next.addEventListener('click', () => show(spread + 1));
  // Click the right-hand side to turn forward, the left-hand side to turn back.
  book.addEventListener('click', (e) => {
    if (innerWidth <= 700 || e.target.closest('a')) return; // the email link on the last page is just a link
    const r = book.getBoundingClientRect();
    if (spread === 0) show(1);
    else if (spread === LAST) show(LAST - 1);
    else show(spread + (e.clientX > r.left + r.width / 2 ? 1 : -1));
  });
  page.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); show(spread + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(spread - 1); }
  });

  let openTimer = 0;
  return {
    async enter() {
      reset();
      const arriving = morphIn(page, fromTitle(), WOOD);
      requestAnimationFrame(fit);
      await arriving;
      fit();
      next.focus({ preventScroll: true });
      // The cover opens on its own a moment after the page arrives.
      clearTimeout(openTimer);
      openTimer = setTimeout(() => { if (!page.hidden && spread === 0) show(1); }, reducedMotion() ? 0 : 450);
    },
    async leave() { clearTimeout(openTimer); await morphOut(page, fromTitle(), WOOD); },
  };
}
