-- Films visitors have recommended, and films the owner has put on the watchlist.
-- "Watched" is not stored: a film counts as watched once it appears in the collection.
CREATE TABLE films (
  tmdb_id        INTEGER PRIMARY KEY,
  title          TEXT    NOT NULL,
  year           INTEGER,
  poster_path    TEXT,
  status         TEXT    NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'watchlist', 'hidden')),
  added_by_owner INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  status_at      INTEGER NOT NULL
);

-- Every person behind a film: the original recommender and everyone who seconded it.
-- "voter" is a salted hash of the visitor's IP: never the IP itself.
CREATE TABLE voices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id    INTEGER NOT NULL REFERENCES films(tmdb_id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL CHECK (kind IN ('recommend', 'second')),
  name       TEXT,
  note       TEXT,
  voter      TEXT    NOT NULL,
  hidden     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (tmdb_id, voter)
);
CREATE INDEX voices_by_voter ON voices (voter, created_at);
CREATE INDEX films_by_status ON films (status, status_at);
