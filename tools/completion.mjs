// Builds site/data/completion.json: how many ranked osu!catch maps Nordic players have cleared, by country
// and by the year the map was ranked, and which maps nobody has cleared yet. Converts (osu! maps played in osu!catch) are only counted.
// Clears come from nordic_clears in Turso, filled once a month from osu!'s data dump by the farm list
// (CyCeph/ctb-track); the list of ranked maps comes from the farm list's public API.
// Runs after the data refresh. The dump part only does the work when there is a new dump. `node tools/completion.mjs [--force]`
// Between dumps, with OSU_CLIENT_ID + OSU_CLIENT_SECRET set, it also reads the osu! leaderboard (top 100) of every map still
// left: a Nordic pass there without NoFail counts as a clear at once, lazer scores included. Saved as `board`: { map id: [countries] }.
// How often each of those maps is played on osu! is looked up at the same time, saved as `plays` on the map.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { countries as nordic } from '../site/events.js';

const FILE = new URL('../site/data/completion.json', import.meta.url), CLEARS = new URL('../site/data/clears.json', import.meta.url);

async function query(sql, { TURSO_URL, TURSO_READ_TOKEN, TURSO_WRITE_TOKEN } = process.env) {
  const res = await fetch(`${TURSO_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '')}/v2/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${TURSO_READ_TOKEN || TURSO_WRITE_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql } }, { type: 'close' }] }), signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Turso ${res.status}`);
  const [x] = (await res.json()).results;
  if (x.type !== 'ok') throw new Error(x.error?.message ?? 'Turso error');
  return x.response.result.rows.map(r => r.map(v => v.type === 'integer' ? +v.value : v.value));
}

// clears: [map id, country]; day: the dump's date. A map ranked after it can't have clears in it, so it waits for the next dump.
export function completion(maps, clears, day) {
  const by = new Map();
  for (const [id, c] of clears) by.set(id, [...(by.get(id) ?? []), c]);
  const out = { day, total: 0, cleared: 0, countries: {}, years: {}, left: [] };
  for (const m of maps) {
    if (m.ranked_date.slice(0, 10) >= day) continue;
    const who = by.get(m.beatmap_id) ?? [], y = m.ranked_date.slice(0, 4), year = out.years[y] ??= [0, 0];
    out.total++; year[1]++;
    for (const c of who) out.countries[c] = (out.countries[c] ?? 0) + 1;
    if (who.length) { out.cleared++; year[0]++; }
    else out.left.push({ map: m.beatmap_id, set: m.beatmapset_id, title: m.title, artist: m.artist, diff: m.difficulty_name, sr: Math.round(m.difficulty_rating * 100) / 100, len: m.total_length, year: y, ranked: m.ranked_date.slice(0, 10) });
  }
  out.left.sort((a, b) => a.sr - b.sr);
  return out;
}

// Which countries cleared each map, so a country can list the maps it has left (data/clears.json, loaded when someone picks one).
// sets: [set id, artist, title, day ranked, [[map id, difficulty, stars, length, countries, plays], …]]; countries is a bit mask, in the order of `countries`
export function clearsBySet(maps, clears, day) {
  const countries = [...new Set(clears.map(([, c]) => c))].sort(), masks = new Map(), sets = new Map();
  for (const [id, c] of clears) masks.set(id, (masks.get(id) ?? 0) | 1 << countries.indexOf(c));
  for (const m of maps) {
    const ranked = m.ranked_date.slice(0, 10);
    if (ranked >= day) continue;
    if (!sets.has(m.beatmapset_id)) sets.set(m.beatmapset_id, [m.beatmapset_id, m.artist, m.title, ranked, []]);
    sets.get(m.beatmapset_id)[4].push([m.beatmap_id, m.difficulty_name, Math.round(m.difficulty_rating * 100) / 100, m.total_length, masks.get(m.beatmap_id) ?? 0]);
  }
  return { day, countries, sets: [...sets.values()] };
}

// rows: [scope, year, cleared, total] from nordic_convert_totals. Scope ALL counts a map once, however many countries cleared it.
export function converts(rows, day) {
  const out = { day, total: 0, cleared: 0, countries: {}, years: {}, lands: {} }; // lands: what each country cleared, by year
  for (const [scope, y, c, t] of rows) {
    if (scope === 'ALL') { out.cleared += c; out.total += t; out.years[y] = [c, t]; }
    else if (c) { out.countries[scope] = (out.countries[scope] ?? 0) + c; (out.lands[scope] ??= {})[y] = c; }
  }
  return out;
}

const NORDIC = new Set(Object.keys(nordic));
// scores: a map's osu! leaderboard -> the Nordic countries with a pass on it that didn't use NoFail
export const boardClears = scores => [...new Set(scores.filter(s => NORDIC.has(s.user?.country_code) && s.passed !== false && !s.mods?.some(m => (m.acronym ?? m) === 'NF')).map(s => s.user.country_code))].sort();

