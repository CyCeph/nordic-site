// Song suggestions and votes for the next speedmapping round (site/events.js, tables in db/events.sql).
// Only people who joined the round can vote; admins add songs freely, others who joined suggest one each.
// GET gives the list; POST changes it: { do: 'join', on }, { do: 'suggest', artist, title, url }, { do: 'vote', song, on }, { do: 'remove', song },
// for organizers { do: 'round', date, signups, voting, song }, and for moderators too { do: 'let', user, on } (take someone off the list, or let them back)
// GET also carries the tournaments coming up, which admins set on the Admin page (api/admin.js).
import { cookie, json, open } from './_session.js';
import { body, manages, on, query, roleOf, text } from './_events.js';
import { next, past } from '../site/events.js';

const NORDIC = ['NO', 'SE', 'FI', 'DK', 'IS', 'FO', 'GL', 'AX'];
const LISTEN = ['youtube.com', 'youtu.be', 'soundcloud.com', 'spotify.com', 'bandcamp.com', 'osu.ppy.sh', 'nicovideo.jp'];
const mappers = new Set(past.flatMap(r => r.maps.map(m => m[1])));
const runs = s => manages(s.role) || s.role === 'organizer';
const removes = s => runs(s) || s.role === 'moderator';
const joins = s => NORDIC.includes(s.country) || mappers.has(s.id) || removes(s);

// Votes are anonymous on the site: send only the counts and your own votes, never who voted.
const forget = id => ['DELETE FROM votes WHERE user_id = ? AND song_id IN (SELECT id FROM songs WHERE round = ?)', id, next.round];
const list = me => [`SELECT s.id, s.user_id, s.username, s.artist, s.title, s.url, s.by_admin, count(v.user_id) AS votes, coalesce(max(v.user_id = ?), 0) AS voted
  FROM songs s LEFT JOIN votes v ON v.song_id = s.id WHERE s.round = ? GROUP BY s.id ORDER BY votes DESC, s.id`, me, next.round];
const people = ['SELECT user_id AS id, username AS name, removed FROM participants WHERE round = ? ORDER BY joined_at, user_id', next.round];

const coming = ["SELECT name, url, date, note FROM tournaments WHERE date >= date('now') ORDER BY date, id"];
const saved = ['SELECT starts_at, signups, voting, song FROM rounds WHERE round = ?', next.round];
const current = ([r]) => r ? { date: r.starts_at || null, signups: !!r.signups, voting: !!r.voting, song: r.song || null } : { date: next.date, signups: next.signups, voting: next.voting, song: next.song };

function link(v) { // '' = none, null = not one we accept
  if (!text(v)) return '';
  try {
    const u = new URL(text(v)), host = u.hostname;
    return u.protocol === 'https:' && !u.username && u.href.length <= 300 && LISTEN.some(h => host === h || host.endsWith('.' + h)) ? u.href : null;
  } catch { return null; }
}

