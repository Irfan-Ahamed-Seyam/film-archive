#!/usr/bin/env bash
# Publish now instead of waiting for the next scheduled run (every 3 hours).
# Production is only ever deployed by the GitHub Actions workflow; this just starts it
# and follows it until it finishes. Same as pressing "Run workflow" on GitHub.
set -euo pipefail
cd "$(dirname "$0")"

gh workflow run deploy.yml
echo "Started. Waiting for the run to appear…"
sleep 5
id=$(gh run list --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')
gh run watch "$id" --exit-status && echo "Live: https://irfan-watches-movies.pages.dev"
