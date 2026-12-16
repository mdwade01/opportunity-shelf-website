# Opportunity Shelf

A 3D study room where students find volunteer work, internships, camps, scholarships and certificates near them.
Built with Vite and Three.js on top of your Roblox Studio room and rig.

## Run it

On a Mac: double-click `start.command`. It installs packages the first time, starts the site and opens http://localhost:5173.
(If macOS says it can't be opened, right-click it, choose Open, then Open again.)

Or from a terminal:

```bash
npm install
npx playwright install chromium   # first time only, for the tests
npm run dev                       # http://localhost:5173
```

## Test it (Playwright)

```bash
npm test              # runs all 19 tests headless (starts the dev server for you)
npx playwright test --headed      # watch the browser click through
npx playwright test --ui          # step through tests, see each action
npx playwright show-report        # open the HTML report after a run
```

| File                         | What it checks                                                                                 |
|------------------------------|------------------------------------------------------------------------------------------------|
| `tests/room.spec.js`         | The room renders, the head follows the cursor, keyboard focus lights up objects, the home button works |
| `tests/bookcase.spec.js`     | Five books, a book pulls out and opens its page, the tracker saves, the spines switch categories |
| `tests/map.spec.js`          | A ZIP finds the city and outlines the state, the rig points, a bad ZIP shows an error, virtual-only works |
| `tests/mirror.spec.js`       | Day toggles (hours, then crossed out, then cleared), the college follow-up question, interest chips, matches carry over |
| `tests/transitions.spec.js`  | Full motion: the camera flight and the book-to-page morph                                       |

Most tests run with reduced motion so they're quick. `transitions.spec.js` turns the animation back on.

`/?manual=1` pauses the render loop, so a test can step time itself with `window.__app.step(seconds)`.

## Where things live

```
index.html             page shell and the HTML for every overlay
STYLE.md               style guide: colors, type, copy rules, banned AI defaults
src/config.js          site name, categories, grades, goals, radii, book positions
src/scene.js           renderer, lights, glowing outline effect
src/room.js            loads your room, the five glowing books, the real mirror, map fitting
src/rig.js             your rig split into parts: head-follow, walking, pointing
src/camera.js          camera framings for each page, plus the flights
src/morph.js           shape-morph helpers (object footprint to page)
src/pages/*.js         home, bookcase + category page, map, mirror
src/store.js           preferences and tracker (localStorage, stays on the device)
public/models/glb/     room.glb and rig.glb, made from your files
public/data/           US state shapes and the ZIP lookup (41,692 ZIP codes)
scripts/build-data.mjs     rebuilds public/data   (npm run data)
scripts/refresh-opportunities.mjs  rebuilds public/data/opportunities.json (npm run opportunities)
data/curated.json          hand-checked listings (how to add one: data/README.md)
scripts/build-models.py    rebuilds the GLBs from your .blend and .obj (needs: pip install bpy)
```

## Updating the 3D models

1. Export the room from Roblox Studio as OBJ with its textures, and keep the rig in your `.blend` with the object name `roblox rig`.
2. Run `python3 scripts/build-models.py Untitled.blend path/to/custom_room.obj public/models/glb`.
3. Optional: shrink the file with `npx @gltf-transform/cli optimize public/models/glb/room.glb public/models/glb/room.glb --compress meshopt --texture-compress false --simplify false --flatten false --join false --instance false`.

The script keeps every named part, so the site can still find the states on the map (`Texas1` and so on) and the mirror.
It also splits the rig into head, torso, arms and legs. If you rename those parts in Studio, update `src/room.js`.

## Things to know

- **Site name:** "Opportunity Shelf", set by `SITE_NAME` in `src/config.js` (browser storage keys keep the old `open-shelf` prefix so saved answers aren't lost).
- **Listings:** the bookcase shows real, hand-checked listings from `data/curated.json`, matched in the visitor's browser to their ZIP, distance, grade, goal and interests. Official feeds (USAJOBS first) are added as their keys arrive; see `docs/data-sources.md`. A GitHub Action refreshes the list every morning.
- **Radius circle is drawn to true scale.** On a board the size of the US, 25 miles is a small circle, so the camera zooms in and a pin marks the center.
- **Order of steps:** the bookcase stays locked until the map (ZIP + distance) and the mirror (grade) are filled in. Unlock rule: `bookcaseOpen()` in `src/progress.js`.
- **About page:** `#/about` is the 3D book (`index.html` `#page-about`, `src/pages/about.js`).
- **The rig:** the torso, arms and legs are rebuilt as solid rounded blocks the same size as your export, snapped together with the head centered on top (`assemble()` in `src/rig.js`). The head is your original mesh.
- **Hosted copy:** some hosts can't serve `.glb` files directly. If a host gives the models other URLs, set `window.OPEN_SHELF_MODELS = { room: '...', rig: '...' }` before the app's script runs.
- **Missing texture:** `Paper1_nmap.png` wasn't in the uploads. Those parts render as smooth plastic, which matches your Studio screenshots.

## Loading page
The first thing visitors see is a cream page with OPPORTUNITY SHELF, an ABOUT link and a ring spinner. It stays up for at least 1.4 seconds, then dissolves into the room (`src/loader.js`).

## Accounts (Clerk)
Accounts are for people 13 and older (the sign-up form asks for birth month and year and never stores them).
Without a key, the site keeps everything on the device and the account form says accounts aren't switched on.

To switch accounts on, put the Clerk app's publishable key in a file named `.env.local` next to package.json:

```
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
```

then restart the site. Each account's map, mirror and saved opportunities are stored with the account (Clerk user metadata) and sync across devices.

## Terms and Privacy
The combined document is `public/legal.html` (opens in its own tab). After editing it, rebuild the PDF with the site running: `npm run legal-pdf`.
