// The numbers on the Stats page (/stats), saved as site/data/stats.json by each refresh: what everyone has caught and played together,
// which mods and converts each country plays, and the years the top plays are from.
import { plain } from '../site/mods.js';
import { turso } from './snapshot.mjs';

const FEW = 50; // a country with fewer top plays than this says little about how a country plays: two converts would be half of Greenland's
const BEST = 5; // plays to show for each year
const has = (...mods) => s => (s.mods.match(/../g) ?? []).some(m => mods.includes(m));
// In the order of the cards on the page
const STYLE = [s => s.map.convert, s => plain(s.mods), has('HD'), has('HR'), has('DT', 'NC'), has('EZ')];

// scores: rows as in best.json and plays.json, maps: by id, people: [{ id, name, country }], totals: { all: [fruit, seconds, plays], NO: … }
// The best play of each player first, so one player doesn't fill the list, and their other plays only where there's room left
function bestOf(plays) {
  const seen = new Set(), first = plays.filter(s => !seen.has(s.who.id) && seen.add(s.who.id));
  return [...first, ...plays.filter(s => !first.includes(s))].slice(0, BEST).sort((a, b) => b.pp - a.pp);
}
export function statsOf({ scores, maps, people, totals = {} }) {
  const by = new Map(people.map(p => [p.id, p]));
  const plays = scores.map(([uid, id, pp, , , , mods, date]) => ({ who: by.get(uid), id, pp, mods: mods ?? '', year: +date.slice(0, 4), map: maps[id] })).filter(s => s.who && s.map).sort((a, b) => b.pp - a.pp);
  const out = { totals, players: {}, style: {}, years: {}, maps: {} };
  const row = s => {
    out.maps[s.id] = [s.map.set, s.map.title, s.map.diff];
    return [s.who.id, s.who.name, s.who.country, s.id, s.pp, s.mods];
  };
  for (const [c, list] of [['all', plays], ...Map.groupBy(plays, s => s.who.country)]) {
    out.players[c] = new Set(list.map(s => s.who.id)).size;
    if (c !== 'all' && list.length >= FEW) out.style[c] = STYLE.map(is => Math.round(list.filter(is).length / list.length * 1000) / 10);
    out.years[c] = [...Map.groupBy(list, s => s.year)].sort((a, b) => a[0] - b[0]).map(([year, all]) => [year, all.length, bestOf(all).map(row)]);
  }
  return out;
}

// What everyone has caught, their seconds and their plays, per country and together. Whoever osu! gave no figures for this time counts with their last
// saved day: also those who left the leaderboard, so a total doesn't fall when someone stops playing
export async function totalsOf(people, figures, env = process.env) {
  const now = people.filter(p => figures.get(p.id)?.hits != null), home = new Map(people.map(p => [p.id, p.country])), out = { all: [0, 0, 0] };
  const add = (country, row) => { for (const k of ['all', country]) out[k] = (out[k] ?? [0, 0, 0]).map((x, i) => x + row[i]); };
  for (const p of now) { const f = figures.get(p.id); add(p.country, [f.hits, f.playTime ?? 0, f.plays ?? 0]); }
  for (const [id, country, ...row] of await lastSaved(now.map(p => p.id), env)) add(home.get(id) ?? country, row);
  return out;
}
// The last saved day of everyone but `ids`. It steps from player to player through the index: reading all rows would soon be a million at a time
const LAST = `WITH RECURSIVE saved(id) AS (SELECT min(user_id) FROM daily_stats
  UNION ALL SELECT (SELECT min(user_id) FROM daily_stats WHERE user_id > saved.id) FROM saved WHERE saved.id IS NOT NULL)
 SELECT d.user_id, d.country, d.total_hits, d.play_time, d.play_count FROM saved JOIN daily_stats d ON d.user_id = saved.id
  AND d.day = (SELECT day FROM daily_stats WHERE user_id = saved.id AND total_hits IS NOT NULL ORDER BY day DESC LIMIT 1)
 WHERE saved.id NOT IN (SELECT value FROM json_each(?))`;
async function lastSaved(ids, env) {
  if (!env.TURSO_URL || !env.TURSO_WRITE_TOKEN) return [];
  const [{ response }] = await turso([{ sql: LAST, args: [{ type: 'text', value: JSON.stringify(ids) }] }], env);
  return response.result.rows.map(row => row.map(v => v.type === 'null' ? 0 : v.type === 'text' ? v.value : Number(v.value)));
}
