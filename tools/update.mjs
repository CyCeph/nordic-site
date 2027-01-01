// Refreshes site/data from osu!. Run: node tools/update.mjs
// With OSU_CLIENT_ID + OSU_CLIENT_SECRET set it uses the official API (do this for scheduled runs).
// Name countries to refresh only those: node tools/update.mjs FO GL
// Without keys it reads the same public pages a visitor sees, slowly; fine for trying things out.
import { createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { everyone, readGains, snapshotRows, writeSnapshot } from './snapshot.mjs';
import { byPp, countries, weekLevels } from '../site/events.js';
import { starKey } from '../site/mods.js';
import { traitScales } from '../site/traits.js';
import { updateYears } from './year.mjs';
import { savePlayed } from './played.mjs';
import { statsOf, totalsOf } from './stats.mjs';

const COUNTRIES = Object.keys(countries);
const DATA = new URL('../site/data/', import.meta.url);
// Per country. nordic.json is loaded on every visit, so it only holds the first of these. best.json has the second, and the rest is in players.json and plays.json
const CORE = 50; // players
const WITH_SCORES = 25; // of them with top plays
const LISTED = 1000; // players on the leaderboard
const WITH_PLAYS = 100; // of them with top plays. Nordic players who signed in on the site get theirs too, whatever their rank
const STARS_PER_RUN = +(process.env.STARS_PER_RUN ?? 400); // star ratings with mods to look up for plays.json; the rest waits for the next run
const SITE = 'https://ctbnordic.com';
const ALWAYS = new Set([7297777]); // stays on the leaderboard whatever osu! does with the account
const PAUSE = 1100; // ms between requests: osu! asks for 60 a minute at most
const { OSU_CLIENT_ID: cid, OSU_CLIENT_SECRET: secret } = process.env;
const extra = new Map(); // osu!'s full figures per player this run, for the daily snapshot
// countryRank: from the place in the list, when osu! doesn't say
const figures = (s, countryRank = null) => ({ pp: s.pp, globalRank: s.global_rank ?? null, countryRank: s.country_rank ?? countryRank, acc: s.hit_accuracy,
  plays: s.play_count, playTime: s.play_time ?? null, hits: s.total_hits ?? null, score: s.ranked_score ?? null });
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
  if (!token) return parseRankingPage(await get(`https://osu.ppy.sh/rankings/fruits/global/performance?country=${country}`) ?? '', country);
  const ranking = [];
  for (let page = 1, total = 1; ranking.length < Math.min(total, LISTED); page++) {
    const r = JSON.parse(await get(`https://osu.ppy.sh/api/v2/rankings/fruits/performance?country=${country}&page=${page}`)); // null: nobody there plays osu!catch
    if (!r?.ranking.length) break;
    ranking.push(...r.ranking); total = r.total;
  }
  ranking.forEach((s, i) => extra.set(s.user.id, figures(s, i + 1)));
  const seen = new Set(); // someone who climbs between two pages comes twice
  return ranking.filter(s => !seen.has(s.user.id) && seen.add(s.user.id)).map((s, i) => ({ id: s.user.id, name: s.user.username, country, rank: i + 1, acc: +s.hit_accuracy.toFixed(2), plays: s.play_count, pp: Math.round(s.pp) }));
}

