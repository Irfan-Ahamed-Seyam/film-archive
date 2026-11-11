"""Step 1: read the watched-movies spreadsheet, normalise it, flag problems.

Input : data/raw/movies.csv       (Google Sheet export; columns: Name, Releasing Year)
        or data/raw/movies.xlsx    (the same sheet saved from Excel)
Output: data/clean/movies.csv     (title, year)
        data/clean/issues.csv     (rows a human should glance at)

Uses only the standard library (an .xlsx file is a zip of XML files).
"""
import csv
import datetime
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
ROOT = Path(__file__).resolve().parent.parent


def read_xlsx(path):
    """Yield each row of the first sheet as a dict {column letter: value}."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t")))
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        for row in sheet.findall(".//m:row", NS):
            cells = {}
            for c in row.findall("m:c", NS):
                v = c.find("m:v", NS)
                val = v.text if v is not None else ""
                if c.get("t") == "s":
                    val = shared[int(val)]
                elif c.get("t") == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter(f"{{{NS['m']}}}t"))
                cells[re.match(r"[A-Z]+", c.get("r")).group()] = val
            yield cells


def read_csv(path):
    """Same shape as read_xlsx: each row as {column letter: value}."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.reader(f):
            yield {chr(65 + i): v for i, v in enumerate(row)}


def clean_title(raw):
    t = re.sub(r"\s+", " ", str(raw)).strip()
    # Excel stores titles like "24" or "300" as numbers -> "24.0"
    if re.fullmatch(r"\d+\.0", t):
        t = t[:-2]
    return t


def main():
    if len(sys.argv) > 1:
        src = Path(sys.argv[1])
    else:  # prefer the Google Sheet export when present
        src = ROOT / "data/raw/movies.csv"
        if not src.exists():
            src = ROOT / "data/raw/movies.xlsx"
    out_dir = ROOT / "data/clean"
    out_dir.mkdir(parents=True, exist_ok=True)
    max_year = datetime.date.today().year + 1

    rows = list(read_csv(src) if src.suffix.lower() == ".csv" else read_xlsx(src))
    print(f"reading {src.name}")
    header = {k: v.strip().lower() for k, v in rows[0].items()}
    col_title = next(k for k, v in header.items() if v == "name")
    col_year = next(k for k, v in header.items() if "year" in v)

    # Hand corrections, keyed by the title/year exactly as written in the sheet
    overrides = {}
    ov_path = ROOT / "data/overrides.csv"
    if ov_path.exists():
        with open(ov_path, newline="", encoding="utf-8") as f:
            for o in csv.DictReader(f):
                overrides[(o["sheet_title"], o["sheet_year"])] = o

    movies, issues, seen = [], [], {}
    for n, r in enumerate(rows[1:], start=2):  # n = spreadsheet row number
        title = clean_title(r.get(col_title, ""))
        if not title:
            continue
        year_raw = (r.get(col_year) or "").strip()
        year = None
        try:
            year = int(float(year_raw)) if year_raw else None
        except ValueError:
            issues.append((n, title, year_raw, "year is not a number"))
        if year is None and not year_raw:
            issues.append((n, title, "", "missing year"))
        elif year and not 1888 <= year <= max_year:
            issues.append((n, title, year, "year out of range"))

        if title.isdigit() and (title, str(year or "")) not in overrides:
            issues.append((n, title, year, "title is only a number - check it is right"))

        kind = "movie"
        ov = overrides.pop((title, str(year or "")), None)
        if ov:
            title = ov["title"] or title
            year = int(ov["year"]) if ov["year"] else year
            kind = ov["kind"] or kind
            if kind == "skip":
                continue

        key = (title.lower(), year)
        if key in seen:
            issues.append((n, title, year, f"duplicate of row {seen[key]}"))
            continue
        seen[key] = n
        movies.append((title, year or "", kind))

    for (t, y) in overrides:
        issues.append(("-", t, y, "override in data/overrides.csv matched no row"))

    with open(out_dir / "movies.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["title", "year", "kind"])
        w.writerows(movies)
    with open(out_dir / "issues.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["sheet_row", "title", "year", "issue"])
        w.writerows(issues)

    print(f"{len(movies)} movies -> {out_dir / 'movies.csv'}")
    print(f"{len(issues)} issues -> {out_dir / 'issues.csv'}")
    for i in issues:
        print("  row {}: {} ({}) - {}".format(*i))


if __name__ == "__main__":
    main()
