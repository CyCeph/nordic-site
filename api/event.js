// The speedmapping round: who takes part, song suggestions, votes, and finishing it (site/events.js, tables in db/events.sql).
// Only people who joined the round can suggest and vote; organizers add songs freely, others who joined suggest one each.
// Nordic players and earlier mappers join by themselves; anyone else asks, and an organizer or moderator lets them in for that round.
// GET gives the list; POST changes it: { do: 'join', on } (join or ask, and leave or stop asking), { do: 'suggest', artist, title, url }, { do: 'vote', song, on }, { do: 'remove', song },
// for moderators and organizers { do: 'let', user, on } (let someone in or back, or say no and take them off the list), and for organizers, with the round they were looking at:
//   { do: 'round', round, date, signups, suggestions, voting, song, file }, { do: 'look', round, set: 'link' } (what osu! has, and our guess at who mapped what),
//   { do: 'finish', round, set: 'link', mappers: { difficulty id: osu! id } }, { do: 'reopen', round } (takes back the last finish)
// GET also carries the tournaments coming up, which admins set on the Admin page (api/admin.js).
import { askOsu, cookie, json, open } from './_session.js';
import { NORDIC, body, manages, on, query, roleOf, text } from './_events.js';
import { next, past } from '../site/events.js';

const LISTEN = ['youtube.com', 'youtu.be', 'soundcloud.com', 'spotify.com', 'bandcamp.com', 'osu.ppy.sh', 'nicovideo.jp'];
const runs = s => manages(s.role) || s.role === 'organizer';
const removes = s => runs(s) || s.role === 'moderator';

// Which round is on, and the ones finished on the website. An empty value is a finish that was taken back.
const kept = ["SELECT key, value FROM settings WHERE value != '' AND (key LIKE 'round:%' OR key LIKE 'finished:%')"];
function read(rows) {
  const at = Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.value)]));
  const all = Object.keys(at).filter(k => k.startsWith('finished:')).map(k => at[k]).sort((a, b) => b.round - a.round);
  const round = Math.max(next.round, ...all.map(r => r.round + 1)), finished = all.filter(r => !past.some(p => p.round === r.round));
  const mappers = new Map([...past, ...finished].reverse().flatMap(r => r.maps.map(m => [m[1], m[2]]))); // osu! id -> newest name
  return { round, finished, mappers, extra: at[`round:${round}`], reopen: finished[0]?.round === round - 1 && round > next.round ? round - 1 : null };
}
const joins = (s, at) => NORDIC.includes(s.country) || at.mappers.has(s.id) || removes(s);
const keep = (key, value, me, now) => ['INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at', key, value, me.id, now];

// Votes are anonymous on the site: send only the counts and your own votes, never who voted.
const forget = (id, round) => ['DELETE FROM votes WHERE user_id = ? AND song_id IN (SELECT id FROM songs WHERE round = ?)', id, round];
const list = (me, round) => [`SELECT s.id, s.user_id, s.username, s.artist, s.title, s.url, s.by_admin, count(v.user_id) AS votes, coalesce(max(v.user_id = ?), 0) AS voted
  FROM songs s LEFT JOIN votes v ON v.song_id = s.id WHERE s.round = ? GROUP BY s.id ORDER BY votes DESC, s.id`, me, round];
// removed: 0 = taking part, 1 = taken off or not let in, 2 = asking to join
const people = round => ['SELECT user_id AS id, username AS name, removed FROM participants WHERE round = ? ORDER BY joined_at, user_id', round];

// Until 3 days after the first day, as cupStatus in site/events.js
const coming = ["SELECT name, url, date, note FROM tournaments WHERE date > date('now', '-3 days') ORDER BY date, id"];
const saved = round => ['SELECT starts_at, signups, voting, song FROM rounds WHERE round = ?', round];
function current([r], { round, extra }) {
  const start = round === next.round ? next : { date: null, signups: false, suggestions: false, voting: false, song: null };
  const now = r ? { date: r.starts_at || null, signups: !!r.signups, voting: !!r.voting, song: r.song || null } : { date: start.date, signups: start.signups, voting: start.voting, song: start.song };
  // a round saved before suggestions had their own switch took them while voting was open
  return { ...now, suggestions: !now.song && (extra?.suggestions ?? (r ? now.voting : start.suggestions)), file: extra?.file || null };
}

function link(v, max = 300, hosts = LISTEN) { // '' = none, null = not one we accept
  if (!text(v)) return '';
  try {
    const u = new URL(text(v)), host = u.hostname;
    return u.protocol === 'https:' && !u.username && u.href.length <= max && (!hosts || hosts.some(h => host === h || host.endsWith('.' + h))) ? u.href : null;
  } catch { return null; }
}

