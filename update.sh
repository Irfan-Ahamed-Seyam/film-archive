#!/usr/bin/env bash
# One command to publish new films:
#   1. copy the spreadsheet in from Windows
#   2. run the pipeline (only new titles hit TMDB)
#   3. build the site and deploy it to Cloudflare
#   4. commit the updated data to GitHub
#
# Usage:  ./update.sh            (uses the default spreadsheet location)
#         MOVIES_XLSX=/path/to/file.xlsx ./update.sh
set -euo pipefail
cd "$(dirname "$0")"

XLSX="${MOVIES_XLSX:-/mnt/c/Users/Employee/Downloads/Movies I Watched.xlsx}"
PROJECT="irfan-watches-movies"

say() { printf '\n\033[1;33m▸ %s\033[0m\n' "$*"; }

[ -f "$XLSX" ] || { echo "Spreadsheet not found: $XLSX (set MOVIES_XLSX)"; exit 1; }
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh" >/dev/null

say "Copying the spreadsheet"
cp "$XLSX" data/raw/movies.xlsx

say "Cleaning titles"
python3 pipeline/clean.py

say "Matching on TMDB"
python3 pipeline/match.py | tee /tmp/match-report.txt | grep -E "^done|\[check\]|\[missing\]" || true
if grep -q "\[missing\]" /tmp/match-report.txt; then
  echo; echo "Some titles were not found on TMDB. Fix them in data/overrides.csv, then run again."
  exit 1
fi

say "Fetching details and posters"
python3 pipeline/enrich.py

say "Building the site"
cd site
npm run data
npm run build >/tmp/astro-build.log 2>&1 || { tail -30 /tmp/astro-build.log; exit 1; }

say "Deploying to Cloudflare"
npx wrangler pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true | tail -2
cd ..

say "Saving to GitHub"
git add data site/src/data site/functions/api/_collection.json site/public/img
if git diff --cached --quiet; then
  echo "No data changes to commit."
else
  n=$(python3 -c "import json;print(len(json.load(open('data/movies.json'))))")
  git commit -q -m "Update collection: $n titles"
  git push -q && echo "Pushed."
fi

say "Done: https://$PROJECT.pages.dev"
