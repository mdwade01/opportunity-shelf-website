// The cream loading page dissolves, and its two-line title glides up into the home title's spot.

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.65,0,.25,1)';
const DURATION = 950;

const MIN_SHOWN = 1400; // ms the loading page stays up, so it never just flashes past

export async function revealRoom(onHome) {
  const wait = MIN_SHOWN - performance.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const loader = document.getElementById('loader');
  const from = document.getElementById('loader-title');
  const to = document.getElementById('site-title');
  loader.querySelector('.loader-spin')?.remove();
  loader.classList.add('done');

  if (reducedMotion() || !onHome) {
    await loader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).finished;
    loader.remove();
    return;
  }

  // Phones stack the home title on two lines (mobile.css): each loading line glides onto its own line.
  const words = [...to.children];
  const box = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  if (words.length === 2 && box(words[1]).top > box(words[0]).bottom - 4) {
    const s = parseFloat(getComputedStyle(to).fontSize) / parseFloat(getComputedStyle(from).fontSize);
    [...from.children].forEach((el, i) => {
      const r = el.getBoundingClientRect(), t = box(words[i]);
      el.style.transformOrigin = '0 0';
      el.animate([{ transform: 'none' }, { transform: `translate(${t.left + t.width / 2 - r.width * s / 2 - r.left}px, ${t.top - r.top}px) scale(${s})` }],
        { duration: DURATION, easing: EASE, fill: 'forwards' });
    });
    const aboutFrom = document.getElementById('loader-about');
    const aboutTo = document.querySelector('.masthead .about-link');
    if (aboutFrom && aboutTo) {
      const f = aboutFrom.getBoundingClientRect(), t = aboutTo.getBoundingClientRect();
      aboutFrom.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${t.left + t.width / 2 - f.left - f.width / 2}px, ${t.top + t.height / 2 - f.top - f.height / 2}px)`, opacity: 0 }],
        { duration: DURATION, easing: EASE, fill: 'forwards' });
    }
    loader.animate([{ backgroundColor: '#F6E9C9' }, { backgroundColor: 'rgba(246,233,201,0)' }], { duration: DURATION, easing: 'ease-in', fill: 'forwards' });
    to.style.visibility = 'hidden';
    await new Promise((r) => setTimeout(r, DURATION));
    to.style.visibility = '';
    await loader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished;
    loader.remove();
    return;
  }

  // Where the title ends up: the home title's own text box.
  const range = document.createRange();
  range.selectNodeContents(to);
  const end = range.getBoundingClientRect();
  const scale = parseFloat(getComputedStyle(to).fontSize) / parseFloat(getComputedStyle(from).fontSize);

  // The two lines slide into one row (at loading size), centred where the block is now.
  const [l1, l2] = from.children;
  const r1 = l1.getBoundingClientRect(), r2 = l2.getBoundingClientRect();
  const space = end.width / scale - (r1.width + r2.width); // the word gap, at loading size
  const rowWidth = r1.width + space + r2.width;
  const block = from.getBoundingClientRect();
  const rowLeft = block.left + (block.width - rowWidth) / 2;
  const rowTop = (r1.top + r2.top) / 2;
  const slide = (el, r, x) => el.animate(
    [{ transform: 'none' }, { transform: `translate(${x - r.left}px, ${rowTop - r.top}px)` }],
    { duration: DURATION, easing: EASE, fill: 'forwards' },
  );
  slide(l1, r1, rowLeft);
  slide(l2, r2, rowLeft + r1.width + space);

  // Then the whole row shrinks and moves up, pivoting on its top-left corner.
  from.style.transformOrigin = `${rowLeft - block.left}px ${rowTop - block.top}px`;
  from.animate(
    [{ transform: 'none' }, { transform: `translate(${end.left - rowLeft}px, ${end.top - rowTop}px) scale(${scale})` }],
    { duration: DURATION, easing: EASE, fill: 'forwards' },
  );
  // ABOUT glides to the home ABOUT and hands over to it (the home one has its pill).
  const aboutFrom = document.getElementById('loader-about');
  const aboutTo = document.querySelector('.masthead .about-link');
  if (aboutFrom && aboutTo) {
    const f = aboutFrom.getBoundingClientRect(), t = aboutTo.getBoundingClientRect();
    const dx = t.left + t.width / 2 - (f.left + f.width / 2), dy = t.top + t.height / 2 - (f.top + f.height / 2);
    aboutFrom.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px)`, opacity: 1, offset: 0.8 }, { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 }],
      { duration: DURATION, easing: EASE, fill: 'forwards' });
    aboutTo.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: DURATION });
  }
  // The cream dissolves to show the room.
  loader.animate([{ backgroundColor: '#F6E9C9' }, { backgroundColor: 'rgba(246,233,201,0)' }], { duration: DURATION, easing: 'ease-in', fill: 'forwards' });

  to.style.visibility = 'hidden';
  await new Promise((r) => setTimeout(r, DURATION));
  to.style.visibility = '';
  await loader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished;
  loader.remove();
}