// The set as osu! has it, with who we think mapped each difficulty (0 = no idea), or the reason we can't use it: [status, text]
async function look(v, at, all) {
  const id = text(v).match(/^https:\/\/osu\.ppy\.sh\/(?:beatmapsets|s)\/(\d+)/)?.[1];
  if (!id) return [400, 'Paste the link to the set, like https://osu.ppy.sh/beatmapsets/…'];
  const before = [...at.finished, ...past].find(r => r.set === +id);
  if (before) return [409, `That set is round ${before.round} already.`];
  let s;
  try { s = await askOsu(`beatmapsets/${id}`); } catch (e) { console.error(e); return [502, 'osu! didn’t answer. Try again in a minute.']; }
  if (!s) return [404, 'osu! doesn’t have that set.'];
  const maps = s.beatmaps.filter(m => m.mode === 'fruits' && !m.convert).sort((a, b) => a.difficulty_rating - b.difficulty_rating);
  if (!maps.length) return [400, 'That set has no osu!catch difficulties.'];
  // Everyone who could have mapped one: people taking part, the mappers osu! names, and earlier mappers
  const here = all.filter(p => !p.removed).map(p => [p.id, p.name]); // first in the list, and with the name they joined under
  const names = new Map([...here, ...at.mappers, ...maps.flatMap(m => (m.owners ?? []).map(o => [o.id, o.username])), ...here]);
  if (!names.has(s.user_id)) names.set(s.user_id, s.creator);
  // “Leinou's …” is whoever used that name in an earlier round, or is called that today
  const called = diff => diff.match(/^(.+?)['’]s /)?.[1].toLowerCase(), known = new Map();
  for (const r of [...past, ...at.finished]) for (const [, uid, , diff] of r.maps) if (called(diff)) known.set(called(diff), uid);
  for (const [uid, name] of names) known.set(name.toLowerCase(), uid);
  // Often one person uploads everything and osu! then names them for every difficulty, so that says nothing
  const owner = m => m.owners?.[0]?.id ?? m.user_id, credited = maps.some(m => owner(m) !== s.user_id);
  return { set: s.id, artist: s.artist, title: s.title, submitted: s.submitted_date, names,
    maps: maps.map(m => ({ id: m.id, diff: m.version, sr: Math.round(m.difficulty_rating * 100) / 100, mapper: credited ? owner(m) : known.get(called(m.version)) ?? 0 })) };
}

// The statements for one change, or the reason it can't be done: [status, text]
async function change(b, me, at) {
  const { round } = at, song = Number.isSafeInteger(b.song) ? b.song : 0, now = new Date().toISOString(), admin = runs(me);
  if (b.do === 'join') return { sql: [b.on
    ? ['INSERT INTO participants (round, user_id, username, joined_at, removed) VALUES (?, ?, ?, ?, ?) ON CONFLICT (round, user_id) DO UPDATE SET removed = excluded.removed WHERE participants.removed = 2', round, me.id, me.name, now, joins(me, at) ? 0 : 2]
    : ['DELETE FROM participants WHERE round = ? AND user_id = ? AND removed != 1', round, me.id], forget(me.id, round)] };
  if (b.do === 'let') {
    if (!removes(me)) return [403, 'Only organizers and moderators can change who takes part.'];
    const user = Number.isSafeInteger(b.user) ? b.user : 0;
    return { sql: [['UPDATE participants SET removed = ? WHERE round = ? AND user_id = ?', b.on ? 0 : 1, round, user], ...b.on ? [] : [forget(user, round)]] };
  }
  if (b.do === 'suggest') {
    const artist = text(b.artist), title = text(b.title), url = link(b.url);
    if (!artist || !title) return [400, 'Fill in both artist and title.'];
    if (artist.length > 100 || title.length > 100) return [400, 'Keep artist and title under 100 characters each.'];
    if (url === null) return [400, 'Use an https link from YouTube, SoundCloud, Spotify, Bandcamp, Niconico or osu!.'];
    return { sql: [
      ['INSERT OR IGNORE INTO songs (round, user_id, username, artist, title, url, added_at, by_admin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', round, me.id, me.name, artist, title, url, now, admin ? 1 : 0],
    ] };
  }
  if (b.do === 'vote') return { sql: [b.on
    ? ['INSERT OR IGNORE INTO votes (song_id, user_id) SELECT id, ? FROM songs WHERE id = ? AND round = ?', me.id, song, round]
    : ['DELETE FROM votes WHERE user_id = ? AND song_id = (SELECT id FROM songs WHERE id = ? AND round = ?)', me.id, song, round]] };
  if (b.do === 'remove') {
    const mine = 'id = ? AND round = ? AND (user_id = ? OR ? = 1)', args = [song, round, me.id, removes(me) ? 1 : 0];
    return { sql: [[`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE ${mine})`, ...args], [`DELETE FROM songs WHERE ${mine}`, ...args]] };
  }
  if (!['round', 'look', 'finish', 'reopen'].includes(b.do)) return [400, 'Unknown action'];
  if (!admin) return [403, 'Only admins and organizers can change the round.'];
  if (b.round !== round) return [409, 'The round has changed since you opened this page. Reload it and try again.']; // so an old tab can't finish or change the next one
  if (b.do === 'round') {
    const winner = text(b.song), date = b.date, file = link(b.file, 500, null);
    if ([b.signups, b.suggestions, b.voting].some(x => typeof x !== 'boolean') || typeof date !== 'string') return [400, 'Something is missing. Reload the page and try again.'];
    if (date && (!/^20\d\d-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString() !== date)) return [400, 'That date doesn’t work.'];
    if (winner.length > 200) return [400, 'Keep the song under 200 characters.'];
    if (file === null) return [400, 'Use a link to the starter file that starts with https://'];
    return { sql: [['INSERT INTO rounds (round, starts_at, signups, voting, song, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (round) DO UPDATE SET starts_at = excluded.starts_at, signups = excluded.signups, voting = excluded.voting, song = excluded.song, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
      round, date, b.signups ? 1 : 0, b.voting && !winner ? 1 : 0, winner, me.id, now], // picking the winner ends the vote
      keep(`round:${round}`, JSON.stringify({ suggestions: b.suggestions && !winner, file }), me, now)] };
  }
  if (b.do === 'reopen') return at.reopen ? { sql: [keep(`finished:${at.reopen}`, '', me, now)], moves: true } : [409, 'There’s no round to reopen.'];
  const [[row], all] = await query([saved(round), people(round)]), found = await look(b.set, at, all);
  if (Array.isArray(found)) return found;
  const { names, submitted, ...set } = found;
  if (b.do === 'look') return { sql: [], found: { ...set, names: [...names].map(([id, name]) => ({ id, name })) } };
  const by = m => { const id = Object.hasOwn(b.mappers ?? {}, m.id) ? b.mappers[m.id] : 0; return names.has(id) ? id : 0; };
  if (set.maps.some(m => !by(m))) return [400, 'Pick who mapped each difficulty.'];
  return { moves: true, sql: [keep(`finished:${round}`, JSON.stringify({ round, date: (row?.starts_at || submitted).slice(0, 10), artist: set.artist, title: set.title, set: set.set, maps: set.maps.map(m => [m.id, by(m), names.get(by(m)), m.diff, m.sr]) }), me, now)] };
}

export default async function handler(req, res) {
  if (!on()) return json(res, 200, { ready: false });
  const me = open(cookie(req, 'session'));
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Use GET or POST' });
  let b, sql = [], found;
  try {
    let [at, role] = await Promise.all([query([kept]).then(([rows]) => read(rows)), me && roleOf(me.id)]);
    if (me) me.role = role;
    if (req.method === 'POST') {
      b = await body(req, res);
      if (!b) return;
      if (!me) return json(res, 401, { error: 'Sign in with osu! first.' });
      const c = await change(b, me, at);
      if (Array.isArray(c)) return json(res, c[0], { error: c[1] });
      ({ sql, found } = c);
      const suggests = b.do === 'suggest' && !runs(me), drops = b.do === 'remove' && !removes(me);
      if (b.do === 'join' && b.on || b.do === 'vote' || suggests || drops) {
        const [round, all] = await query([saved(at.round), people(at.round)]), now = current(round, at);
        if (b.do === 'join' && !now.signups) return json(res, 409, { error: 'Sign-ups aren’t open.' });
        if (b.do === 'vote' && !now.voting) return json(res, 409, { error: 'Voting is closed.' });
        if (suggests && !now.suggestions) return json(res, 409, { error: 'Song suggestions are closed.' });
        if (drops && !now.suggestions && !now.voting) return json(res, 409, { error: 'The song list is closed.' });
        if ((suggests || b.do === 'vote' && b.on) && !all.some(p => p.id === me.id && !p.removed)) return json(res, 403, { error: 'Join the round first.' });
      }
      if (c.moves) { at = read((await query([...sql, kept])).at(-1)); sql = []; } // on to the next round, or back to the last one
    }
    const [rows, round, all, songs, tournaments] = (await query([...sql, kept, saved(at.round), people(at.round), list(me?.id ?? 0, at.round), coming])).slice(-5);
    at = { ...read(rows), round: at.round };
    const admin = !!me && runs(me), mine = all.find(p => p.id === me?.id), now = current(round, at);
    const planned = Object.values(now).some(Boolean) || all.some(p => !p.removed); // until then only organizers see the songs saved for it
    json(res, 200, { ready: true, round: at.round, joins: !!me && joins(me, at), removes: !!me && removes(me), admin, taking: mine?.removed === 0, off: mine?.removed === 1, asking: mine?.removed === 2, now, people: all.filter(p => me && removes(me) || !p.removed), songs: planned || admin ? songs : [], tournaments,
      finished: at.finished, ...admin && { reopen: at.reopen }, ...found && { found } });
  } catch (e) {
    console.error(e);
    json(res, 502, { ready: true, error: 'The vote list didn’t answer. Try again in a minute.' });
  }
}
