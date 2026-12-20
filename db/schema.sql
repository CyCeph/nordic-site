-- Turso database "nordic-catch". CatchLog (the Discord bot) writes these rows as it posts;
-- the website reads the last 30 days through /api. Already applied to the live database.

CREATE TABLE top_plays (
  score_id      INTEGER PRIMARY KEY,           -- osu! score id, so a re-post never duplicates
  user_id       INTEGER NOT NULL,
  username      TEXT    NOT NULL,
  country       TEXT    NOT NULL,              -- NO, SE, FI, DK, IS, FO, GL, AX
  beatmap_id    INTEGER NOT NULL,
  beatmapset_id INTEGER NOT NULL,
  artist        TEXT    NOT NULL,
  title         TEXT    NOT NULL,
  version       TEXT    NOT NULL,
  stars         REAL,                          -- with the play's mods
  mods          TEXT    NOT NULL DEFAULT '',   -- e.g. HDHR, empty = no mod
  pp            REAL    NOT NULL,
  accuracy      REAL    NOT NULL,              -- 0-100
  max_combo     INTEGER,
  misses        INTEGER,
  grade         TEXT,                          -- XH, X, SH, S, A, ...
  position      INTEGER NOT NULL,              -- place in the player's top 100, 1 = best
  set_at        TEXT    NOT NULL,              -- ISO 8601 UTC, when the play was set
  posted_at     TEXT    NOT NULL               -- ISO 8601 UTC, when the bot posted it
);

CREATE TABLE milestones (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  username    TEXT    NOT NULL,
  country     TEXT    NOT NULL,
  kind        TEXT    NOT NULL CHECK (kind IN ('pp', 'global_rank', 'country_rank')),
  value       INTEGER NOT NULL,                -- e.g. 10000 (pp), 1000 (rank)
  reached_at  TEXT    NOT NULL,                -- ISO 8601 UTC
  UNIQUE (user_id, kind, value)
);

CREATE INDEX idx_top_plays_set_at ON top_plays (set_at DESC);
CREATE INDEX idx_milestones_reached_at ON milestones (reached_at DESC);
