// Every passed play we see, one row each in the Turso table played (db/schema.sql), for a look back at the year: most played maps, favourite mods, busiest days.
// They come from osu!'s recent plays, 24 hours back, which each refresh fetches for the top 25 in each country and everyone who signed in. Nothing on the site shows them yet
import { turso } from './snapshot.mjs';

const BATCH = 1000; // rows per statement
// Made here too, so there is nothing to set up by hand
const MAKE = [`CREATE TABLE IF NOT EXISTS played (user_id INTEGER NOT NULL, at TEXT NOT NULL, map INTEGER NOT NULL, mods TEXT NOT NULL, PRIMARY KEY (user_id, at)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS played_maps (map INTEGER PRIMARY KEY, mapset INTEGER, title TEXT, artist TEXT, mapper TEXT, len INTEGER)`];
// A play or a map we already have is left alone, so a refresh can send the same day again
const PLAYS = `INSERT OR IGNORE INTO played (user_id, at, map, mods) SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?)`;
const MAPS = `INSERT OR IGNORE INTO played_maps (map, mapset, title, artist, mapper, len) SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5 FROM json_each(?)`;
const LEAVE = `DELETE FROM played WHERE user_id IN (SELECT value FROM json_each(?))`;

// recent: osu!'s own score objects. off: who asked us to leave their plays out, theirs go
export async function savePlayed(recent, off = [], env = process.env) {
  if (!env.TURSO_URL || !env.TURSO_WRITE_TOKEN) return null;
  const mine = recent.filter(s => !off.includes(s.user_id));
  const plays = mine.map(s => [s.user_id, s.ended_at.slice(0, 19), s.beatmap_id ?? s.beatmap.id, s.mods.map(m => m.acronym).filter(m => m !== 'CL').join('')]);
  const maps = [...new Map(mine.filter(s => s.beatmap && s.beatmapset).map(s => [s.beatmap.id, [s.beatmap.id, s.beatmapset.id, s.beatmapset.title, s.beatmapset.artist, s.beatmapset.creator, s.beatmap.total_length]])).values()];
  const send = (sql, rows) => Array.from({ length: Math.ceil(rows.length / BATCH) }, (_, i) => ({ sql, args: [{ type: 'text', value: JSON.stringify(rows.slice(i * BATCH, (i + 1) * BATCH)) }] }));
  for (const stmt of [...MAKE.map(sql => ({ sql })), ...send(MAPS, maps), ...send(PLAYS, plays), ...send(LEAVE, off)]) await turso([stmt], env).catch(() => turso([stmt], env)); // one more try: doing it twice changes nothing
  return plays.length;
}
