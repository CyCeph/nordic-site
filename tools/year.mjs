// The numbers behind the page of a year (/year/2027): site/data/years/2027.json, made by each refresh (tools/update.mjs).
// The first refresh after New Year makes it one last time and marks it final. From then on only what someone asked us to leave out goes.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { plain } from '../site/mods.js';
import { firstYear } from '../site/events.js';
import { readYear } from './snapshot.mjs';

const YEARS = new URL('../site/data/years/', import.meta.url), SHOWN = 5; // players per specialty
const has = (mods, ...any) => (mods.match(/../g) ?? []).some(m => any.includes(m));
// The specialties of the yearly vote that top plays say something about. A play with several mods counts for each of them
const KINDS = { nm: s => plain(s[6]), hd: s => has(s[6], 'HD'), hr: s => has(s[6], 'HR'), dt: s => has(s[6], 'DT', 'NC'), fl: s => has(s[6], 'FL'), convert: (s, m) => m.convert };

// stats: readYear. people: everyone on the leaderboard. plays, global: top plays and global #1s as in best.json and firsts.json. weeks: as in weekly.json.
// checked: whose passes of the weekly maps we look for. old: the file as it was. off: who asked us to leave their plays out
export function buildYear(year, { stats, people, plays, maps, global, weeks, checked, old = {}, off = [], final = false }) {
  const during = date => date.startsWith(`${year}-`), by = new Map(people.map(p => [p.id, p])), holds = new Set(plays.map(s => s[0]));
  const mine = Map.groupBy(plays.filter(s => during(s[7]) && by.has(s[0])).sort((a, b) => b[2] - a[2]), s => s[0]), all = [...mine.values()].flat().sort((a, b) => b[2] - a[2]);
  // osu! only lists someone's 100 newest #1s, so each refresh adds the ones it sees. One they lost again still counts
  const taken = {};
  for (const [id, list] of Object.entries(old.taken ?? {})) if (!off.includes(+id)) taken[id] = [...list]; // also of someone missing this time: they can be back in the next refresh
  for (const [id, map, , , , , , date] of global) if (during(date) && by.has(id) && !(taken[id] ??= []).includes(map)) taken[id].push(map);
  // Every play that made someone's top 100, also those pushed out since: { osu! id: [how many, the newest one's date] }. A refresh only adds newer ones
  const got = Object.fromEntries(Object.entries(old.got ?? {}).filter(([id]) => !off.includes(+id)));
  for (const [id, list] of mine) { const [count, last] = got[id] ?? [0, '']; got[id] = [count + list.filter(s => s[7] > last).length, list.reduce((a, s) => s[7] > a ? s[7] : a, last)]; }
  const passed = new Map();
  for (const w of Object.values(weeks)) {
    const on = new Set(w.picks.map(p => w.swaps?.[p.level] ?? p.map)); // not a map an admin swapped away
    for (const s of w.scores) if (during(s[7]) && on.has(s[1])) passed.set(s[0], (passed.get(s[0]) ?? 0) + 1);
  }
  // Someone's best play stays after it drops out of their top 100. While it is in there, osu!'s newest pp for it counts
  const key = (id, map, mods) => `${id} ${map} ${mods}`, held = new Set(plays.map(s => key(s[0], s[1], s[6])));
  const before = new Map((old.players ?? []).map(p => [p[0], p])), players = [], titles = {};
  const show = s => { titles[s[1]] = [maps[s[1]].title, maps[s[1]].set]; return [s[1], s[2], s[6]]; };
  const bestOf = (id, [top]) => {
    const had = !off.includes(id) && before.get(id)?.[9];
    if (!had || held.has(key(id, had[0], had[2])) || top?.[2] >= had[1]) return top ? show(top) : 0;
    titles[had[0]] = old.maps[had[0]];
    return had;
  };
  for (const p of people) {
    const x = stats.get(p.id), top = mine.get(p.id) ?? [], firsts = taken[p.id]?.length ?? (holds.has(p.id) ? 0 : null), weekly = passed.get(p.id) ?? (checked.has(p.id) ? 0 : null);
    if (!(x?.plays > 0) && !got[p.id] && !firsts && !weekly) continue;
    // Someone osu! no longer ranks has no hours in the daily stats: keep the ones we had
    const hours = x?.seconds != null ? Math.round(x.seconds / 360) / 10 : before.get(p.id)?.[6] ?? null;
    players.push([p.id, p.name, p.country, x ? Math.round(x.pp) : null, x?.was ?? null, x?.rank ?? null, hours, x?.plays ?? null, got[p.id]?.[0] ?? (holds.has(p.id) ? 0 : null), bestOf(p.id, top), firsts, weekly, ...x?.since ? [x.since] : []]);
  }
  players.sort((a, b) => (b[3] ?? -Infinity) - (a[3] ?? -Infinity));
  // The best ones per specialty stay in the running too
  const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, fits]) => {
    const now = all.filter(s => fits(s, maps[s[1]])).map(s => [s[0], s[1], s[2], s[6]]), gone = (old.kinds?.[k] ?? []).filter(([id, map, , mods]) => by.has(id) && !off.includes(id) && !held.has(key(id, map, mods))), seen = new Set();
    const list = [...now, ...gone].sort((a, b) => b[2] - a[2]).filter(([id]) => !seen.has(id) && seen.add(id)).slice(0, SHOWN);
    for (const [, id] of list) titles[id] ??= maps[id] ? [maps[id].title, maps[id].set] : old.maps[id];
    return [k, list];
  }));
  return { year, to: [...stats.values()].map(x => x.day).sort().at(-1) ?? null, ...final && { final }, players, top: people.filter(p => p.nordic && p.nordic <= 100).map(p => p.id), kinds, maps: titles, taken, got };
}

