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

// What everyone on the leaderboard has caught, their seconds and their plays, per country and together. osu! says nothing about players it stopped
// ranking, so those count with their last saved day
export async function totalsOf(people, figures, env = process.env) {
  const gone = people.filter(p => figures.get(p.id)?.hits == null).map(p => p.id), last = gone.length ? await lastSaved(gone, env) : new Map(), out = { all: [0, 0, 0] };
  for (const p of people) {
    const f = figures.get(p.id), row = f?.hits != null ? [f.hits, f.playTime ?? 0, f.plays ?? 0] : last.get(p.id);
    if (row) for (const k of ['all', p.country]) out[k] = (out[k] ?? [0, 0, 0]).map((x, i) => x + row[i]);
  }
  return out;
}
const LAST = `SELECT d.user_id, d.total_hits, d.play_time, d.play_count FROM json_each(?) AS j JOIN daily_stats d ON d.user_id = j.value
  AND d.day = (SELECT day FROM daily_stats WHERE user_id = j.value AND total_hits IS NOT NULL ORDER BY day DESC LIMIT 1)`;
async function lastSaved(ids, env) {
  if (!env.TURSO_URL || !env.TURSO_WRITE_TOKEN) return new Map();
  const [{ response }] = await turso([{ sql: LAST, args: [{ type: 'text', value: JSON.stringify(ids) }] }], env);
  return new Map(response.result.rows.map(row => row.map(v => v.type === 'null' ? 0 : Number(v.value))).map(([id, ...x]) => [id, x]));
}
