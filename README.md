# The Archive

A personal film collection site: every film I've watched, presented as a vintage
collector's archive. Visitors can browse the collection, explore box sets, read the
Ledger (stats), and recommend films. Recommendations they make are credited when
the film ends up on my watchlist or in the collection.

## How it works

```
Movies I Watched.xlsx
  → pipeline/clean.py     normalise titles, apply data/overrides.csv
  → pipeline/match.py     find each title on TMDB (scored fuzzy match, cached)
  → pipeline/enrich.py    fetch poster, director, cast, genres, runtime… → data/movies.json
  → site/scripts/prepare.mjs   WebP posters, signature colour per poster, catalogue numbers
  → Astro static site (site/)  +  Cloudflare Pages Functions + D1 (recommendations)
```

- **Pipeline:** Python standard library only. TMDB responses are cached, so re-runs only fetch new titles.
- **Site:** Astro, GSAP, View Transitions. No framework runtime; ~480 pre-rendered pages.
- **Backend:** Cloudflare Pages Functions (`site/functions/api`) with a D1 (SQLite) database,
  Turnstile bot protection, per-visitor rate limits (salted IP hash, raw IPs never stored).

## Running locally

```bash
# pipeline (needs TMDB_API_KEY in .env)
python3 pipeline/clean.py && python3 pipeline/match.py && python3 pipeline/enrich.py

# site
cd site
npm install
npm run data                                         # prepare.mjs
npx wrangler d1 migrations apply archive --local
npm run build && npx wrangler pages dev dist         # http://localhost:8788
```

Local secrets live in `site/.dev.vars` (`TMDB_API_KEY`, `TURNSTILE_SECRET`, `ADMIN_TOKEN`, `VOTER_SALT`).

Film data and images courtesy of [TMDB](https://www.themoviedb.org). This product uses the
TMDB API but is not endorsed or certified by TMDB.
