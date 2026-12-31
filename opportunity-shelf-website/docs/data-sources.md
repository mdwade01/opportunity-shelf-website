# Where the bookcase's listings come from

The bookcase reads `public/data/opportunities.json`. `scripts/refresh-opportunities.mjs` rebuilds it every morning on GitHub (`.github/workflows/refresh-opportunities.yml`), and you can run it by hand with `npm run opportunities`.

| Source | Shelves | Status | Keys (GitHub secrets and `.env.local`) |
| --- | --- | --- | --- |
| Hand-checked (`data/curated.json`) | All six | On | None |
| USAJOBS | Internships | Feed written; switches on when the key is added | `USAJOBS_API_KEY`, `USAJOBS_EMAIL` |
| CareerOneStop | Scholarships | Access requested; feed to be written from their documentation | `CAREERONESTOP_TOKEN`, `CAREERONESTOP_USER_ID` |
| VolunteerMatch, powered by Idealist | Volunteer | Inquiry sent; feed to be written from their documentation | `VOLUNTEERMATCH_API_KEY` |
| Microsoft Learn Catalog API | Certificates | On: 9 hand-picked beginner certifications (`scripts/sources/microsoft-learn.mjs`). Microsoft plans to replace this endpoint with the Learn Platform API, which needs an app registration | None |
| OpenLearn (The Open University) RSS feed `https://www.open.edu/openlearn/rss/content` | Certificates | On: newest 12 free Introductory courses (`scripts/sources/openlearn.mjs`). Each gives a free Statement of Participation. Text is CC BY-NC-SA, so we keep facts only, write our own summary and credit The Open University | None |
| Greenhouse Job Board API (employers' public job boards) | Internships | On: only postings that say they're for high school students, from the boards listed in `BOARDS` in `scripts/sources/greenhouse.mjs`. No key, account or fee | None |
| Codeforces API | Competitions | On: Div. 2/3/4, Educational and holiday rounds starting in the next 6 weeks (`scripts/sources/codeforces.mjs`). Limit is 1 request every 2 seconds; we make 1 a day | None |
| National Park Service API (events) | Volunteering | On once the key is added: hands-on "Volunteer Event"s at national parks in the next 90 days (cleanups, trail work, bird counts, restoration), soonest date of each, up to 80 (`scripts/sources/nps.mjs`). Each links to its event page on nps.gov. Free key; 1,000 requests an hour, we make a few a day | `NPS_API_KEY` |
| O*NET Web Services (My Next Move careers) | "Careers to explore" box on every shelf page | On: the daily refresh saves about 900 careers (title, other names, keywords, Bright Outlook) to `public/data/careers.json` (`scripts/sources/onet.mjs`); each career is re-read about once a month. Visitors' interests are matched in their browser, and each career links to My Next Move. Terms: show the O*NET credit and link next to the data, keep O*NET's wording, under 5 requests a second and 50,000 a day | `ONET_API_KEY` |
| Adzuna | Internships | Not planned until there is a filter for high-school-only listings | |

## Rules every feed follows

- Only official APIs, under their terms. No scraping.
- Store facts (title, organization, dates, place, grades) and link to the original; summaries stay short.
- Credit the source on every card (VolunteerMatch requires "Powered by VolunteerMatch").
- A feed that fails one morning is skipped that day; it never empties the shelf.
- Nothing about visitors is sent to any source. Matching happens in the visitor's browser (`src/opportunities.js`).

## Adding a feed

Write `scripts/sources/<name>.mjs` with `id`, `name`, `url`, `ready(env)`, `needs` and `fetch(env, { today })` returning listings in the same shape as `data/curated.json` (see `data/README.md`), then add it to `FEEDS` in `scripts/refresh-opportunities.mjs` and its secrets to the workflow.
