"""Step 2: find each cleaned title on TMDB.

Input : data/clean/movies.csv
        data/overrides.csv   (optional tmdb_id column pins a title to an exact TMDB entry)
Output: data/matches.csv     one row per title: tmdb_id, TMDB title/year, confidence, status
        data/cache/search/   raw API responses, so re-runs don't refetch

status:
  ok      - confident match
  check   - matched, but a human should glance at it
  missing - nothing found; fix the title or add a tmdb_id in overrides.csv

Needs TMDB_API_KEY in .env (either the short v3 "API Key" or the long "Read Access Token").
"""
import csv
import difflib
import json
import math
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data/cache/search"
API = "https://api.themoviedb.org/3"


def load_key():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    key = os.environ.get("TMDB_API_KEY")
    if not key:
        raise SystemExit("TMDB_API_KEY missing - put it in .env")
    return key


def tmdb_get(key, path, params):
    params = dict(params)
    headers = {"Accept": "application/json"}
    if key.startswith("ey"):  # long v4 read-access token (a JWT)
        headers["Authorization"] = f"Bearer {key}"
    else:
        params["api_key"] = key
    url = f"{API}{path}?{urllib.parse.urlencode(params)}"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                time.sleep(2 ** attempt)
                continue
            raise
    raise RuntimeError(f"TMDB kept failing for {path} {params.get('query')}")


def search(key, title, year):
    """Search with the year first, then without; cache each response."""
    results = []
    for y in ([year, None] if year else [None]):
        name = re.sub(r"[^\w]+", "_", f"{title}_{y}").strip("_")[:120] + ".json"
        f = CACHE / name
        if f.exists():
            data = json.loads(f.read_text())
        else:
            p = {"query": title, "include_adult": "false"}
            if y:
                p["year"] = y
            data = tmdb_get(key, "/search/movie", p)
            f.write_text(json.dumps(data))
            time.sleep(0.05)
        results += data.get("results", [])
    seen, uniq = set(), []
    for r in results:
        if r["id"] not in seen:
            seen.add(r["id"])
            uniq.append(r)
    return uniq


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"^the ", "", s.strip())
    return re.sub(r"\s+", " ", s).strip()


def score(title, year, cand):
    names = [cand.get("title", ""), cand.get("original_title", "")]
    sim = max(difflib.SequenceMatcher(None, norm(title), norm(n)).ratio() for n in names if n)
    cy = int(cand["release_date"][:4]) if cand.get("release_date") else None
    if year and cy:
        ys = {0: 1.0, 1: 0.8, 2: 0.4}.get(abs(year - cy), 0.0)
    else:
        ys = 0.5
    # small nudge so the well-known film wins a tie over an obscure namesake
    # popularity breaks ties between same-name films (10k+ votes = 1.0)
    pop = min(math.log10(cand.get("vote_count", 0) + 1) / 4, 1.0)
    return round(0.60 * sim + 0.25 * ys + 0.15 * pop, 3), cy


def main():
    key = load_key()
    CACHE.mkdir(parents=True, exist_ok=True)

    pinned = {}
    ov_path = ROOT / "data/overrides.csv"
    if ov_path.exists():
        with open(ov_path, newline="", encoding="utf-8") as f:
            for o in csv.DictReader(f):
                if o.get("tmdb_id"):
                    t = o.get("title") or o["sheet_title"]
                    pinned[t] = int(o["tmdb_id"])

    with open(ROOT / "data/clean/movies.csv", newline="", encoding="utf-8") as f:
        movies = list(csv.DictReader(f))

    # titles matched on a previous run are reused as-is (no API call); this is what keeps
    # CI runs fast, since the raw TMDB cache is not committed
    previous = {}
    prev_path = ROOT / "data/matches.csv"
    if prev_path.exists():
        with open(prev_path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["tmdb_id"] and r["confidence"] != "pinned":
                    previous[(r["title"], r["year"])] = r
    reused = 0

    out, counts = [], {"ok": 0, "check": 0, "missing": 0}
    for i, m in enumerate(movies, 1):
        title, year = m["title"], int(m["year"]) if m["year"] else None
        row = {"title": title, "year": year or "", "kind": m["kind"],
               "tmdb_id": "", "tmdb_title": "", "tmdb_year": "", "confidence": "", "status": "missing",
               "runner_up": ""}
        if title in pinned:
            row.update(tmdb_id=pinned[title], status="ok", confidence="pinned")
        elif (title, str(year or "")) in previous:
            p = previous[(title, str(year or ""))]
            row.update({k: p[k] for k in ("tmdb_id", "tmdb_title", "tmdb_year", "confidence", "status", "runner_up")})
            reused += 1
        else:
            cands = search(key, title, year)
            ranked = sorted(((score(title, year, c), c) for c in cands), key=lambda x: -x[0][0])
            if ranked:
                (best, cy), c = ranked[0]
                row.update(tmdb_id=c["id"], tmdb_title=c.get("title", ""), tmdb_year=cy or "",
                           confidence=best)
                gap = best - ranked[1][0][0] if len(ranked) > 1 else 1
                if len(ranked) > 1:
                    (s2, y2), c2 = ranked[1]
                    row["runner_up"] = f"{c2.get('title')} ({y2}) id={c2['id']} {s2}"
                row["status"] = "ok" if best >= 0.80 and gap >= 0.08 else "check"
        counts[row["status"]] += 1
        out.append(row)
        if i % 50 == 0:
            print(f"  {i}/{len(movies)}")

    with open(ROOT / "data/matches.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(out)

    print(f"done: {counts}  ({reused} reused from last run) -> data/matches.csv")
    for r in out:
        if r["status"] != "ok":
            print(f"  [{r['status']}] {r['title']} ({r['year']}) -> {r['tmdb_title']} ({r['tmdb_year']}) "
                  f"conf={r['confidence']}  | next: {r['runner_up']}")
    changed = [r for r in out if r["status"] == "ok" and r["tmdb_year"] and r["year"]
               and r["tmdb_year"] != r["year"]]
    if changed:
        print(f"\n{len(changed)} titles where TMDB's year differs from the sheet:")
        for r in changed:
            print(f"  {r['title']}: sheet {r['year']} -> TMDB {r['tmdb_year']}")


if __name__ == "__main__":
    main()