// A year that is over stays as it was, except for the plays of someone who asked us to leave them out
export function leaveOut(file, off) {
  const players = file.players.map(p => off.includes(p[0]) ? p.with(8, null).with(9, 0).with(10, null) : p), kinds = Object.fromEntries(Object.entries(file.kinds).map(([k, l]) => [k, l.filter(s => !off.includes(s[0]))]));
  const used = new Set([...players.filter(p => p[9]).map(p => p[9][0]), ...Object.values(kinds).flat().map(s => s[1])]);
  return { ...file, players, kinds, maps: Object.fromEntries(Object.entries(file.maps).filter(([id]) => used.has(+id))), ...Object.fromEntries(['taken', 'got'].map(k => [k, Object.fromEntries(Object.entries(file[k]).filter(([id]) => !off.includes(+id)))])) };
}

// The daily stats can't be read: go on with the ones in the file. Top plays and #1s don't come from there, and are gone if we don't count them now
const asBefore = old => new Map(old.players.filter(p => p[3] != null).map(([id, , , pp, was, rank, hours, plays, , , , , since = null]) => [id, { day: old.to, since, pp, was, rank, plays, seconds: hours == null ? null : hours * 3600 }]));

// Next year's file is there a week early, empty, so the page has something to open at New Year
export const emptyYear = year => ({ year, to: null, players: [], top: [], kinds: {}, maps: {}, taken: {}, got: {} });
export async function updateYears(now, input, { dir = YEARS, read = readYear } = {}) {
  let failed;
  await mkdir(dir, { recursive: true });
  for (let year = firstYear; year <= new Date(+now + 7 * 864e5).getUTCFullYear(); year++) {
    const file = new URL(`${year}.json`, dir), text = await readFile(file, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; }), old = text ? JSON.parse(text) : emptyYear(year);
    let stats = null, final = year < now.getUTCFullYear();
    if (!old.final && year <= now.getUTCFullYear()) try { stats = await read(year); } catch (e) { failed = e; stats = asBefore(old); final = false; }
    const next = old.final ? leaveOut(old, input.off ?? []) : stats ? buildYear(year, { ...input, stats, old, final }) : old;
    if (JSON.stringify(next) !== text) await writeFile(file, JSON.stringify(next));
  }
  if (failed) throw failed;
}
