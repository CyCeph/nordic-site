// Refreshes site/data from osu!. Run: node tools/update.mjs
// With OSU_CLIENT_ID + OSU_CLIENT_SECRET set it uses the official API (do this for scheduled runs).
// Name countries to refresh only those: node tools/update.mjs FO GL
// Without keys it reads the same public pages a visitor sees, slowly; fine for trying things out.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { snapshotRows, writeSnapshot } from './snapshot.mjs';
import { starKey } from '../site/mods.js';

const COUNTRIES = ['NO', 'SE', 'FI', 'DK', 'IS', 'FO', 'GL', 'AX'];
const DATA = new URL('../site/data/', import.meta.url);
const WITH_SCORES = 25; // players per country whose top plays are fetched
const ALWAYS = new Set([7297777]); // stays on the leaderboard whatever osu! does with the account
const PAUSE = 1100; // ms between requests: osu! asks for 60 a minute at most
const { OSU_CLIENT_ID: cid, OSU_CLIENT_SECRET: secret } = process.env;
const extra = new Map(); // osu!'s full figures per player this run, for the daily snapshot
const sleep = ms => new Promise(r => setTimeout(r, ms));

let token;
async function get(url, tries = 3, body) {
  await sleep(PAUSE);
  const headers = token ? { Authorization: `Bearer ${token}`, Accept: 'application/json', 'x-api-version': '20240728' } : {};
  try {
    const res = await fetch(url, body ? { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${res.status} from ${url}`);
    return await res.text();
  } catch (e) {
    if (tries <= 1) throw e;
    await sleep(15000);
    return get(url, tries - 1, body);
  }
}

const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const num = s => +s.replace(/[^\d.]/g, '');

export function parseRankingPage(html, country) {
  return html.split('<tr class="ranking-page-table__row').slice(1).map(row => {
    const id = +row.match(/data-user-id="(\d+)"/)[1];
    const name = decode(row.match(/data-ellipsis-tooltip="0">\s*([\s\S]*?)\s*<\/span>/)[1]);
    const c = [...row.matchAll(/<td class="([^"]*)">\s*([^<]*?)\s*<\/td>/g)].map(m => m[2]).filter(Boolean);
    // rank, accuracy, play count, ranked score, pp, SS, S, A
    return { id, name, country, rank: num(c[0]), acc: num(c[1]), plays: num(c[2]), pp: num(c[4]) };
  });
}

async function ranking(country) {
  if (!token) return parseRankingPage(await get(`https://osu.ppy.sh/rankings/fruits/global/performance?country=${country}`), country);
  const { ranking } = JSON.parse(await get(`https://osu.ppy.sh/api/v2/rankings/fruits/performance?country=${country}`));
  ranking.forEach((s, i) => extra.set(s.user.id, { pp: s.pp, globalRank: s.global_rank ?? null, countryRank: s.country_rank ?? i + 1, acc: s.hit_accuracy,
    plays: s.play_count, playTime: s.play_time ?? null, hits: s.total_hits ?? null, score: s.ranked_score ?? null }));
  return ranking.map((s, i) => ({ id: s.user.id, name: s.user.username, country, rank: i + 1, acc: +s.hit_accuracy.toFixed(2), plays: s.play_count, pp: Math.round(s.pp) }));
}

// The top 50 by ranked score, for the score leaderboard (API only)
async function scoreRanking(country) {
  const { ranking } = JSON.parse(await get(`https://osu.ppy.sh/api/v2/rankings/fruits/score?country=${country}`));
  return ranking.map((s, i) => {
    if (!extra.has(s.user.id)) extra.set(s.user.id, { pp: s.pp, globalRank: s.global_rank ?? null, countryRank: s.country_rank ?? null, acc: s.hit_accuracy,
      plays: s.play_count, playTime: s.play_time ?? null, hits: s.total_hits ?? null, score: s.ranked_score ?? null });
    return { id: s.user.id, name: s.user.username, country, rank: i + 1, score: s.ranked_score, pp: Math.round(s.pp), acc: +s.hit_accuracy.toFixed(2), plays: s.play_count };
  });
}

async function scores(id, type) {
  const base = token ? 'https://osu.ppy.sh/api/v2' : 'https://osu.ppy.sh';
  const text = await get(`${base}/users/${id}/scores/${type}?mode=fruits&limit=100`);
  return text ? JSON.parse(text) : null; // null: no such account
}

// Star ratings with mods, from osu!'s own calculator: { "5272217:DT": [5.17, 3.68] }. The second number is
// the map's rating without mods; when that changes (a star rating update), the rating is asked for again.
export async function modStars(best, maps, old, ask) {
  const out = {}, todo = [];
  for (const [, id, , , , , mods] of best) {
    const key = starKey(mods), k = `${id}:${key}`;
    if (!key || k in out || !maps[id]) continue;
    out[k] = old[k];
    if (old[k]?.[1] !== maps[id].sr) todo.push([k, id, key]);
  }
  let failed = 0;
  for (const [k, id, key] of todo) {
    if (failed >= 5) break; // osu! is having trouble; the next refresh picks up the rest
    const sr = await ask(id, key.match(/../g)).catch(e => { failed++; console.error('No star rating for', k, e.message); });
    if (sr) out[k] = [Math.round(sr * 100) / 100, maps[id].sr];
  }
  if (todo.length) console.log(todo.length, 'star ratings with mods looked up');
  return JSON.parse(JSON.stringify(out)); // drops the ones osu! didn't answer; the next refresh asks again
}
const askStars = async (id, mods) => JSON.parse(await get(`https://osu.ppy.sh/api/v2/beatmaps/${id}/attributes`, 2, { ruleset: 'fruits', mods })).attributes.star_rating;

// Mapsets ranked in the last 30 days with their osu!catch difficulties, newest first, for the feed
export function rankedSets(sets, now) {
  return sets.filter(s => new Date(s.ranked_date) > now - 30 * 864e5).map(s => {
    const diffs = s.beatmaps.filter(b => b.mode === 'fruits').sort((a, b) => a.difficulty_rating - b.difficulty_rating);
    return { set: s.id, title: s.title, artist: s.artist, mapper: s.creator, date: s.ranked_date, sr: diffs.map(b => Math.round(b.difficulty_rating * 100) / 100) };
  }).filter(s => s.sr.length);
}

export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const week = Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

// One map per level, the same for everyone, not repeated within the year. It's a draw that leans towards maps few
// play here: 3 tickets for a map in nobody's top plays, 2 for one or two players, 1 for the rest. played: map id -> players
export function pickWeekly(maps, week, used = [], played = {}) {
  const tickets = id => !played[id] ? 3 : played[id] <= 2 ? 2 : 1;
  const bands = [['easy', 3, 4.5], ['medium', 4.5, 6.2], ['hard', 6.2, 8]];
  let seed = [...week].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return bands.flatMap(([level, lo, hi]) => {
    const pool = Object.entries(maps).filter(([id, m]) => !m.convert && m.len <= 240 && m.sr >= lo && m.sr < hi && !used.includes(+id)).sort((a, b) => a[0] - b[0]);
    seed = Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0;
    let ticket = seed % pool.reduce((sum, [id]) => sum + tickets(id), 0);
    const won = pool.find(([id]) => (ticket -= tickets(id)) < 0);
    return won ? [{ level, map: +won[0] }] : [];
  });
}

// Players osu! no longer ranks, most likely because they went inactive. Someone who was simply
// passed and fell out of a full top 50 is not one of them.
export function goneQuiet(before, ranked, country) {
  const now = new Set(ranked.map(p => p.id)), last = ranked.length >= 50 ? ranked.at(-1).pp : 0;
  return before.filter(p => p.country === country && !now.has(p.id) && (ALWAYS.has(p.id) || p.pp > last));
}

// They keep their last pp, unless the account is gone or has moved to a country outside the Nordics.
export function keepPlayer(p, best) {
  if (!ALWAYS.has(p.id) && (!best || (best[0] && !COUNTRIES.includes(best[0].user?.country_code ?? p.country)))) return null;
  const { change, ...rest } = p;
  return { ...rest, inactive: true };
}

const row = s => [s.user_id, s.beatmap_id ?? s.beatmap.id, Math.round((s.pp ?? 0) * 10) / 10, Math.round(s.accuracy * 1e4) / 100, s.max_combo, s.statistics.miss ?? 0, s.mods.map(m => m.acronym).filter(m => m !== 'CL').join(''), s.ended_at.slice(0, 16), s.rank];
const mapOf = s => ({ set: s.beatmapset.id, title: s.beatmapset.title, artist: s.beatmapset.artist, diff: s.beatmap.version, mapper: s.beatmapset.creator, sr: Math.round(s.beatmap.difficulty_rating * 100) / 100, len: s.beatmap.total_length, bpm: Math.round(s.beatmap.bpm), convert: !!s.beatmap.convert });
// Every ranked osu!catch map, from the farm list (CyCeph/ctb-track)
async function rankedMaps() {
  const res = await fetch('https://track.cyceph.xyz/api/maps', { signal: AbortSignal.timeout(120e3) });
  if (!res.ok) throw new Error(`Farm list ${res.status}`);
  const all = (await res.json()).filter(m => m.mode === 'fruits' && !m.is_dmca);
  if (all.length < 1000) throw new Error('The farm list came back almost empty');
  return Object.fromEntries(all.map(m => [m.beatmap_id, { set: m.beatmapset_id, title: m.title, artist: m.artist, diff: m.difficulty_name, mapper: m.creator_name, sr: Math.round(m.difficulty_rating * 100) / 100, len: m.total_length, bpm: Math.round(m.bpm), convert: false }]));
}
const load = async (name, fallback) => { try { return JSON.parse(await readFile(new URL(name, DATA), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } };
const save = (name, data) => writeFile(new URL(name, DATA), JSON.stringify(data));

async function main() {
  if (cid && secret) {
    const res = await fetch('https://osu.ppy.sh/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: cid, client_secret: secret, grant_type: 'client_credentials', scope: 'public' }) });
    if (!res.ok) throw new Error(`osu! refused the API key (${res.status}). Check OSU_CLIENT_ID and OSU_CLIENT_SECRET.`);
    token = (await res.json()).access_token;
  }
  const now = new Date();
  const only = process.argv.slice(2), refresh = only.length ? COUNTRIES.filter(c => only.includes(c)) : COUNTRIES;
  const old = await load('nordic.json', { players: [], maps: {}, scores: [] });
  const byScore = (old.byScore ?? []).filter(p => !refresh.includes(p.country));
  const players = old.players.filter(p => !refresh.includes(p.country)), kept = new Set(players.map(p => p.id));
  const best = old.scores.filter(s => kept.has(s[0])), maps = {}, recent = [], quiet = [];
  for (const c of refresh) {
    const list = await ranking(c);
    if (!list.length) throw new Error(`No players found for ${c}; keeping the old data.`);
    players.push(...list);
    for (const p of list.slice(0, WITH_SCORES)) {
      p.tracked = true;
      for (const s of await scores(p.id, 'best') ?? []) { best.push(row(s)); maps[s.beatmap.id] = mapOf(s); }
      recent.push(...(await scores(p.id, 'recent') ?? []).filter(s => s.passed !== false));
    }
    if (token) byScore.push(...await scoreRanking(c));
    quiet.push(...goneQuiet(old.players, list, c));
    console.log(c, list.length, 'players');
  }
  for (const p of quiet) {
    if (players.some(x => x.id === p.id)) continue; // moved to another Nordic country
    const now = await scores(p.id, 'best'), stays = keepPlayer(p, now);
    if (!stays) { console.log('dropped', p.name); continue; }
    players.push(stays);
    if (now?.length) for (const s of now) { best.push(row(s)); maps[s.beatmap.id] = mapOf(s); }
    else best.push(...old.scores.filter(s => s[0] === p.id));
    console.log('kept', p.name);
  }
  for (const [, id] of best) maps[id] ??= old.maps[id];
  players.sort((a, b) => b.pp - a.pp);
  const seen = {};
  for (const p of players) p.rank = seen[p.country] = (seen[p.country] ?? 0) + 1;

  // pp change over the last week, once there is a week of history
  const history = await load('history.json', {});
  const today = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now - 7 * 864e5).toISOString().slice(0, 10);
  const then = history[Object.keys(history).filter(d => d <= weekAgo).sort().pop()];
  for (const p of players) if (then?.[p.id]) p.change = p.pp - then[p.id];
  history[today] = Object.fromEntries(players.map(p => [p.id, p.pp]));
  for (const d of Object.keys(history).sort().slice(0, -60)) delete history[d];

  // Weekly maps: keep this week's picks and collect passes of them
  const weekly = await load('weekly.json', { weeks: {} });
  const key = isoWeek(now);
  const used = Object.values(weekly.weeks).flatMap(w => [...w.picks.map(p => p.map), ...Object.keys(w.maps).map(Number)]);
  if (!weekly.weeks[key]) {
    const all = await rankedMaps().catch(e => { console.error('Picking from the top plays this week:', e.message); return maps; });
    const played = {};
    for (const [, id] of best) played[id] = (played[id] ?? 0) + 1;
    const picks = pickWeekly(all, key, used, played);
    weekly.weeks[key] = { picks, maps: Object.fromEntries(picks.map(p => [p.map, all[p.map]])), scores: [] };
  }
  const week = weekly.weeks[key];
  // Maps an admin swapped in on the website count too. The page itself shows them instead of the pick
  try { for (const x of Object.values((await (await fetch('https://ctbnordic.com/api/site', { signal: AbortSignal.timeout(10e3) })).json()).weeks?.[key] ?? {})) week.maps[x.map] = x.info; }
  catch (e) { console.error('No swapped weekly maps this time:', e.message); }
  for (const s of recent) {
    const id = s.beatmap_id ?? s.beatmap.id;
    if (!week.maps[id] || isoWeek(new Date(s.ended_at)) !== key || s.mods.some(m => m.acronym === 'NF')) continue;
    const r = row(s), i = week.scores.findIndex(o => o[0] === r[0] && o[1] === r[1]);
    if (i < 0) week.scores.push(r); else if (r[3] > week.scores[i][3]) week.scores[i] = r;
  }
  for (const k of Object.keys(weekly.weeks).sort().slice(0, -52)) delete weekly.weeks[k];

  byScore.sort((a, b) => b.score - a.score);
  let ranked = old.ranked ?? [], stars = old.stars ?? {};
  if (token) {
    stars = await modStars(best, maps, stars, askStars);
    try { ranked = rankedSets(JSON.parse(await get('https://osu.ppy.sh/api/v2/beatmapsets/search?m=2&s=ranked&sort=ranked_desc')).beatmapsets, now); } // 50 sets, over a month's worth
    catch (e) { console.error('No newly ranked maps this time:', e.message); }
  }
  await save('nordic.json', { updated: now.toISOString(), players, maps, scores: best, byScore, stars, ranked });
  await save('weekly.json', weekly);
  await save('history.json', history);
  console.log(players.length, 'players,', best.length, 'top plays,', Object.keys(maps).length, 'maps');

  // A full refresh through the API also records today's stats per player (for the year summary)
  if (!only.length && token) {
    try {
      if (await writeSnapshot(snapshotRows([...players, ...byScore.filter(s => !players.some(p => p.id === s.id))], extra, today))) console.log('saved stats for', today);
    } catch (e) {
      console.error('Could not save the daily stats:', e.message);
      process.exitCode = 1; // the data above is saved and committed anyway
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
