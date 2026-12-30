import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { everyone, readGains, snapshotRows, writeSnapshot } from '../tools/snapshot.mjs';
import { turso } from './turso.mjs';

const players = [
  { id: 1, name: 'Active', country: 'NO', pp: 9000, acc: 99.1, plays: 50 },
  { id: 2, name: 'Quiet', country: 'SE', pp: 4000, acc: 98, plays: 10, inactive: true },
];
const extra = new Map([[1, { pp: 9000.4, globalRank: 12, countryRank: 1, acc: 99.12, plays: 51, playTime: 3600, hits: 1e6, score: 5e9 }]]);

test('rows use osu! figures, and mark players off the ranking as inactive', () => {
  const [a, q] = snapshotRows(players, extra, '2027-01-01');
  assert.deepEqual(a, ['2027-01-01', 1, 'Active', 'NO', 9000.4, 12, 1, 99.12, 51, 3600, 1e6, 5e9, 0]);
  assert.deepEqual(q, ['2027-01-01', 2, 'Quiet', 'SE', 4000, null, null, 98, 10, null, null, null, 1]);
});

test('everyone on the leaderboard gets one row, also below the top 50', () => {
  const [a, b, low] = [{ id: 1, name: 'pp list' }, { id: 2, name: 'score list' }, { id: 3, name: 'below the top 50' }];
  assert.deepEqual(everyone([a], [{ id: 1, name: 'again' }, b], [{ id: 2, name: 'again' }, low]), [a, b, low]);
});

test('does nothing without Turso settings', async () => {
  assert.equal(await writeSnapshot([['x']], {}), false);
});

test('writes in batches with the write token, typed values, and fails loudly', async () => {
  const got = [];
  let fail = false;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c).on('end', () => {
      got.push({ auth: req.headers.authorization, body: JSON.parse(body) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const n = JSON.parse(body).requests.length;
      res.end(JSON.stringify({ results: Array.from({ length: n }, () => fail ? { type: 'error', error: { message: 'no such table' } } : { type: 'ok' }) }));
    });
  });
  await new Promise(r => server.listen(0, r));
  const env = { TURSO_URL: `http://localhost:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  try {
    const rows = Array.from({ length: 150 }, (_, i) => snapshotRows([{ ...players[0], id: i }], new Map(), '2027-01-01')[0]);
    assert.equal(await writeSnapshot(rows, env), true);
    assert.equal(got.length, 2);
    assert.equal(got[0].auth, 'Bearer w');
    assert.equal(got[0].body.requests.length, 101); // 100 inserts + close
    const args = got[0].body.requests[0].stmt.args;
    assert.match(got[0].body.requests[0].stmt.sql, /^INSERT OR REPLACE INTO daily_stats/);
    assert.deepEqual(args.slice(0, 5), [{ type: 'text', value: '2027-01-01' }, { type: 'integer', value: '0' }, { type: 'text', value: 'Active' }, { type: 'text', value: 'NO' }, { type: 'integer', value: '9000' }]);
    assert.deepEqual(args[5], { type: 'null' });
    fail = true;
    await assert.rejects(writeSnapshot(rows.slice(0, 1), env), /no such table/);
  } finally { server.close(); }
});

test('pp gains: from 30 days back, or else the first saved day, most first', async () => {
  const server = turso('schema.sql');
  await new Promise(r => server.listen(0, r));
  const env = { TURSO_URL: `http://localhost:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  const save = (day, ...list) => writeSnapshot(list.map(([id, pp]) => snapshotRows([{ id, name: `p${id}`, country: 'NO', pp }], new Map(), day)[0]), env);
  try {
    await save('2026-11-25', [1, 1000], [2, 500]); // 1 has older days: the newest of those at least 30 days back counts
    await save('2026-12-01', [1, 1100.25], [2, 505]);
    await save('2026-12-20', [1, 1200], [3, 300], [4, 50], [5, 900]);
    await save('2026-12-31', [1, 1300.75], [2, 505.4], [3, 900], [4, 40]); // 2 and 4 gained nothing, 5 is off the list
    assert.deepEqual(await readGains('2026-12-31', env), [[3, 'p3', 'NO', 600, '2026-12-20'], [1, 'p1', 'NO', 200.5, '2026-12-01']]);
  } finally { server.close(); }
});
