"""Step 3: fetch the card details for every matched title.

Input : data/matches.csv
Output: data/movies.json          the site's single data file
        data/posters/<tmdb_id>.jpg poster images (w342)
        data/cache/movie/<id>.json raw TMDB responses, so re-runs only fetch new titles

Only keeps what people talk about when recommending a film:
title, year, runtime, genres, tagline, short overview, director, top cast,
franchise. No scores, trailers or streaming info, by design.
"""
import csv
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from match import ROOT, load_key, tmdb_get  # noqa: E402

CACHE = ROOT / "data/cache/movie"
POSTERS = ROOT / "data/posters"
SITE_POSTERS = ROOT / "site/public/img/p"   # committed WebP versions
IMG = "https://image.tmdb.org/t/p"
CAST_SIZE = 4


def fetch(key, tmdb_id):
    f = CACHE / f"{tmdb_id}.json"
    if f.exists():
        return json.loads(f.read_text())
    data = tmdb_get(key, f"/movie/{tmdb_id}",
                    {"append_to_response": "credits,external_ids"})
    f.write_text(json.dumps(data))
    return data


def download_poster(tmdb_id, path):
    out = POSTERS / f"{tmdb_id}.jpg"
    if (SITE_POSTERS / f"{tmdb_id}.webp").exists():
        return True  # the site already has it
    if out.exists() or not path:
        return out.exists()
    with urllib.request.urlopen(f"{IMG}/w342{path}", timeout=30) as r:
        out.write_bytes(r.read())
    return True


def short_overview(text, limit=300):
    """First sentence(s) up to ~limit chars - a pitch, not a plot summary."""
    if not text or len(text) <= limit:
        return text or ""
    cut = text[:limit]
    end = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    return cut[: end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "…"


def build(m, d):
    crew = d.get("credits", {}).get("crew", [])
    cast = sorted(d.get("credits", {}).get("cast", []), key=lambda c: c.get("order", 99))
    coll = d.get("belongs_to_collection")
    rd = d.get("release_date") or ""
    return {
        "id": d["id"],
        "kind": m["kind"],
        "title": d.get("title") or m["title"],
        "original_title": d["original_title"] if d.get("original_title") != d.get("title") else None,
        "sheet_title": m["title"],
        "year": int(rd[:4]) if rd else (int(m["year"]) if m["year"] else None),
        "release_date": rd or None,
        "runtime": d.get("runtime") or None,
        "language": d.get("original_language"),
        "countries": [c["iso_3166_1"] for c in d.get("production_countries", [])],
        "genres": [g["name"] for g in d.get("genres", [])],
        "tagline": d.get("tagline") or None,
        "overview": short_overview(d.get("overview")),
        "directors": [c["name"] for c in crew if c.get("job") == "Director"],
        "cast": [{"name": c["name"], "character": c.get("character") or None} for c in cast[:CAST_SIZE]],
        "collection": {"id": coll["id"], "name": coll["name"]} if coll else None,
        "poster": f"posters/{d['id']}.jpg" if d.get("poster_path") else None,
        "backdrop_path": d.get("backdrop_path"),
        "imdb_id": d.get("external_ids", {}).get("imdb_id") or d.get("imdb_id"),
    }


def main():
    key = load_key()
    CACHE.mkdir(parents=True, exist_ok=True)
    POSTERS.mkdir(parents=True, exist_ok=True)

    with open(ROOT / "data/matches.csv", newline="", encoding="utf-8") as f:
        matches = [m for m in csv.DictReader(f) if m["tmdb_id"]]

    # films already enriched on a previous run are reused, so only new films hit TMDB
    known = {}
    prev = ROOT / "data/movies.json"
    if prev.exists() and "--refresh" not in sys.argv:
        known = {str(mv["id"]): mv for mv in json.loads(prev.read_text())}
    fetched = 0

    def work(m):
        nonlocal fetched
        old = known.get(str(m["tmdb_id"]))
        if old:
            return {**old, "kind": m["kind"], "sheet_title": m["title"]}
        fetched += 1
        d = fetch(key, m["tmdb_id"])
        try:
            download_poster(d["id"], d.get("poster_path"))
        except Exception as e:  # a missing poster shouldn't stop the run
            print(f"  poster failed for {d.get('title')}: {e}")
        return build(m, d)

    with ThreadPoolExecutor(max_workers=8) as pool:
        movies = list(pool.map(work, matches))

    # same TMDB film listed twice in the sheet under different names
    seen, unique = set(), []
    for mv in movies:
        if mv["id"] in seen:
            print(f"  duplicate film: {mv['sheet_title']} -> {mv['title']} (skipped)")
            continue
        seen.add(mv["id"])
        unique.append(mv)
    unique.sort(key=lambda x: (x["title"].lower(), x["year"] or 0))

    out = ROOT / "data/movies.json"
    out.write_text(json.dumps(unique, ensure_ascii=False, indent=1))

    n = len(unique)
    pct = lambda k: f"{sum(1 for x in unique if k(x))}/{n}"
    print(f"{n} titles -> {out}  ({fetched} fetched from TMDB, the rest reused)")
    print("  poster   ", pct(lambda x: x["poster"]))
    print("  runtime  ", pct(lambda x: x["runtime"]))
    print("  director ", pct(lambda x: x["directors"]))
    print("  cast     ", pct(lambda x: x["cast"]))
    print("  tagline  ", pct(lambda x: x["tagline"]))
    print("  franchise", pct(lambda x: x["collection"]))


if __name__ == "__main__":
    main()