// The statements for one change, or the reason it can't be done: [status, text]
function change(b, me) {
  const song = Number.isSafeInteger(b.song) ? b.song : 0, now = new Date().toISOString(), admin = runs(me);
  if (b.do === 'join') return { sql: [b.on
    ? ['INSERT OR IGNORE INTO participants (round, user_id, username, joined_at) VALUES (?, ?, ?, ?)', next.round, me.id, me.name, now]
    : ['DELETE FROM participants WHERE round = ? AND user_id = ? AND removed = 0', next.round, me.id], forget(me.id)] };
  if (b.do === 'let') {
    if (!removes(me)) return [403, 'Only organizers and moderators can change who takes part.'];
    const user = Number.isSafeInteger(b.user) ? b.user : 0;
    return { sql: [['UPDATE participants SET removed = ? WHERE round = ? AND user_id = ?', b.on ? 0 : 1, next.round, user], ...b.on ? [] : [forget(user)]] };
  }
  if (b.do === 'suggest') {
    const artist = text(b.artist), title = text(b.title), url = link(b.url);
    if (!artist || !title) return [400, 'Fill in both artist and title.'];
    if (artist.length > 100 || title.length > 100) return [400, 'Keep artist and title under 100 characters each.'];
    if (url === null) return [400, 'Use an https link from YouTube, SoundCloud, Spotify, Bandcamp, Niconico or osu!.'];
    return { sql: [
      ['INSERT OR IGNORE INTO songs (round, user_id, username, artist, title, url, added_at, by_admin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', next.round, me.id, me.name, artist, title, url, now, admin ? 1 : 0],
    ] };
  }
  if (b.do === 'vote') return { sql: [b.on
    ? ['INSERT OR IGNORE INTO votes (song_id, user_id) SELECT id, ? FROM songs WHERE id = ? AND round = ?', me.id, song, next.round]
    : ['DELETE FROM votes WHERE user_id = ? AND song_id = (SELECT id FROM songs WHERE id = ? AND round = ?)', me.id, song, next.round]] };
  if (b.do === 'round') {
    if (!admin) return [403, 'Only admins can change the round.'];
    const winner = text(b.song), date = b.date;
    if (typeof b.signups !== 'boolean' || typeof b.voting !== 'boolean' || typeof date !== 'string') return [400, 'Something is missing. Reload the page and try again.'];
    if (date && (!/^20\d\d-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString() !== date)) return [400, 'That date doesn’t work.'];
    if (winner.length > 200) return [400, 'Keep the song under 200 characters.'];
    return { sql: [['INSERT INTO rounds (round, starts_at, signups, voting, song, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (round) DO UPDATE SET starts_at = excluded.starts_at, signups = excluded.signups, voting = excluded.voting, song = excluded.song, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
      next.round, date, b.signups ? 1 : 0, b.voting && !winner ? 1 : 0, winner, me.id, now]] }; // picking the winner ends the vote
  }
  if (b.do === 'remove') {
    const mine = 'id = ? AND round = ? AND (user_id = ? OR ? = 1)', args = [song, next.round, me.id, removes(me) ? 1 : 0];
    return { sql: [[`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE ${mine})`, ...args], [`DELETE FROM songs WHERE ${mine}`, ...args]] };
  }
  return [400, 'Unknown action'];
}

export default async function handler(req, res) {
  if (!on()) return json(res, 200, { ready: false });
  const me = open(cookie(req, 'session'));
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Use GET or POST' });
  let b, sql = [], needsOpen = false, needsPlace = false;
  try {
    if (me) me.role = await roleOf(me.id);
    if (req.method === 'POST') {
      b = await body(req, res);
      if (!b) return;
      if (!me) return json(res, 401, { error: 'Sign in with osu! first.' });
      if (!joins(me)) return json(res, 403, { error: 'The event is for Nordic players and people who have mapped in an earlier round.' });
      const c = change(b, me);
      if (Array.isArray(c)) return json(res, c[0], { error: c[1] });
      sql = c.sql;
      needsPlace = b.do === 'vote' && !!b.on || b.do === 'suggest' && !runs(me);
      needsOpen = needsPlace || b.do === 'vote' || b.do === 'remove' && !removes(me);
    }
    if (b?.do === 'join' && b.on && !current((await query([saved]))[0]).signups) return json(res, 409, { error: 'Sign-ups aren’t open.' });
    if (needsOpen) {
      const [round, all] = await query([saved, people]);
      if (!current(round).voting) return json(res, 409, { error: 'Voting is closed.' });
      if (needsPlace && !all.some(p => p.id === me.id && !p.removed)) return json(res, 403, { error: 'Join the round first.' });
    }
    const [round, all, songs, tournaments] = (await query([...sql, saved, people, list(me?.id ?? 0), coming])).slice(-4);
    const admin = !!me && runs(me), mine = all.find(p => p.id === me?.id);
    json(res, 200, { ready: true, joins: !!me && joins(me), removes: !!me && removes(me), admin, taking: !!mine && !mine.removed, off: !!mine?.removed, now: current(round), people: all.filter(p => me && removes(me) || !p.removed), songs, tournaments });
  } catch (e) {
    console.error(e);
    json(res, 502, { ready: true, error: 'The vote list didn’t answer. Try again in a minute.' });
  }
}