// The top 50 by ranked score, for the score leaderboard (API only)
async function scoreRanking(country) {
  const { ranking } = JSON.parse(await get(`https://osu.ppy.sh/api/v2/rankings/fruits/score?country=${country}`));
  return ranking.map((s, i) => {
    if (!extra.has(s.user.id)) extra.set(s.user.id, figures(s));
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
export async function modStars(best, maps, old, ask, limit = Infinity) {
  const out = {}, todo = [];
  for (const [, id, , , , , mods] of best) {
    const key = starKey(mods), k = `${id}:${key}`;
    if (!key || k in out || !maps[id]) continue;
    out[k] = old[k];
    if (old[k]?.[1] !== maps[id].sr) todo.push([k, id, key]);
  }
  if (todo.length > limit) { console.log(todo.length - limit, 'star ratings with mods wait for the next run'); todo.length = limit; }
  let failed = 0;
  for (const [k, id, key] of todo) {
    if (failed >= 5) break; // osu! is having trouble; the next refresh picks up the rest
    const sr = await ask(id, key.match(/../g)).catch(e => { failed++; console.error('No star rating for', k, e.message); });
    if (sr) out[k] = [Math.round(sr * 100) / 100, maps[id].sr];
  }
  if (todo.length) console.log(todo.length, 'star ratings with mods looked up');
  return JSON.parse(JSON.stringify(out)); // drops the ones osu! didn't answer; the next refresh asks again
}
export const askStars = async (id, mods) => JSON.parse(await get(`https://osu.ppy.sh/api/v2/beatmaps/${id}/attributes`, 2, { ruleset: 'fruits', mods })).attributes.star_rating;

// The pp of a perfect play without mods: osu!'s own formula for osu!catch (CatchPerformanceCalculator), or null when a number is missing.
// Checked on 25 December 2026 against 200 such plays: never more than 0.05 pp off. If osu! reworks pp, this has to follow
export function perfectPp({ difficulty_rating: sr, max_combo: combo, ar }) {
  if (!(sr >= 0 && combo > 0 && ar >= 0)) return null;
  const long = 0.95 + 0.3 * Math.min(1, combo / 2500) + (combo > 2500 ? Math.log10(combo / 2500) * 0.475 : 0);
  const speed = 1 + 0.1 * Math.max(0, ar - 9) + 0.1 * Math.max(0, ar - 10) + 0.025 * Math.max(0, 8 - ar);
  return (5 * Math.max(1, sr / 0.0049) - 4) ** 2 / 1e5 * long * speed;
}

// Mapsets ranked in the last 30 days with their osu!catch difficulties, newest first, for the feed
export function rankedSets(sets, now) {
  return sets.filter(s => new Date(s.ranked_date) > now - 30 * 864e5).map(s => {
    const rate = b => Math.round(b.difficulty_rating * 100) / 100, diffs = s.beatmaps.filter(b => b.mode === 'fruits').sort((a, b) => a.difficulty_rating - b.difficulty_rating);
    return { set: s.id, title: s.title, artist: s.artist, mapper: s.creator, date: s.ranked_date, sr: diffs.map(rate),
      maps: diffs.map(b => { const pp = perfectPp(b); return [b.id, b.version, rate(b), pp && Math.round(pp)]; }) }; // [id, name, stars, pp for a perfect play]
  }).filter(s => s.sr.length);
}

// swaps: as in /api/site. A week remembers which maps are swapped in, for the page of the year when the site doesn’t answer
export function useSwaps(weeks, swaps) {
  for (const [k, w] of Object.entries(weeks)) {
    delete w.swaps;
    for (const [level, x] of Object.entries(swaps[k] ?? {})) { w.maps[x.map] = x.info; (w.swaps ??= {})[level] = x.map; }
  }
}

// Puts passes of the weekly maps in the week they were set, the one with the most pp per player and map. Late on a Sunday
// that is the week before the refresh's own, so every week we have can still get them.
export function addPasses(weeks, recent) {
  for (const s of recent) {
    const week = weeks[isoWeek(new Date(s.ended_at))], id = s.beatmap_id ?? s.beatmap.id;
    if (!week?.maps[id] || s.mods.some(m => m.acronym === 'NF')) continue;
    const r = row(s), i = week.scores.findIndex(o => o[0] === r[0] && o[1] === r[1]);
    if (i < 0) week.scores.push(r); else if (byPp(r, week.scores[i]) < 0) week.scores[i] = r;
  }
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
  let seed = [...week].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return Object.entries(weekLevels(week)).flatMap(([level, [lo, hi]]) => {
    const pool = Object.entries(maps).filter(([id, m]) => !m.convert && m.len <= 240 && m.sr >= lo && m.sr < Math.min(hi, 8) && !used.includes(+id)).sort((a, b) => a[0] - b[0]);
    seed = Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0;
    let ticket = seed % pool.reduce((sum, [id]) => sum + tickets(id), 0);
    const won = pool.find(([id]) => (ticket -= tickets(id)) < 0);
    return won ? [{ level, map: +won[0] }] : [];
  });
}

// Players osu! no longer ranks, most likely because they went inactive. Someone who was simply
// passed and fell out of a full list is not one of them.
export function goneQuiet(before, ranked, country, full = LISTED) {
  // a full list can come a few short: someone who climbs between two pages comes twice, and counts once
  const now = new Set(ranked.map(p => p.id)), last = ranked.length >= full * .98 ? ranked.at(-1).pp : 0;
  return before.filter(p => p.country === country && !now.has(p.id) && (ALWAYS.has(p.id) || p.pp > last));
}

// They keep their last pp, unless the account is gone or has moved to a country outside the Nordics.
export function keepPlayer(p, best) {
  if (!ALWAYS.has(p.id) && (!best || (best[0] && !COUNTRIES.includes(best[0].user?.country_code ?? p.country)))) return null;
  const { change, ...rest } = p;
  return { ...rest, inactive: true };
}

// The same for the players in players.json, from osu!'s answer about 50 at a time. It says who is still ranked: someone
// the ranking pages only missed this time stays as they are. null: the account is gone or moved out of the Nordics.
export function keepLower(p, user) {
  if (!user || !COUNTRIES.includes(user.country_code)) return null;
  const { inactive, ...rest } = p, s = user.statistics_rulesets?.fruits, now = { ...rest, name: user.username, country: user.country_code };
  return s?.is_ranked ? { ...now, pp: Math.round(s.pp), acc: +s.hit_accuracy.toFixed(2), plays: s.play_count } : s?.is_ranked === false ? { ...now, inactive: true } : p; // no figures: leave it for the next run
}
// osu! takes inactive players off its ranked score list. Those who were on ours stay with their last figures,
// as long as that score is enough for a full list
export function keepScores(now, before, people, full = 50) {
  const have = new Set(now.map(p => p.id)), quiet = new Set(people.filter(p => p.inactive).map(p => p.id));
  const floor = c => { const list = now.filter(p => p.country === c); return list.length >= full ? Math.min(...list.map(p => p.score)) : 0; };
  return [...now, ...before.filter(p => !have.has(p.id) && (ALWAYS.has(p.id) || quiet.has(p.id) && p.score > floor(p.country)))];
}
async function usersById(ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += 50) for (const u of JSON.parse(await get(`https://osu.ppy.sh/api/v2/users?${ids.slice(i, i + 50).map(id => `ids[]=${id}`).join('&')}`)).users) found.set(u.id, u);
  for (const [id, u] of found) if (u.statistics_rulesets?.fruits?.is_ranked) extra.set(id, figures(u.statistics_rulesets.fruits));
  return found;
}

// Who last took the highest pp on a map from another Nordic player, newest first: [...score, who had it before]
export function nordicFirsts(scores, limit = 1500) {
  const out = [];
  for (const list of Map.groupBy(scores, s => s[1]).values()) {
    if (list.length < 2) continue;
    const best = list.reduce((a, s) => s[2] > a[2] || s[2] === a[2] && s[7] < a[7] ? s : a);
    const before = list.filter(s => s[7] < best[7] && s[0] !== best[0]);
    if (before.length) out.push([...best, before.reduce((a, s) => s[2] > a[2] ? s : a)[0]]);
  }
  return out.sort((a, b) => b[7] < a[7] ? -1 : 1).slice(0, limit);
}
// Global first places from osu!, up to the 100 newest per player. count: all of them, also the ones past those 100
export async function globalFirsts(id) {
  const list = await scores(id, 'firsts') ?? [];
  const count = list.length < 100 ? list.length : JSON.parse(await get(`https://osu.ppy.sh/api/v2/users/${id}/fruits?key=id`))?.scores_first_count ?? list.length;
  return { count, rows: list.map(row), maps: Object.fromEntries(list.map(s => [s.beatmap.id, mapOf(s)])) };
}

const row = s => [s.user_id, s.beatmap_id ?? s.beatmap.id, Math.round((s.pp ?? 0) * 10) / 10, Math.round(s.accuracy * 1e4) / 100, s.max_combo, s.statistics.miss ?? 0, s.mods.map(m => m.acronym).filter(m => m !== 'CL').join(''), s.ended_at.slice(0, 16), s.rank];
const mapOf = s => ({ set: s.beatmapset.id, title: s.beatmapset.title, artist: s.beatmapset.artist, diff: s.beatmap.version, mapper: s.beatmapset.creator, sr: Math.round(s.beatmap.difficulty_rating * 100) / 100, len: s.beatmap.total_length, bpm: Math.round(s.beatmap.bpm), ar: s.beatmap.ar, convert: !!s.beatmap.convert });
// Every ranked osu!catch map, from the farm list (CyCeph/ctb-track)
async function rankedMaps() {
  const res = await fetch('https://track.cyceph.xyz/api/maps', { signal: AbortSignal.timeout(120e3) });
  if (!res.ok) throw new Error(`Farm list ${res.status}`);
  const all = (await res.json()).filter(m => m.mode === 'fruits' && !m.is_dmca);
  if (all.length < 1000) throw new Error('The farm list came back almost empty');
  return Object.fromEntries(all.map(m => [m.beatmap_id, { set: m.beatmapset_id, title: m.title, artist: m.artist, diff: m.difficulty_name, mapper: m.creator_name, sr: Math.round(m.difficulty_rating * 100) / 100, len: m.total_length, bpm: Math.round(m.bpm), convert: false }]));
}
// osu! ids of Nordic players who signed in and want their top plays here (api/members.js). Signed with the osu! secret both sides have
export const membersKey = key => createHmac('sha256', key).update('nordic members').digest('base64url');
async function members() {
  const res = await fetch(`${SITE}/api/members`, { headers: { Authorization: `Bearer ${membersKey(secret)}` }, signal: AbortSignal.timeout(10e3) });
  if (!res.ok) throw new Error(`${SITE}/api/members ${res.status}`);
  return res.json(); // members, and off: who asked us to leave their plays out
}
// A member osu! ranks below our list, or doesn't rank at the moment
async function lookUp(id) {
  const u = JSON.parse(await get(`https://osu.ppy.sh/api/v2/users/${id}/fruits?key=id`)), s = u?.statistics;
  if (!u || !COUNTRIES.includes(u.country_code) || !s?.pp) return null;
  if (s.is_ranked) extra.set(u.id, figures(s));
  return { id: u.id, name: u.username, country: u.country_code, rank: s.country_rank ?? null, acc: +s.hit_accuracy.toFixed(2), plays: s.play_count, pp: Math.round(s.pp), below: true };
}
// players.json holds rows to stay small
const pack = p => [p.id, p.name, p.country, p.rank, p.nordic ?? null, p.pp, p.acc, p.plays, p.more ? 1 : 0, p.firsts ?? 0, ...p.inactive ? [1] : []];
const unpack = ([id, name, country, rank, nordic, pp, acc, plays, , , inactive]) => ({ id, name, country, rank, nordic, pp, acc, plays, below: nordic === null, ...inactive && { inactive: true } });
const load = async (name, fallback) => { try { return JSON.parse(await readFile(new URL(name, DATA), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } };
const save = (name, data) => writeFile(new URL(name, DATA), JSON.stringify(data));

// What the home page shows of the top plays, so it doesn't need best.json: the last 7 days, as [player, map, pp, date, title]
export const lastWeek = (best, maps, now) => { const since = new Date(now - 7 * 864e5).toISOString(); return best.filter(s => s[7] >= since.slice(0, 16)).map(([uid, map, pp, , , , , date]) => [uid, map, pp, date, maps[map].title]); };
// The ids of the maps in best.json, so a link knows whether a map has a page here. Each is saved as the step up from the one before, a third of the size
export const mapSteps = maps => Object.keys(maps).map((id, i, all) => id - (all[i - 1] ?? 0)); // number keys come in order

export async function signIn() {
  const res = await fetch('https://osu.ppy.sh/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: cid, client_secret: secret, grant_type: 'client_credentials', scope: 'public' }) });
  if (!res.ok) throw new Error(`osu! refused the API key (${res.status}). Check OSU_CLIENT_ID and OSU_CLIENT_SECRET.`);
  token = (await res.json()).access_token;
}

// Small places like Svalbard can really have nobody; a bigger one coming back empty means osu! has a problem
export const looksBroken = (list, had) => !list.length && had > 10;

// Everyone's play count when a year began: { 2027: { osu! id: plays } }, from the last update before New Year. The two latest years are kept.
export function yearStarts(starts, before, updated, now) {
  const year = now.getUTCFullYear();
  if (starts[year] || !(new Date(updated).getUTCFullYear() < year)) return starts;
  return Object.fromEntries([...Object.entries(starts), [year, Object.fromEntries(before.map(p => [p.id, p.plays]))]].sort((a, b) => a[0] - b[0]).slice(-2));
}
// Who hasn't played osu!catch at all in a year, for the yearly vote (api/ballot.js): { 2027: [osu! ids] }. A year that is over ends where the next one began.
export const idleIn = (starts, people) => Object.fromEntries(Object.entries(starts).map(([year, from]) => {
  const end = starts[+year + 1];
  return [year, people.filter(p => from[p.id] !== undefined && (end?.[p.id] ?? p.plays) <= from[p.id]).map(p => p.id)];
}));

async function main() {
  if (cid && secret) await signIn();
  const now = new Date();
  const only = process.argv.slice(2), refresh = only.length ? COUNTRIES.filter(c => only.includes(c)) : COUNTRIES;
  const old = await load('nordic.json', { players: [] }), oldBest = await load('best.json', { scores: [], maps: {}, stars: {} });
  const oldList = await load('players.json', { players: [] }), oldPlays = await load('plays.json', { scores: [], maps: {}, stars: {} }), oldFirsts = await load('firsts.json', { global: [], maps: {}, stars: {}, counts: {} });
  const rest = oldList.players.map(unpack).filter(p => !refresh.includes(p.country)), toFetch = [];
  let byScore = (old.byScore ?? []).filter(p => !refresh.includes(p.country));
  const players = old.players.filter(p => !refresh.includes(p.country)), kept = new Set(players.map(p => p.id));
  const best = oldBest.scores.filter(s => kept.has(s[0])), maps = {}, recent = [], quiet = [], quietLower = [], lower = oldList.players.map(unpack).filter(p => !p.below);
  // osu! failing on one player keeps the top plays we had for them. Failing on more than three means osu! is down: stop, and keep all the old data
  const failed = new Set();
  const missed = (p, e) => { if (failed.add(p.id).size > 3) throw e; console.error('Keeping the old plays of', p.name, e.message); };
  for (const c of refresh) {
    const list = await ranking(c);
    if (looksBroken(list, [...old.players, ...lower].filter(p => p.country === c).length)) throw new Error(`No players found for ${c}; keeping the old data.`);
    players.push(...list.slice(0, CORE)); rest.push(...list.slice(CORE));
    toFetch.push(...list.slice(WITH_SCORES, WITH_PLAYS));
    for (const p of list.slice(0, WITH_SCORES)) {
      p.tracked = true;
      try { for (const s of await scores(p.id, 'best') ?? []) { best.push(row(s)); maps[s.beatmap.id] = mapOf(s); } }
      catch (e) { missed(p, e); best.push(...[...oldBest.scores, ...oldPlays.scores].filter(s => s[0] === p.id)); }
      try { recent.push(...(await scores(p.id, 'recent') ?? []).filter(s => s.passed !== false)); }
      catch (e) { missed(p, e); } // the next refresh gets these plays
    }
    if (token && list.length) byScore.push(...await scoreRanking(c));
    quiet.push(...goneQuiet(old.players, list, c, token ? LISTED : CORE));
    if (token) quietLower.push(...goneQuiet(lower, list, c));
    console.log(c, list.length, 'players');
  }
  for (const p of quiet) {
    if ([...players, ...rest].some(x => x.id === p.id)) continue; // moved to another Nordic country
    const now = await scores(p.id, 'best').catch(e => { missed(p, e); return []; }), stays = keepPlayer(p, now);
    if (!stays) { console.log('dropped', p.name); continue; }
    players.push(stays);
    if (now?.length) for (const s of now) { best.push(row(s)); maps[s.beatmap.id] = mapOf(s); }
    else best.push(...oldBest.scores.filter(s => s[0] === p.id));
    console.log('kept', p.name);
  }
  const lost = quietLower.filter(p => ![...players, ...rest].some(x => x.id === p.id));
  let users = null;
  try { users = await usersById(lost.map(p => p.id)); }
  catch (e) { console.error('Keeping the players who left the rankings as they were:', e.message); }
  const stay = lost.map(p => users ? keepLower(p, users.get(p.id)) : p).filter(Boolean);
  rest.push(...stay);
  if (lost.length) console.log('left the rankings:', lost.length, 'lower players,', stay.length, 'kept,', stay.filter(p => p.inactive).length, 'inactive');
  for (const [, id] of best) maps[id] ??= oldBest.maps[id] ?? oldPlays.maps[id];

  // plays.json: the top plays that aren't in best.json. One player failing keeps what we had for them
  const have = new Set(best.map(s => s[0])), before = Map.groupBy(oldPlays.scores, s => s[0]), more = new Map(), moreMaps = {};
  let joined = [], off = null; // off: null when we couldn't ask
  const belowOf = id => oldList.players.map(unpack).find(p => p.below && p.id === id);
  if (token) {
    try { ({ members: joined, off = null } = await members()); }
    catch (e) { console.error('No sign-ins this time, keeping what we had:', e.message); for (const [id, list] of before) more.set(id, list); rest.push(...oldList.players.map(unpack).filter(p => p.below && refresh.includes(p.country) && ![...players, ...rest].some(x => x.id === p.id))); }
    for (const id of joined) {
      if (have.has(id) || toFetch.some(p => p.id === id)) continue;
      const p = [...players, ...rest].find(p => p.id === id) ?? await lookUp(id).catch(() => belowOf(id));
      if (!p || !refresh.includes(p.country)) continue;
      if (p.below && !rest.includes(p)) rest.push(p);
      toFetch.push(p);
    }
  }
  for (const [id, list] of before) if ([...players, ...rest].some(p => p.id === id && !refresh.includes(p.country))) more.set(id, list);
  for (const p of stay) if (before.has(p.id)) more.set(p.id, before.get(p.id)); // no new plays to ask for
  for (const p of toFetch) {
    if (have.has(p.id)) continue;
    try {
      const list = await scores(p.id, 'best') ?? [];
      more.set(p.id, list.map(row));
      for (const s of list) moreMaps[s.beatmap.id] = mapOf(s);
      if (joined.includes(p.id)) recent.push(...(await scores(p.id, 'recent') ?? []).filter(s => s.passed !== false)); // so their weekly passes and what they played count
    } catch (e) { console.error('Keeping the old plays of', p.name, e.message); if (before.has(p.id)) more.set(p.id, before.get(p.id)); }
  }
  const moreBest = [...more].filter(([id]) => !have.has(id)).flatMap(([, list]) => list).sort((a, b) => b[2] - a[2]);
  for (const [, id] of moreBest) moreMaps[id] ??= oldPlays.maps[id] ?? oldBest.maps[id];
  const withMore = new Set(moreBest.map(s => s[0]));

  // firsts.json: global first places of everyone we have top plays of, and who took a map's Nordic #1 from whom
  const firsts = [], firstMaps = {}, counts = {};
  if (token) for (const id of new Set([...best, ...moreBest].map(s => s[0]))) {
    const p = [...players, ...rest].find(p => p.id === id);
    if (ALWAYS.has(id) && oldFirsts.counts?.[id]) { // these stay as they were on 23 December 2026, also when someone beats one later
      firsts.push(...oldFirsts.global.filter(s => s[0] === id)); counts[id] = oldFirsts.counts[id];
      continue;
    }
    if (!p || p.inactive) continue;
    try {
      if (!refresh.includes(p.country)) throw new Error('not refreshed this time');
      const f = await globalFirsts(id);
      firsts.push(...f.rows); Object.assign(firstMaps, f.maps); if (f.count) counts[id] = f.count;
    } catch (e) { console.error('Keeping the old #1s of', p.name, e.message); firsts.push(...oldFirsts.global.filter(s => s[0] === id)); if (oldFirsts.counts[id]) counts[id] = oldFirsts.counts[id]; }
  }
  firsts.sort((a, b) => b[7] < a[7] ? -1 : 1);
  const nordic = nordicFirsts([...best, ...moreBest]);
  for (const [, id] of [...firsts, ...nordic]) firstMaps[id] ??= moreMaps[id] ?? maps[id] ?? oldFirsts.maps[id];
  for (const p of [...players, ...rest]) if (counts[p.id]) p.firsts = counts[p.id]; else delete p.firsts;

  players.sort((a, b) => b.pp - a.pp);
  const seen = {}, listed = [...players, ...rest.filter(p => !p.below)].sort((a, b) => b.pp - a.pp);
  listed.forEach((p, i) => { p.nordic = i + 1; p.rank = seen[p.country] = (seen[p.country] ?? 0) + 1; });
  for (const p of [...players, ...rest]) if (withMore.has(p.id)) p.more = true; else delete p.more;
  for (const p of players) if (have.has(p.id)) p.tracked = best.filter(s => s[0] === p.id).length; else delete p.tracked; // how many top plays they have in best.json
  rest.sort((a, b) => b.pp - a.pp);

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
    for (const [, id] of [...best, ...moreBest]) played[id] = (played[id] ?? 0) + 1;
    const picks = pickWeekly(all, key, used, played);
    weekly.weeks[key] = { picks, maps: Object.fromEntries(picks.map(p => [p.map, all[p.map]])), scores: [] };
  }
  // Maps an admin swapped in on the website count too. The page itself shows them instead of the pick
  try {
    const swaps = (await (await fetch('https://ctbnordic.com/api/site', { signal: AbortSignal.timeout(10e3) })).json()).weeks;
    if (!swaps) throw new Error('the settings didn’t answer');
    useSwaps(weekly.weeks, swaps);
  }
  catch (e) { console.error('No swapped weekly maps this time:', e.message); }
  addPasses(weekly.weeks, recent);
  for (const k of Object.keys(weekly.weeks).sort().slice(0, -54)) delete weekly.weeks[k]; // every week with a day in this year, for its page

  byScore = keepScores(byScore, old.byScore ?? [], [...players, ...rest]).sort((a, b) => b.score - a.score);
  let ranked = old.ranked ?? [], stars = oldBest.stars, moreStars = oldPlays.stars, firstStars = oldFirsts.stars;
  if (token) {
    stars = await modStars(best, maps, stars, askStars);
    moreStars = await modStars(moreBest, { ...moreMaps, ...maps }, { ...moreStars, ...stars }, askStars, STARS_PER_RUN);
    firstStars = await modStars([...firsts, ...nordic], firstMaps, { ...firstStars, ...moreStars, ...stars }, askStars, STARS_PER_RUN);
    try { ranked = rankedSets(JSON.parse(await get('https://osu.ppy.sh/api/v2/beatmapsets/search?m=2&s=ranked&sort=ranked_desc')).beatmapsets, now); } // 50 sets, over a month's worth
    catch (e) { console.error('No newly ranked maps this time:', e.message); }
  }
  const allMaps = { ...moreMaps, ...maps }, allStars = { ...moreStars, ...stars };
  const traits = traitScales([...Map.groupBy([...best, ...moreBest], s => s[0]).values()].map(list => list.map(([, id, , , , miss, mods]) => ({ mods, miss, len: allMaps[id].len, sr: allStars[`${id}:${starKey(mods)}`]?.[0] ?? allMaps[id].sr }))));
  // A full refresh through the API also records today's stats of everyone on the leaderboard (for the year summary), and from those who gained
  // most pp lately. The gains only list the top 50s by pp and score: nordic.json is loaded on every visit
  let gains = old.gains;
  const top = new Set([...players, ...byScore].map(p => p.id));
  if (!only.length && token) {
    try {
      if (await writeSnapshot(snapshotRows(everyone(players, byScore, rest), extra, today))) { gains = (await readGains(today)).filter(g => top.has(g[0])); console.log('saved stats for', today); }
    } catch (e) {
      console.error('Could not save the daily stats and pp gains:', e.message);
      process.exitCode = 1; // the data below is saved and committed anyway, with the pp gains we had
    }
  }

  // What people played, for a look back at the year. The site doesn't need it, so a failure only leaves a warning: the next refresh sees most of the same plays
  if (token && off) { // not without knowing who wants to be left out
    try { const n = await savePlayed(recent, off); if (n !== null) console.log('saw', n, 'recent plays'); }
    catch (e) { console.log('::warning::Could not save what people played:', e.message); }
  }

  // The numbers of the year (/year/2027)
  if (!only.length && token) {
    const plays = [...best, ...moreBest], withPlays = new Set(plays.map(s => s[0]));
    try { await updateYears(now, { people: everyone(players, byScore, rest), plays, maps: allMaps, global: firsts, weeks: weekly.weeks, checked: new Set([...players.filter(p => p.tracked).map(p => p.id), ...joined]), off: (off ?? []).filter(id => !withPlays.has(id)) }); }
    catch (e) { console.error('Could not work out the year:', e.message); process.exitCode = 1; } // its page keeps the numbers it had
  }

  // The Stats page. Its totals need everyone's figures, so they stay as they were when only some countries are refreshed or the database doesn't answer
  let { totals } = await load('stats.json', {});
  if (!only.length && token) {
    try { totals = await totalsOf(listed, extra); }
    catch (e) { console.log('::warning::Keeping the old totals on the Stats page:', e.message); }
  }
  try { await save('stats.json', statsOf({ scores: [...best, ...moreBest], maps: allMaps, people: [...players, ...rest], totals })); }
  catch (e) { console.error('Could not work out the stats:', e.message); process.exitCode = 1; } // the page keeps the numbers it had

  await save('nordic.json', { updated: now.toISOString(), listed: listed.length, counts: { ...seen }, traits, players, gains, byScore, ranked, recent: lastWeek(best, maps, now), known: mapSteps(maps) });
  await save('best.json', { scores: best, maps, stars });
  await save('players.json', { players: rest.map(pack) });
  await save('plays.json', { scores: moreBest, maps: Object.fromEntries(Object.entries(moreMaps).filter(([id]) => !maps[id])), stars: Object.fromEntries(Object.entries(moreStars).filter(([k]) => !stars[k])) });
  await save('firsts.json', { global: firsts, nordic, counts, maps: Object.fromEntries(Object.entries(firstMaps).filter(([id]) => !maps[id])), stars: Object.fromEntries(Object.entries(firstStars).filter(([k]) => !stars[k])) });
  await save('weekly.json', weekly);
  await save('history.json', history);
  const starts = yearStarts(await load('year-starts.json', {}), [...old.players, ...oldList.players.map(unpack)], old.updated, now);
  await save('year-starts.json', starts);
  await save('idle.json', idleIn(starts, [...players, ...rest]));
  console.log(players.length, 'players,', best.length, 'top plays,', Object.keys(maps).length, 'maps, and', rest.length, 'more players with', moreBest.length, 'top plays');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
