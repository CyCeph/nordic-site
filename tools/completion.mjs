// Builds site/data/completion.json: how many ranked osu!catch maps Nordic players have cleared, by country
// and by the year the map was ranked, and which maps nobody has cleared yet.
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

async function main() {
  if (!process.env.TURSO_URL) return console.log('No TURSO_URL, keeping the completion data as it is');
  const old = await readFile(FILE, 'utf8').then(JSON.parse, () => null);
  const [[dump] = []] = await query("SELECT value FROM nordic_clears_meta WHERE key = 'dump'");
  const day = dump?.match(/^(\d{4})_(\d\d)_(\d\d)/)?.slice(1).join('-');
  if (!day || (old?.day === day && !process.argv.includes('--force'))) return console.log('No new dump since', old?.day);
  const clears = await query('SELECT beatmap_id, country FROM nordic_clears');
  const res = await fetch('https://track.cyceph.xyz/api/maps', { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Farm list ${res.status}`);
  const out = completion(await res.json(), clears, day);
  if (!out.cleared) throw new Error('No clears matched the map list; keeping the old data.');
  await writeFile(FILE, JSON.stringify(out));
  console.log(`${out.cleared} of ${out.total} ranked maps cleared, as of ${day}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