async function osuToken() {
  const { OSU_CLIENT_ID: client_id, OSU_CLIENT_SECRET: client_secret } = process.env;
  if (!client_id || !client_secret) return null;
  const res = await fetch('https://osu.ppy.sh/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id, client_secret, grant_type: 'client_credentials', scope: 'public' }) });
  if (!res.ok) throw new Error(`osu! refused the API key (${res.status})`);
  return (await res.json()).access_token;
}

// How often each map is played on osu!: map id -> plays. osu! answers for 50 maps at a time, and allows about 60 questions a minute
async function playCounts(ids, token) {
  const plays = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const started = Date.now();
    const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps?${ids.slice(i, i + 50).map(id => `ids[]=${id}`).join('&')}`, { headers: { Authorization: `Bearer ${token}`, 'x-api-version': '20240529' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) { console.log(`Play counts: ${r.status}`); break; }
    for (const b of (await r.json()).beatmaps) plays.set(b.id, b.playcount);
    await new Promise(done => setTimeout(done, Math.max(0, 1000 - (Date.now() - started))));
  }
  return plays;
}

async function checkBoards(out, old) {
  const access_token = await osuToken(), board = {};
  if (!access_token) return console.log('No osu! API key, skipping the leaderboard check');
  // Once seen it stays, as long as the dump still lists the map as left
  for (const m of out.left) if (old?.board?.[m.map]) board[m.map] = old.board[m.map];
  for (const m of out.left.filter(m => !board[m.map])) {
    const started = Date.now();
    const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps/${m.map}/scores?mode=fruits&limit=100`, { headers: { Authorization: `Bearer ${access_token}`, 'x-api-version': '20240529' }, signal: AbortSignal.timeout(30000) });
    if (r.ok) { const who = boardClears((await r.json()).scores ?? []); if (who.length) board[m.map] = who; }
    else console.log(`Leaderboard of ${m.map}: ${r.status}`);
    await new Promise(done => setTimeout(done, Math.max(0, 1000 - (Date.now() - started)))); // osu! allows about 60 a minute
  }
  out.board = board;
  const plays = await playCounts(out.left.map(m => m.map), access_token);
  for (const m of out.left) if (plays.has(m.map)) m.plays = plays.get(m.map);
  console.log(`Leaderboards: ${Object.keys(board).length} of ${out.left.length} maps left have a Nordic pass`);
}

// The converts themselves, one file per year (data/converts/2024.json) in the same format as clears.json, saved by the farm list with
// each dump. Too many to load at once, so the page only loads the year someone picks. Gives back the years there are lists for.
export async function convertLists(dump, day) {
  const rows = await query(`SELECT year FROM nordic_convert_sets WHERE dump = '${dump.replaceAll("'", "''")}' ORDER BY year`).catch(() => []); // no such table until the first import that saves them
  if (rows.length) await mkdir(new URL('../site/data/converts/', import.meta.url), { recursive: true });
  for (const [year] of rows) {
    const [[countries, sets]] = await query(`SELECT countries, sets FROM nordic_convert_sets WHERE year = '${+year}'`);
    await writeFile(new URL(`../site/data/converts/${+year}.json`, import.meta.url), JSON.stringify({ day, countries: JSON.parse(countries), sets: JSON.parse(sets) }));
  }
  return rows.map(([year]) => String(+year));
}

const dumpDay = name => name?.match(/^(\d{4})_(\d\d)_(\d\d)/)?.slice(1).join('-');

async function main() {
  if (!process.env.TURSO_URL) return console.log('No TURSO_URL, keeping the completion data as it is');
  const old = await readFile(FILE, 'utf8').then(JSON.parse, () => null);
  const meta = Object.fromEntries(await query("SELECT key, value FROM nordic_clears_meta WHERE key IN ('dump', 'convert_dump')"));
  const day = dumpDay(meta.dump), convertDay = dumpDay(meta.convert_dump);
  if (!day || (old?.day === day && (!convertDay || old.converts?.day === convertDay) && !process.argv.includes('--force'))) {
    if (!old) return;
    console.log('No new dump since', old.day);
    if (convertDay && !old.converts?.lists?.length) { const lists = await convertLists(meta.convert_dump, convertDay); if (lists.length) old.converts.lists = lists; }
    await checkBoards(old, old);
    return writeFile(FILE, JSON.stringify(old));
  }
  const clears = await query('SELECT beatmap_id, country FROM nordic_clears');
  const res = await fetch('https://track.cyceph.xyz/api/maps', { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Farm list ${res.status}`);
  const maps = await res.json(), out = completion(maps, clears, day);
  if (!out.cleared) throw new Error('No clears matched the map list; keeping the old data.');
  const c = convertDay && converts(await query('SELECT scope, year, cleared, total FROM nordic_convert_totals'), convertDay);
  if (c?.cleared) out.converts = { ...c, lists: await convertLists(meta.convert_dump, convertDay) }; else if (old?.converts) out.converts = old.converts;
  await checkBoards(out, old).catch(e => console.log('Leaderboard check failed:', e.message));
  const bySet = clearsBySet(maps, clears, day), diffs = bySet.sets.flatMap(x => x[4]);
  const token = await osuToken().catch(() => null), plays = token ? await playCounts(diffs.map(d => d[0]), token).catch(e => (console.log('Play counts failed:', e.message), new Map())) : new Map();
  for (const d of diffs) if (plays.has(d[0])) d.push(plays.get(d[0]));
  await writeFile(CLEARS, JSON.stringify(bySet));
  await writeFile(FILE, JSON.stringify(out));
  console.log(`${out.cleared} of ${out.total} ranked maps and ${out.converts?.cleared ?? 'no'} of ${out.converts?.total ?? 0} converts cleared, as of ${day}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
