import { morphIn, morphOut } from '../morph.js';

// The Morgan Wade page (MW Enterprises): the About page's wood, opening over the room like About.
// The Terms and Privacy document is public/legal.html, opened in its own tab.
export function createLegal(id) {
  const page = document.getElementById(`page-${id}`);
  const center = () => {
    const w = innerWidth, h = innerHeight;
    return { left: w / 2 - 40, top: h / 2 - 20, right: w / 2 + 40, bottom: h / 2 + 20, width: 80, height: 40 };
  };
  return {
    async enter() { page.scrollTop = 0; await morphIn(page, center(), '#6B3F22'); page.querySelector('h2').focus({ preventScroll: true }); },
    async leave() { await morphOut(page, center(), '#6B3F22'); },
  };
}
