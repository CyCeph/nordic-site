// Live top plays and milestones that CatchLog (the Discord bot) writes to the Turso database
// "nordic-catch" (schema: db/schema.sql). Read-only token, kept on the host, never in the page.
// TURSO_URL=libsql://nordic-catch-....turso.io   TURSO_READ_TOKEN=...
import passed from './_passed.js';

const DAYS = 30;

const send = (res, status, data, cache) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': cache });
  res.end(JSON.stringify(data));
};

// Turso's HTTP API, so no client library is needed
async function query(statements) {
  const url = process.env.TURSO_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '');
  const r = await fetch(`${url}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.TURSO_READ_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [...statements.map(sql => ({ type: 'execute', stmt: { sql } })), { type: 'close' }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Turso ${r.status}`);
  return (await r.json()).results.slice(0, statements.length).map(x => {
    if (x.type !== 'ok') throw new Error(x.error?.message ?? 'Turso error');
    const { cols, rows } = x.response.result;
    return rows.map(row => Object.fromEntries(row.map((v, i) => [cols[i].name, v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value])));
  });
}

export default async function handler(req, res) {
  if (new URL(req.url, 'http://x').searchParams.has('user')) return passed(req, res);
  if (!process.env.TURSO_URL || !process.env.TURSO_READ_TOKEN) return send(res, 200, { ready: false }, 'no-store');
  const since = new Date(Date.now() - DAYS * 864e5).toISOString();
  try {
    const [plays, milestones, gains] = await query([
      `SELECT score_id, user_id, username, country, beatmap_id, beatmapset_id, artist, title, version, stars, mods, pp, accuracy, max_combo, misses, grade, position, set_at
         FROM top_plays WHERE set_at >= '${since}' ORDER BY set_at DESC LIMIT 1000`,
      `SELECT user_id, username, country, kind, value, reached_at FROM milestones WHERE reached_at >= '${since}' ORDER BY reached_at DESC LIMIT 200`,
      // pp gained since the player's last saved day at least 30 days back, or since their first one
      `SELECT now.user_id, now.username, now.country, now.pp - old.pp AS pp, old.day AS since
         FROM daily_stats now JOIN daily_stats old ON old.user_id = now.user_id
          AND old.day = coalesce((SELECT max(day) FROM daily_stats WHERE user_id = now.user_id AND day <= date('now', '-${DAYS} day')),
                             (SELECT min(day) FROM daily_stats WHERE user_id = now.user_id))
        WHERE now.day = (SELECT max(day) FROM daily_stats) AND now.pp - old.pp >= 0.5 ORDER BY pp DESC`,
    ]);
    send(res, 200, { ready: true, plays, milestones, gains }, 'public, max-age=30, s-maxage=30');
  } catch (e) {
    console.error(e);
    send(res, 502, { ready: true, error: 'The live feed didn’t answer' }, 'no-store');
  }
}
