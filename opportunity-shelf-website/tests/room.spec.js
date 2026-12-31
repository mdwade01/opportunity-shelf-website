import { test, expect } from '@playwright/test';
import { openRoom, expectRoute, READY } from './helpers.js';

// The three objects also exist as links. They're hidden until a keyboard user tabs to them.
const roomLink = (page, name) => page.getByRole('navigation', { name: 'Things in the room' }).getByRole('link', { name });
async function activate(page, name) {
  await roomLink(page, name).focus();
  await page.keyboard.press('Enter');
}

test.describe('home room', () => {
  test('loads the 3D room with the title and the About link', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openRoom(page);
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Opportunity Shelf');
    await expect(page.getByRole('link', { name: 'About', exact: true })).toBeVisible();
    await expect(page.locator('#home-btn')).toBeHidden();
    const painted = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      const g = document.createElement('canvas'); g.width = 32; g.height = 32;
      const x = g.getContext('2d'); x.drawImage(c, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data; const seen = new Set();
      for (let i = 0; i < d.length; i += 16) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
      return seen.size;
    });
    expect(painted).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test('the bottom buttons are hidden until tabbed to', async ({ page }) => {
    await openRoom(page);
    const link = roomLink(page, /The map/);
    expect((await link.boundingBox()).width).toBeLessThan(4);
    await link.focus();
    expect((await link.boundingBox()).width).toBeGreaterThan(100);
  });

  test('wall labels only show while their object is hovered', async ({ page }) => {
    await openRoom(page);
    const labelsShown = () => page.evaluate(() => window.__app.ctx.stage.scene.children
      .filter((o) => o.isMesh && o.material?.map?.image?.width === 1600 && o.visible).length);
    expect(await labelsShown()).toBe(0);
    await roomLink(page, /The bookcase/).focus();
    await expect.poll(labelsShown).toBe(1);
  });

  test('the rig head follows the cursor', async ({ page }) => {
    await openRoom(page);
    const yaw = () => page.evaluate(() => window.__app.ctx.rig.parts.head.rotation.y);
    await page.mouse.move(100, 300);
    await page.waitForTimeout(800);
    const left = await yaw();
    await page.mouse.move(1180, 300);
    await page.waitForTimeout(800);
    expect(Math.abs(left - (await yaw()))).toBeGreaterThan(0.3);
  });

  test('the rig is one piece: arms and legs touch the torso, head centred on top', async ({ page }) => {
    await openRoom(page);
    const gaps = await page.evaluate(() => {
      const { parts } = window.__app.ctx.rig;
      const B = (p) => { p.geometry.computeBoundingBox(); return p.geometry.boundingBox.clone().translate(p.position); };
      const t = B(parts.torso), h = B(parts.head);
      const tc = t.getCenter(t.min.clone()), hc = h.getCenter(h.min.clone());
      return {
        legs: ['legL', 'legR'].map((n) => Math.abs(B(parts[n]).max.y - t.min.y)),
        arms: ['armL', 'armR'].map((n) => { const a = B(parts[n]); return Math.min(Math.abs(a.max.z - t.min.z), Math.abs(a.min.z - t.max.z)); }),
        headOnTop: Math.abs(h.min.y - t.max.y),
        headOffCentre: Math.hypot(hc.x - tc.x, hc.z - tc.z),
      };
    });
    [...gaps.legs, ...gaps.arms, gaps.headOnTop].forEach((g) => expect(g).toBeLessThan(0.01));
    expect(gaps.headOffCentre).toBeLessThan(0.05);
  });

  test('an idle visitor gets an orange hint after about 25 seconds', async ({ page }) => {
    test.setTimeout(90_000);
    await openRoom(page);
    await page.waitForTimeout(15_000);
    await expect(page.locator('#nudge')).toBeHidden(); // not too eager
    await expect(page.locator('#nudge')).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('#nudge')).toHaveAttribute('data-tone', 'orange');
    await expect(page.locator('#nudge-title')).toHaveText('Start with the map or the mirror');
    await page.locator('#nudge-close').click();
    await expect(page.locator('#nudge')).toBeHidden();
  });

  test('the bookcase stays locked until the map and the mirror are set up', async ({ page }) => {
    await openRoom(page, '/#/shelf');
    await expectRoute(page, '#/');
    await expect(page.locator('#nudge-title')).toHaveText('Set these up first');
    await expect(page.locator('#nudge-steps li')).toHaveCount(2);
  });

  test('with setup done, the bookcase opens', async ({ page }) => {
    await openRoom(page, '/', READY);
    await activate(page, /The bookcase/);
    await expectRoute(page, '#/shelf');
  });

  test('Log in / Sign up opens the panel, switches modes and closes', async ({ page }) => {
    await openRoom(page);
    const btn = page.locator('#account-btn'), panel = page.locator('#account-panel');
    await expect(panel).toBeHidden();
    await btn.click();
    await expect(panel).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#account-title')).toHaveText('Welcome back');
    await page.locator('#account-switch').click();
    await expect(page.locator('#account-title')).toHaveText('Make an account');
    await page.locator('#account-submit').click();
    await expect(page.locator('#acc-email-note')).toContainText('Enter your email address.');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  test('Continue with Google sits at the top with an "or" line, and sign-up asks its questions first', async ({ page }) => {
    await openRoom(page);
    await page.locator('#account-btn').click();
    const google = page.getByRole('button', { name: 'Continue with Google' });
    for (const mode of ['Welcome back', 'Make an account']) {
      if (mode === 'Make an account') await page.locator('#account-switch').click();
      await expect(page.locator('#account-title')).toHaveText(mode);
      await expect(google).toBeVisible();
      await expect(page.locator('.acc-or')).toHaveText('or');
      const [g, or, first] = await Promise.all([google, page.locator('.acc-or'), page.locator('#acc-email')].map((l) => l.boundingBox()));
      expect(g.y).toBeLessThan(or.y);
      expect(or.y).toBeLessThan(first.y);
    }
    await google.click();
    await expect(page.locator('#account-title')).toHaveText('Continue with Google');
    await expect(page.locator('#acc-month')).toBeVisible();
    await expect(page.locator('#acc-username')).toBeHidden();
  });

  test('Terms and Privacy open in a new tab; sign-up screens age and asks for agreement', async ({ page, context }) => {
    await openRoom(page, '/', READY);
    const [legal] = await Promise.all([context.waitForEvent('page'), page.locator('.home-legal a', { hasText: 'Terms' }).click()]);
    await legal.waitForLoadState();
    await expect(legal.locator('h1')).toHaveText('Terms and Privacy');
    await legal.locator('#clear-device').click();
    expect(await legal.evaluate(() => localStorage.getItem('open-shelf:v1'))).toBeNull();
    await legal.close();

    await page.locator('#account-btn').click();
    await page.locator('#account-switch').click();
    await expect(page.locator('#acc-agree + span a')).toHaveAttribute('target', '_blank');
    await page.locator('#acc-email').fill('student@example.com');
    await page.locator('#acc-pass').fill('pass1234word');
    await page.locator('#acc-username').fill('shelf_fan');
    const y = new Date().getFullYear();
    await page.locator('#acc-month').selectOption('1');
    await page.locator('#acc-year').selectOption(String(y - 17));
    await page.locator('#account-submit').click();
    await expect(page.locator('#acc-agree-note')).toContainText('agree');
    await page.locator('#acc-email').fill('kid@example.com');
    await page.locator('#acc-pass').fill('pass1234word');
    await page.locator('#acc-month').selectOption('6');
    await page.locator('#acc-year').selectOption(String(y - 11));
    await page.locator('#account-submit').click();
    await expect(page.locator('#account-msg')).toContainText('13 and older');
    // The device remembers, so trying again with an older age stays closed.
    await page.locator('#acc-email').fill('kid@example.com');
    await page.locator('#acc-pass').fill('pass1234word');
    await page.locator('#acc-month').selectOption('1');
    await page.locator('#acc-year').selectOption(String(y - 20));
    await page.locator('#acc-agree').check();
    await page.locator('#account-submit').click();
    await expect(page.locator('#account-msg')).toContainText('13 and older');
  });

  test('signed in: profile icon on every page, welcome bubble, Saved / Applied lists', async ({ page }) => {
    await openRoom(page, '/', READY, { 'test-scholarship': 'saved', 'test-camp': 'applied' });
    await page.evaluate(() => window.__account.preview({ username: 'shelf_fan', primaryEmailAddress: { emailAddress: 'fan@example.com' }, unsafeMetadata: {}, update: async () => {} }));
    const btn = page.locator('#account-btn');
    await expect(btn).toHaveClass(/is-avatar/);
    await expect(btn).toHaveAttribute('aria-label', 'Your account');
    page.evaluate(() => { window.__account.welcome('shelf_fan'); });
    await expect(page.locator('#welcome-text')).toHaveText('Welcome,\nshelf_fan!', { timeout: 6000 });
    await expect(page.locator('#welcome-bubble')).toBeHidden({ timeout: 10000 });
    await btn.click();
    await expect(page.locator('#account-username')).toHaveText('shelf_fan');
    await expect(page.locator('#account-email')).toHaveText('fan@example.com');
    await page.locator('.acc-lists button', { hasText: 'Saved' }).click();
    await expect(page.locator('#acc-list')).toContainText('Scholarship: Test Football Scholarship');
    await page.locator('.acc-lists button', { hasText: 'Applied' }).click();
    await expect(page.locator('#acc-list')).toContainText('Camp: Test Summer Camp');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__app.go('#/mirror'));
    await expect(btn).toBeVisible();
  });

  test('About opens the book, turns a page and turns back; home button comes back', async ({ page }) => {
    await openRoom(page);
    await page.getByRole('link', { name: 'About', exact: true }).click();
    await expectRoute(page, '#/about');
    await expect(page.locator('#page-about')).toBeVisible();
    const book = page.locator('#about-book');
    await expect(book).toHaveAttribute('data-spread', '1'); // the cover opens on its own
    await expect(page.locator('.leaf-cover .face.back')).toContainText('A site you can study from'); // the mission comes first
    await page.locator('#book-next').click();
    await expect(book).toHaveAttribute('data-spread', '2');
    await expect(page.locator('.book-photo')).toHaveAttribute('alt', /Morgan Wade/);
    // The handwriting fills its page rather than sitting small in the middle.
    const fill = await page.locator('.leaf[data-leaf="2"] .face.front .paper').evaluate((p) => {
      const hand = [...p.querySelectorAll('.book-hand')];
      const last = hand.at(-1).getBoundingClientRect(), first = hand[0].getBoundingClientRect();
      return (last.bottom - first.top) / p.getBoundingClientRect().height;
    });
    expect(fill).toBeGreaterThan(0.7);
    // Turn to the end: the last page invites suggestions, and one more turn closes the book on its back cover.
    for (let n = 3; n <= 5; n++) {
      await page.locator('#book-next').click();
      await expect(book).toHaveAttribute('data-spread', String(n));
    }
    await expect(page.getByRole('link', { name: 'm.w.enterprises21@gmail.com' })).toHaveAttribute('href', 'mailto:m.w.enterprises21@gmail.com');
    await expect(page.locator('#book-next')).toHaveAttribute('aria-label', 'Close the book');
    await page.locator('#book-next').click();
    await expect(book).toHaveAttribute('data-closed', 'end');
    await expect(page.locator('#book-next')).toBeDisabled();
    await page.locator('#book-prev').click();
    await expect(book).toHaveAttribute('data-spread', '5');
    await expect(page.locator('#home-btn')).toBeVisible();
    await page.locator('#home-btn').click();
    await expectRoute(page, '#/');
    await expect(page.locator('#page-about')).toBeHidden();
  });

  test('new account: welcome music with a sound button, and a tip that follows the cursor', async ({ page }) => {
    await openRoom(page, '/', READY);
    await page.evaluate(() => window.__onboarding.startOnboarding());
    const tip = page.locator('#cursor-tip');
    await expect(tip).toBeVisible();
    await expect(page.locator('#cursor-tip-text')).toHaveText('Move your mouse to look around, then click the map or mirror to start!');
    // The tip moves with the mouse.
    await page.mouse.move(300, 300);
    const a = await tip.boundingBox();
    await page.mouse.move(700, 450);
    const b = await tip.boundingBox();
    expect(b.x - a.x).toBeGreaterThan(300);
    expect(b.y - a.y).toBeGreaterThan(100);
    // Sound button: mute is remembered on this device.
    const sound = page.locator('#sound-control');
    await expect(sound).toBeVisible();
    const btn = sound.locator('.sound-btn');
    if (await btn.getAttribute('aria-pressed') === 'false') {
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(btn).toHaveAttribute('aria-label', 'Play music');
    expect(await page.evaluate(() => localStorage.getItem('open-shelf:sound'))).toBe('off');
    // Any click outside the tip (here, on the sound button) hides it.
    await expect(tip).toBeHidden();
    await page.evaluate(() => window.__onboarding.showCursorTip());
    await expect(tip).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    await page.evaluate(() => window.__onboarding.showCursorTip());
    await page.locator('#cursor-tip-close').click();
    await expect(tip).toBeHidden();
  });
});
