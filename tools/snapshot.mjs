// One row per player per day in the Turso table daily_stats (db/schema.sql), so the year can be
// summed up later: pp gained, rank climbed, plays and hours played between two dates.
// Needs TURSO_URL and TURSO_WRITE_TOKEN (a write token, never the website's read-only one).

const BATCH = 100; // statements per request

// Everyone in the lists once, the first list they are in counts
export const everyone = (...lists) => [...new Map(lists.flat().reverse().map(p => [p.id, p])).values()].reverse();

// players: the site's list; extra: osu!'s own figures by player id, from the rankings API
export function snapshotRows(players, extra, day) {
  return players.map(p => {
    const x = extra.get(p.id);
    return [day, p.id, p.name, p.country, x?.pp ?? p.pp, x?.globalRank ?? null, x?.countryRank ?? null, x?.acc ?? p.acc ?? null,
      x?.plays ?? p.plays ?? null, x?.playTime ?? null, x?.hits ?? null, x?.score ?? null, x ? 0 : 1];
  });
}

const SQL = `INSERT OR REPLACE INTO daily_stats (day, user_id, username, country, pp, global_rank, country_rank, accuracy,
  play_count, play_time, total_hits, ranked_score, inactive) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const arg = v => v === null ? { type: 'null' }
  : typeof v === 'number' ? (Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v })
  : { type: 'text', value: String(v) };

export async function turso(stmts, { TURSO_URL, TURSO_WRITE_TOKEN }) {
  const res = await fetch(`${TURSO_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '')}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TURSO_WRITE_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [...stmts.map(stmt => ({ type: 'execute', stmt })), { type: 'close' }] }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Turso ${res.status}`);
  const { results } = await res.json(), bad = results.find(x => x.type !== 'ok');
  if (bad) throw new Error(bad.error?.message ?? 'Turso error');
  return results;
}

export async function writeSnapshot(rows, env = process.env) {
  if (!env.TURSO_URL || !env.TURSO_WRITE_TOKEN) return false;
  for (let i = 0; i < rows.length; i += BATCH) {
    const stmts = rows.slice(i, i + BATCH).map(r => ({ sql: SQL, args: r.map(arg) }));
    await turso(stmts, env).catch(() => turso(stmts, env)); // one more try: saving a row twice changes nothing
  }
  return true;
}

// Who gained pp, most first, as [id, name, country, pp, since]: since their last saved day at least 30 days before `day`, or since their first one
const GAINS = `SELECT now.user_id, now.username, now.country, round(now.pp - old.pp, 2) AS pp, old.day
  FROM daily_stats now JOIN daily_stats old ON old.user_id = now.user_id
   AND old.day = coalesce((SELECT max(day) FROM daily_stats WHERE user_id = now.user_id AND day <= date(?, '-30 day')),
                      (SELECT min(day) FROM daily_stats WHERE user_id = now.user_id))
 WHERE now.day = ? AND now.pp - old.pp >= 0.5 ORDER BY pp DESC`;
export const readGains = async (day, env = process.env) => (await turso([{ sql: GAINS, args: [arg(day), arg(day)] }], env))[0].response.result.rows
  .map(row => row.map(v => v.type === 'text' ? v.value : Number(v.value)));

// What everyone did in a year, by osu! id: from their last saved day before it to their last one in it. Someone who came on the list later, or was off it
// at New Year, counts from their first day that year (since). A day we couldn't look up their hours and rank is no good start, so one just before it goes first. Their last day can be up to a week before the year's last saved one: a save that stopped halfway leaves
// some without a row that day. null without Turso settings.
// Every lookup goes through an index: a year has over a million rows, and Turso counts each one read
const YEAR = `WITH last AS (SELECT user_id, max(day) AS day FROM daily_stats
   WHERE day BETWEEN max(?, (SELECT date(max(day), '-7 day') FROM daily_stats WHERE day <= ?)) AND ? GROUP BY +user_id)
 SELECT now.user_id, now.day, old.day AS since, now.pp - old.pp AS pp, old.global_rank AS was, now.global_rank AS rank, now.play_count - old.play_count AS plays,
  now.play_time - coalesce(old.play_time, CASE WHEN now.play_time IS NOT NULL THEN (SELECT play_time FROM daily_stats WHERE user_id = now.user_id AND day > old.day AND play_time IS NOT NULL ORDER BY day LIMIT 1) END) AS seconds
  FROM last JOIN daily_stats now ON now.user_id = last.user_id AND now.day = last.day JOIN daily_stats old ON old.user_id = now.user_id
   AND old.day = coalesce((SELECT max(day) FROM daily_stats WHERE user_id = now.user_id AND day < ? AND day >= date(?, '-14 day') AND play_time IS NOT NULL),
                      (SELECT max(day) FROM daily_stats WHERE user_id = now.user_id AND day < ? AND day >= date(?, '-14 day')),
                      (SELECT min(day) FROM daily_stats WHERE user_id = now.user_id AND day >= ?))`;
export async function readYear(year, env = process.env) {
  if (!env.TURSO_URL || !env.TURSO_WRITE_TOKEN) return null;
  const from = `${year}-01-01`, to = `${year}-12-31`, [r] = await turso([{ sql: YEAR, args: [from, to, to, from, from, from, from, from].map(arg) }], env);
  return new Map(r.response.result.rows.map(row => row.map(v => v.type === 'null' ? null : v.type === 'text' ? v.value : Number(v.value)))
    .map(([id, day, since, pp, was, rank, plays, seconds]) => [id, { day, since: since > from ? since : null, pp, was, rank, plays, seconds }]));
}
