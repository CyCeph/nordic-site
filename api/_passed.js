// GET /api/live?user=123&sets=1,2,3: which osu!catch maps in those mapsets a player has passed, so Maps to try can leave them out.
// The site itself only has everyone's top 100. osu! takes 50 mapsets at a time.
// Served by api/live.js: Vercel's free plan takes 12 functions, and that's how many there are.
import { createHmac } from 'node:crypto';
import { askOsu, json } from './_session.js';
import { on, query } from './_events.js';

// osu! wants 60 requests a minute at most, and signing in and the votes ask with the same key. So there's a limit in 10 minutes: per visitor,
// and for everyone together, so many visitors don't help. A visitor is kept as a code made from their address, never the address itself.
export const LIMIT = 100, LIMIT_ALL = 500, SPAN = 600;
export async function allowed(req) {
  if (!on()) return true; // no database here, like on a computer
  const now = Math.floor(Date.now() / 1000), who = createHmac('sha256', process.env.SESSION_SECRET).update(`lookup ${req.headers['x-real-ip'] ?? req.socket.remoteAddress}`).digest('base64url').slice(0, 22);
  const count = 'ON CONFLICT (who) DO UPDATE SET n = n + 1 RETURNING n';
  try {
    const [, , [mine], [all]] = await query([
      ['CREATE TABLE IF NOT EXISTS lookups (who TEXT PRIMARY KEY, since INTEGER NOT NULL, n INTEGER NOT NULL)'], // so there is nothing to set up by hand
      ['DELETE FROM lookups WHERE since <= ?', now - SPAN],
      [`INSERT INTO lookups (who, since, n) VALUES (?, ?, 1) ${count}`, who, now],
      [`INSERT INTO lookups (who, since, n) SELECT 'all', ?, 1 WHERE (SELECT n FROM lookups WHERE who = ?) <= ? ${count}`, now, who, LIMIT], // what one visitor asks past their limit doesn't use up everyone else's
    ]);
    return mine.n <= LIMIT && all?.n <= LIMIT_ALL;
  } catch (e) { console.error('Lookups are not counted:', e.message); return true; }
}

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, user = q.get('user') ?? '', sets = (q.get('sets') ?? '').split(',');
  if (![user, ...sets].every(x => /^[1-9]\d{0,9}$/.test(x)) || sets.length > 50) return json(res, 400, { error: 'Ask about one player and 1 to 50 mapsets' });
  if (!await allowed(req)) return json(res, 429, { error: 'That’s a lot of questions. Try again in a few minutes.' });
  try {
    const found = await askOsu(`users/${user}/beatmaps-passed?ruleset_id=2&no_diff_reduction=0&${sets.map(s => `beatmapset_ids[]=${s}`).join('&')}`); // EZ, HT and NF passes count too
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=3600' });
    res.end(JSON.stringify({ passed: (found?.beatmaps_passed ?? []).map(b => b.id) }));
  } catch (e) {
    console.error(e);
    json(res, 502, { error: 'osu! didn’t answer' });
  }
}
