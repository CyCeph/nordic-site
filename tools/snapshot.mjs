// One row per player per day in the Turso table daily_stats (db/schema.sql), so the year can be
// summed up later: pp gained, rank climbed, plays and hours played between two dates.
// Needs TURSO_URL and TURSO_WRITE_TOKEN (a write token, never the website's read-only one).

const BATCH = 100; // statements per request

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

async function turso(stmts, { TURSO_URL, TURSO_WRITE_TOKEN }) {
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
  for (let i = 0; i < rows.length; i += BATCH) await turso(rows.slice(i, i + BATCH).map(r => ({ sql: SQL, args: r.map(arg) })), env);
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
