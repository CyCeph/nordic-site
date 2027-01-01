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
  by_admin  INTEGER NOT NULL DEFAULT 0         -- 1 = added by the event manager, who can add as many as they like
);
CREATE UNIQUE INDEX songs_one_each ON songs (round, user_id) WHERE by_admin = 0; -- one suggestion each for everyone else

-- Who takes part in a round. Only their votes count.
CREATE TABLE participants (
  round     INTEGER NOT NULL,
  user_id   INTEGER NOT NULL,                  -- osu! id
  username  TEXT    NOT NULL,
  joined_at TEXT    NOT NULL,
  removed   INTEGER NOT NULL DEFAULT 0,        -- 1 = taken off the list or not let in; they can't join again by themselves. 2 = asking to join (not Nordic and no earlier round)
  PRIMARY KEY (round, user_id)
);

-- What an admin saved for a round on the website. No row = the values in site/events.js
CREATE TABLE rounds (
  round       INTEGER PRIMARY KEY,
  starts_at   TEXT    NOT NULL DEFAULT '',     -- ISO 8601 UTC, '' = not decided yet
  signups     INTEGER NOT NULL DEFAULT 0,      -- 1 = people can join
  voting      INTEGER NOT NULL,                -- 1 = open
  song        TEXT    NOT NULL DEFAULT '',     -- the winner, '' = not picked yet
  updated_by  INTEGER NOT NULL,                -- osu! id
  updated_at  TEXT    NOT NULL
);

-- The website never shows who voted for what, only the counts.
CREATE TABLE votes (
  song_id   INTEGER NOT NULL,
  user_id   INTEGER NOT NULL,                  -- osu! id
  PRIMARY KEY (song_id, user_id)
);

-- Who helps run the site, set on the Admin page. The owner is in site/events.js and never in here.
CREATE TABLE roles (
  user_id   INTEGER PRIMARY KEY,               -- osu! id
  username  TEXT    NOT NULL,
  role      TEXT    NOT NULL CHECK (role IN ('admin', 'organizer', 'moderator')),
  added_by  INTEGER NOT NULL,                  -- osu! id
  added_at  TEXT    NOT NULL                   -- ISO 8601 UTC
);

-- Tournaments coming up, set on the Admin page. The site stops showing one after its day.
CREATE TABLE tournaments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT    NOT NULL,
  url       TEXT    NOT NULL DEFAULT '',
  date      TEXT    NOT NULL,                  -- YYYY-MM-DD, the day it starts
  note      TEXT    NOT NULL DEFAULT '',
  added_by  INTEGER NOT NULL,                  -- osu! id
  added_at  TEXT    NOT NULL
);

-- What admins set for the whole site: the notice, Discord invites, swapped weekly maps and who is blocked from Feedback (keys in api/_events.js).
-- Also the rest of a speedmapping round: 'round:5' = { suggestions, file }, and 'finished:5' = the round as in past in site/events.js (api/event.js)
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT    NOT NULL,                -- '' = taken away
  updated_by  INTEGER NOT NULL,                -- osu! id
  updated_at  TEXT    NOT NULL
);

-- Nordic players who signed in: their top plays are fetched too, whatever their rank (api/members.js, tools/update.mjs)
CREATE TABLE members (
  user_id     INTEGER PRIMARY KEY,             -- osu! id
  country     TEXT    NOT NULL,
  listed      INTEGER NOT NULL DEFAULT 1,      -- 0 = they asked us to leave their plays out
  updated_at  TEXT    NOT NULL,                -- ISO 8601 UTC
  username    TEXT    NOT NULL DEFAULT ''      -- as it was when they were saved
);

-- Players from other countries who signed in, only to see who uses the site (api/members.js, which also makes this table)
CREATE TABLE IF NOT EXISTS guests (
  user_id     INTEGER PRIMARY KEY,             -- osu! id
  username    TEXT    NOT NULL,                -- as it was when they were saved
  country     TEXT    NOT NULL,
  first_seen  TEXT    NOT NULL                 -- ISO 8601 UTC
);

-- The yearly vote for the top Nordic players: one list each per year (api/ballot.js, which also makes this table). The website never shows who voted for whom.
-- When a vote closes is in settings: 'topvote:2026', and 'topshown:2026' once everyone may see its results
CREATE TABLE IF NOT EXISTS ballots (
  year        INTEGER NOT NULL,
  user_id     INTEGER NOT NULL,                -- osu! id
  picks       TEXT    NOT NULL,                -- [[osu! id, name], …], best first, up to 10
  best        TEXT    NOT NULL DEFAULT '{}',   -- the optional specialists: { hr: [osu! id, name], … }, keys in site/events.js
  voted_at    TEXT    NOT NULL,                -- ISO 8601 UTC
  rank        INTEGER,                         -- the voter's osu!catch global rank when they first voted, empty when osu! had none
  PRIMARY KEY (year, user_id)
);

-- How many times each visitor asked which maps a player has passed in the last 10 minutes, for the limit (api/_passed.js, which also makes this table).
-- who is a code made from their address, never the address itself, and 'all' is everyone together
CREATE TABLE IF NOT EXISTS lookups (
  who   TEXT PRIMARY KEY,
  since INTEGER NOT NULL, -- seconds since 1970
  n     INTEGER NOT NULL
);

-- Who sent feedback in the last 24 hours, for the limit (api/feedback.js, which also makes this table). The messages go to Discord and are not kept
CREATE TABLE IF NOT EXISTS feedback (
  user_id     INTEGER NOT NULL,                -- osu! id
  sent_at     TEXT    NOT NULL                 -- ISO 8601 UTC
);
