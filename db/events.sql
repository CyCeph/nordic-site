-- Turso database "nordic-events": song suggestions and votes for the speedmapping event.
-- Kept apart from "nordic-catch", so the website's write token can't touch the clears, stats or CatchLog's rows.

CREATE TABLE songs (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  round     INTEGER NOT NULL,
  user_id   INTEGER NOT NULL,                  -- osu! id of who suggested it
  username  TEXT    NOT NULL,
  artist    TEXT    NOT NULL,
  title     TEXT    NOT NULL,
  url       TEXT    NOT NULL DEFAULT '',       -- where to listen
  added_at  TEXT    NOT NULL,                  -- ISO 8601 UTC
  UNIQUE (round, user_id)                      -- one suggestion each
);

CREATE TABLE votes (
  song_id   INTEGER NOT NULL,
  user_id   INTEGER NOT NULL,
  voted_at  TEXT    NOT NULL,
  PRIMARY KEY (song_id, user_id)
);
