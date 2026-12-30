# Movies I've watched

**https://irfan-watches-movies.pages.dev**

A small digital archive of every film I've watched, laid out like an old printed film
catalogue. It isn't a product and isn't meant to become one: no ratings, no reviews, no
accounts, no ads. It's a place for me, and anyone who likes films, to wander through the
collection.

The only thing I ever do is add a title to a Google Sheet. Everything else (posters, cast,
details, the site itself) is fetched, built and published automatically.

## What's on the site

- **The collection.** Every film as a framed poster with a small printed label, searchable by
  title, director or actor and filterable by genre and decade. Filters live in the address, so
  a filtered view can be bookmarked or shared.
- **A split-flap board** over a drifting wall of posters on the landing page, turning up a
  random film from the collection.
- **Box sets.** Franchises and series gathered into fanned stacks of posters.
- **Index cards.** Each film has its own page: year, runtime, language, country, director,
  cast, tagline and synopsis. The poster flies from the collection into the card and back.
- **Stats.** The collection in numbers, kept like a ledger: totals, decades, genres, the most
  collected directors and actors.
- **Suggest a film.** Visitors can suggest something I should see, and second other people's
  suggestions. Each suggestion gets a ticket stub (no email needed) that shows whether it
  made the watchlist.
- **Watchlist.** What I plan to watch next. Suggestions I take up appear here with the name
  of the person who suggested them.

## How a film gets onto the site

```
Google Sheet ──(GitHub Actions, every 3 hours or on demand)──► data/raw/movies.csv in git
   │
   ├─ pipeline/clean.py    tidy titles and years, apply data/overrides.csv
   ├─ pipeline/match.py    find each title on TMDB (fuzzy title + year + popularity score)
   ├─ pipeline/enrich.py   credits, details and posters  →  data/movies.json
   ├─ site/scripts/prepare.mjs   WebP posters, a signature colour per film, catalogue numbers
   ├─ astro build          a static page for every film
   └─ wrangler pages deploy   →  Cloudflare Pages (+ Functions and D1 for suggestions)
```

Git is the source of truth and nothing is deployed by hand. The workflow
(`.github/workflows/deploy.yml`) commits a snapshot of the sheet, runs the pipeline, commits
the updated collection, applies database migrations and deploys. A scheduled run that finds
the sheet unchanged stops after a few seconds. Every step is incremental: only new titles are
looked up on TMDB, and posters already downloaded are kept.

If a title can't be found on TMDB the run fails and says which one, so a typo never ends up on
the site. Fix the spelling in the sheet, or pin the title in `data/overrides.csv`, which can
correct a title or year, mark a stand-up special, or fix a match to a specific TMDB id.

Any branch other than `main` is deployed to its own preview address
(`https://<branch>.irfan-watches-movies.pages.dev`), which is how the current paper design
was tried out before it replaced the old one.

## Under the hood

- **Pipeline:** Python, standard library only.
- **Site:** [Astro](https://astro.build) with view transitions, [GSAP](https://gsap.com)
  for the scroll and board animations, and [sharp](https://sharp.pixelplumbing.com) for
  images. Almost no client-side JavaScript beyond the animations and filters.
- **Backend:** Cloudflare Pages Functions (`site/functions/api`) with a D1 (SQLite) database
  for suggestions, seconds and the watchlist. Spam protection with Turnstile and per-visitor
  rate limits, using a salted hash of the IP; raw IP addresses are never stored.
- **Hosting:** Cloudflare Pages on the free plan, at the free `pages.dev` address.

## Repository layout

```
data/
  raw/movies.csv         snapshot of the Google Sheet (written by CI)
  overrides.csv          hand corrections: titles, years, stand-up, pinned TMDB ids
  movies.json            the enriched collection the site is built from
pipeline/                clean.py, match.py, enrich.py
site/
  scripts/prepare.mjs    turns movies.json into site data and WebP posters
  src/pages/             collection, film pages, stats, suggest, watchlist, ticket, admin
  functions/api/         Pages Functions: search, suggestions, seconds, tickets, admin
  migrations/            D1 schema
update.sh                start the deploy workflow now instead of waiting
```

## Running it locally

```bash
# 1. pipeline: needs TMDB_API_KEY in .env at the repo root
python3 pipeline/clean.py && python3 pipeline/match.py && python3 pipeline/enrich.py

# 2. site
cd site
npm install
npm run data                                       # WebP posters, colours, site data
npx wrangler d1 migrations apply archive --local
npm run build:local                                # builds with Turnstile's test key
npx wrangler pages dev dist                        # http://localhost:8788
```

Local secrets go in `site/.dev.vars` (`TMDB_API_KEY` for the suggestion search,
`TURNSTILE_SECRET`, `ADMIN_TOKEN`, `VOTER_SALT`), which is git-ignored; in production they
are secrets on the Cloudflare Pages project. The deploy workflow reads `TMDB_API_KEY`, `SHEET_CSV_URL`,
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the repository's Actions secrets.

## License

The code (the pipeline, the site and the Cloudflare functions) is under the
[MIT License](LICENSE).

That doesn't cover what isn't mine to license: the film data and poster images in `data/` and
`site/public/img/` come from [TMDB](https://www.themoviedb.org) and belong to their respective
owners, under [TMDB's terms of use](https://www.themoviedb.org/api-terms-of-use). If you reuse
this project, fetch your own data with your own TMDB API key.

## Credits

Built with [Claude Code](https://claude.com/claude-code) as a pair: I made the calls on
what the site should be and how it should look and work, and tested every change.

Film data and images courtesy of [TMDB](https://www.themoviedb.org). This product uses the
TMDB API but is not endorsed or certified by TMDB.
