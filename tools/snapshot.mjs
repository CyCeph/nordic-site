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

export async function writeSnapshot(rows, { TURSO_URL, TURSO_WRITE_TOKEN } = process.env) {
  if (!TURSO_URL || !TURSO_WRITE_TOKEN) return false;
  const url = TURSO_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '');
  for (let i = 0; i < rows.length; i += BATCH) {
    const requests = rows.slice(i, i + BATCH).map(r => ({ type: 'execute', stmt: { sql: SQL, args: r.map(arg) } }));
    const res = await fetch(`${url}/v2/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TURSO_WRITE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [...requests, { type: 'close' }] }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Turso ${res.status}`);
    const bad = (await res.json()).results.find(x => x.type !== 'ok');
    if (bad) throw new Error(bad.error?.message ?? 'Turso error');
  }
  return true;
}
