// Song suggestions and votes for the next speedmapping round (site/events.js, tables in db/events.sql).
// GET gives the list; POST changes it: { do: 'suggest', artist, title, url }, { do: 'vote', song, on }, { do: 'remove', song }
// EVENTS_URL=libsql://nordic-events-....turso.io   EVENTS_TOKEN=... (may write, only to that database)
import { cookie, json, open, ready } from './_session.js';
import { admins, next, past } from '../site/events.js';

const NORDIC = ['NO', 'SE', 'FI', 'DK', 'IS', 'FO', 'GL', 'AX'];
const LISTEN = ['youtube.com', 'youtu.be', 'soundcloud.com', 'spotify.com', 'bandcamp.com', 'osu.ppy.sh', 'nicovideo.jp'];
const mappers = new Set(past.flatMap(r => r.maps.map(m => m[1])));
const joins = s => NORDIC.includes(s.country) || mappers.has(s.id) || admins.includes(s.id);

async function query(statements) {
  const r = await fetch(`${process.env.EVENTS_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '')}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.EVENTS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [...statements.map(([sql, ...args]) => ({ type: 'execute', stmt: { sql, args: args.map(a => typeof a === 'number' ? { type: 'integer', value: String(a) } : { type: 'text', value: a }) } })), { type: 'close' }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Turso ${r.status}`);
  return (await r.json()).results.slice(0, statements.length).map(x => {
    if (x.type !== 'ok') throw new Error(x.error?.message ?? 'Turso error');
    const { cols, rows } = x.response.result;
    return rows.map(row => Object.fromEntries(row.map((v, i) => [cols[i].name, v.type === 'integer' ? Number(v.value) : v.value])));
  });
}

const list = me => ['SELECT s.id, s.user_id, s.username, s.artist, s.title, s.url, count(v.user_id) AS votes, coalesce(max(v.user_id = ?), 0) AS voted FROM songs s LEFT JOIN votes v ON v.song_id = s.id WHERE s.round = ? GROUP BY s.id ORDER BY votes DESC, s.id', me, next.round];

const text = v => typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim() : '';
function link(v) { // '' = none, null = not one we accept
  if (!text(v)) return '';
  try {
    const u = new URL(text(v)), host = u.hostname;
    return u.protocol === 'https:' && !u.username && u.href.length <= 300 && LISTEN.some(h => host === h || host.endsWith('.' + h)) ? u.href : null;
  } catch { return null; }
}

async function body(req) {
  let raw = '';
  if (req.body !== undefined) raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body); // Vercel has read it already
  else for await (const c of req) { raw += c; if (raw.length > 4000) return null; }
  try { const b = JSON.parse(raw); return b && typeof b === 'object' ? b : null; } catch { return null; }
}

// The statements for one change, or the reason it can't be done: [status, text]
function change(b, me) {
  const song = Number.isSafeInteger(b.song) ? b.song : 0, now = new Date().toISOString();
  if (b.do === 'suggest') {
    const artist = text(b.artist), title = text(b.title), url = link(b.url);
    if (!artist || !title) return [400, 'Fill in both artist and title.'];
    if (artist.length > 100 || title.length > 100) return [400, 'Keep artist and title under 100 characters each.'];
    if (url === null) return [400, 'Use an https link from YouTube, SoundCloud, Spotify, Bandcamp, Niconico or osu!.'];
    return { sql: [
      ['INSERT OR IGNORE INTO songs (round, user_id, username, artist, title, url, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)', next.round, me.id, me.name, artist, title, url, now],
      ['INSERT OR IGNORE INTO votes (song_id, user_id, voted_at) SELECT id, user_id, added_at FROM songs WHERE round = ? AND user_id = ? AND added_at = ?', next.round, me.id, now], // your own song starts with your vote
    ] };
  }
  if (b.do === 'vote') return { sql: [b.on
    ? ['INSERT OR IGNORE INTO votes (song_id, user_id, voted_at) SELECT id, ?, ? FROM songs WHERE id = ? AND round = ?', me.id, now, song, next.round]
    : ['DELETE FROM votes WHERE user_id = ? AND song_id = (SELECT id FROM songs WHERE id = ? AND round = ?)', me.id, song, next.round]] };
  if (b.do === 'remove') {
    const mine = 'id = ? AND round = ? AND (user_id = ? OR ? = 1)', args = [song, next.round, me.id, admins.includes(me.id) ? 1 : 0];
    return { sql: [[`DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE ${mine})`, ...args], [`DELETE FROM songs WHERE ${mine}`, ...args]] };
  }
  return [400, 'Unknown action'];
}

export default async function handler(req, res) {
  if (!ready() || !process.env.EVENTS_URL || !process.env.EVENTS_TOKEN) return json(res, 200, { ready: false });
  const me = open(cookie(req, 'session'));
  let sql = [];
  if (req.method === 'POST') {
    // Asking for JSON also means another site's form can't vote for you
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return json(res, 415, { error: 'Send JSON' });
    if (!me) return json(res, 401, { error: 'Sign in with osu! first.' });
    if (!joins(me)) return json(res, 403, { error: 'Voting is for Nordic players and people who have mapped in an earlier round.' });
    if (!next.voting) return json(res, 409, { error: 'Voting is closed.' });
    const b = await body(req);
    if (!b) return json(res, 400, { error: 'Send JSON' });
    const c = change(b, me);
    if (Array.isArray(c)) return json(res, c[0], { error: c[1] });
    sql = c.sql;
  } else if (req.method !== 'GET') return json(res, 405, { error: 'Use GET or POST' });
  try {
    const songs = (await query([...sql, list(me?.id ?? 0)])).at(-1);
    json(res, 200, { ready: true, joins: !!me && joins(me), admin: !!me && admins.includes(me.id), songs });
  } catch (e) {
    console.error(e);
    json(res, 502, { ready: true, error: 'The vote list didn’t answer. Try again in a minute.' });
  }
}
