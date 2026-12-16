# Adding a listing by hand

`curated.json` holds the listings checked by hand. To add one, copy an existing listing, change every field, then run:

```
npm run opportunities
```

That rebuilds `public/data/opportunities.json`, the file the bookcase reads. It tells you if a listing has a problem and skips it.

## Rules that keep us out of trouble

- **Get every fact from the program's own site** (not a scholarship-list site), and set `lastVerified` to the day you checked.
- **Write `summary` in your own words**, one or two sentences. Never paste their description. The card links to the official page for everything else.
- **Never list anything that charges money just to apply for a scholarship.** Small contest entry fees are OK if you say so in `cost`.
- **If a date is the usual one but not yet announced**, set `"deadlineConfirmed": false` and explain in `deadlineNote`. The card then says "Usually by".

## Fields

| Field | What to put | Example |
| --- | --- | --- |
| `id` | Unique, lowercase, dashes, starts with the category | `camp-mites-summer-2027` |
| `category` | `volunteer`, `internship`, `camp`, `scholarship` or `certificate` | `camp` |
| `title`, `org` | The program's name and who runs it | `MITES Summer`, `MIT` |
| `summary` | One or two sentences in your own words | |
| `url` | The official page (must start with `https://`) | |
| `format` | `remote`, `in-person` or `hybrid` | `in-person` |
| `reach` | `national` (anyone can apply, even if they travel) or `local` (only people near `places`) | `national` |
| `places` | For local listings: `[{ "label": "Boulder, CO", "zip": "80305" }]` | |
| `localMiles` | For local listings: how close you must live, if they say | `50` |
| `where` | For travel programs: where it happens | `MIT, Cambridge, MA` |
| `grades` | Grades who can apply. 6 to 12, and 13 means out of high school | `[11, 12]` |
| `eligibility` | Other rules in one or two sentences (age, citizenship, GPA) | |
| `cost`, `free` | What it costs the student; `free: false` if there is any fee | `"Free (travel not covered)"` |
| `award` | Scholarships: how much | `$1,000` |
| `deadline` | `YYYY-MM-DD`, or `null` for anytime | `2027-02-01` |
| `recurring` | `"monthly"` if the deadline is the last day of every month | |
| `ongoing` | `true` for things you can start anytime | |
| `runs` | When it happens | `July 6 to Aug 1, 2027` |
| `goals` | Which mirror goals it helps: `dream-college`, `resume`, `scores` | `["resume"]` |
| `tags` | Words that match students' interests | `["coding", "robotics"]` |
| `lastVerified` | The day you checked the official page | `2026-12-16` |

Listings past their deadline disappear on their own the next morning. Delete them from this file when you next tidy up.
