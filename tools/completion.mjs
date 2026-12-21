// Builds site/data/completion.json: how many ranked osu!catch maps Nordic players have cleared, by country
// and by the year the map was ranked, and which maps nobody has cleared yet. Converts (osu! maps played in osu!catch) are only counted.
// Clears come from nordic_clears in Turso, filled once a month from osu!'s data dump by the farm list
// (CyCeph/ctb-track); the list of ranked maps comes from the farm list's public API.
// Runs after the data refresh and only does the work when there is a new dump. `node tools/completion.mjs [--force]`
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const FILE = new URL('../site/data/completion.json', import.meta.url);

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
    else out.left.push({ map: m.beatmap_id, set: m.beatmapset_id, title: m.title, artist: m.artist, diff: m.difficulty_name, sr: Math.round(m.difficulty_rating * 100) / 100, len: m.total_length, year: y });
  }
  out.left.sort((a, b) => a.sr - b.sr);
  return out;
}

// rows: [scope, year, cleared, total] from nordic_convert_totals. Scope ALL counts a map once, however many countries cleared it.
export function converts(rows, day) {
  const out = { day, total: 0, cleared: 0, countries: {}, years: {} };
  for (const [scope, y, c, t] of rows) {
    if (scope === 'ALL') { out.cleared += c; out.total += t; out.years[y] = [c, t]; }
    else if (c) out.countries[scope] = (out.countries[scope] ?? 0) + c;
  }
  return out;
}

const dumpDay = name => name?.match(/^(\d{4})_(\d\d)_(\d\d)/)?.slice(1).join('-');

async function main() {
  if (!process.env.TURSO_URL) return console.log('No TURSO_URL, keeping the completion data as it is');
  const old = await readFile(FILE, 'utf8').then(JSON.parse, () => null);
  const meta = Object.fromEntries(await query("SELECT key, value FROM nordic_clears_meta WHERE key IN ('dump', 'convert_dump')"));
  const day = dumpDay(meta.dump), convertDay = dumpDay(meta.convert_dump);
  if (!day || (old?.day === day && (!convertDay || old.converts?.day === convertDay) && !process.argv.includes('--force'))) return console.log('No new dump since', old?.day);
  const clears = await query('SELECT beatmap_id, country FROM nordic_clears');
  const res = await fetch('https://track.cyceph.xyz/api/maps', { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Farm list ${res.status}`);
  const out = completion(await res.json(), clears, day);
  if (!out.cleared) throw new Error('No clears matched the map list; keeping the old data.');
  const c = convertDay && converts(await query('SELECT scope, year, cleared, total FROM nordic_convert_totals'), convertDay);
  if (c?.cleared) out.converts = c; else if (old?.converts) out.converts = old.converts;
  await writeFile(FILE, JSON.stringify(out));
  console.log(`${out.cleared} of ${out.total} ranked maps and ${out.converts?.cleared ?? 'no'} of ${out.converts?.total ?? 0} converts cleared, as of ${day}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
