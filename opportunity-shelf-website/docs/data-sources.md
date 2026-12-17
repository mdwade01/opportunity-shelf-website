# Where the bookcase's listings come from

The bookcase reads `public/data/opportunities.json`. `scripts/refresh-opportunities.mjs` rebuilds it every morning on GitHub (`.github/workflows/refresh-opportunities.yml`), and you can run it by hand with `npm run opportunities`.

| Source | Shelves | Status | Keys (GitHub secrets and `.env.local`) |
| --- | --- | --- | --- |
| Hand-checked (`data/curated.json`) | All five | On | None |
| USAJOBS | Internships | Feed written; switches on when the key is added | `USAJOBS_API_KEY`, `USAJOBS_EMAIL` |
| CareerOneStop | Scholarships | Access requested; feed to be written from their documentation | `CAREERONESTOP_TOKEN`, `CAREERONESTOP_USER_ID` |
| VolunteerMatch, powered by Idealist | Volunteer | Inquiry sent; feed to be written from their documentation | `VOLUNTEERMATCH_API_KEY` |
| Microsoft Learn Catalog API | Certificates | On: 9 hand-picked beginner certifications (`scripts/sources/microsoft-learn.mjs`). Microsoft plans to replace this endpoint with the Learn Platform API, which needs an app registration | None |
| Adzuna | Internships | Not planned until there is a filter for high-school-only listings | |

## Rules every feed follows

- Only official APIs, under their terms. No scraping.
- Store facts (title, organization, dates, place, grades) and link to the original; summaries stay short.
- Credit the source on every card (VolunteerMatch requires "Powered by VolunteerMatch").
- A feed that fails one morning is skipped that day; it never empties the shelf.
- Nothing about visitors is sent to any source. Matching happens in the visitor's browser (`src/opportunities.js`).

## Adding a feed

Write `scripts/sources/<name>.mjs` with `id`, `name`, `url`, `ready(env)`, `needs` and `fetch(env, { today })` returning listings in the same shape as `data/curated.json` (see `data/README.md`), then add it to `FEEDS` in `scripts/refresh-opportunities.mjs` and its secrets to the workflow.
