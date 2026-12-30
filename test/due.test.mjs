// When the data refresh starts, against a stand-in GitHub: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { due, lastTime, main } from '../tools/due.mjs';

const run = (created_at, conclusion = 'success', status = 'completed') => ({ id: created_at, created_at, conclusion, status });
const MIN = 6e4;

test('the newest set time, in Nordic time', () => {
  const cases = { // UTC -> Nordic
    '2026-12-30T11:29Z': '2026-12-30 02:30', '2026-12-30T11:30Z': '2026-12-30 12:30', '2026-12-30T21:05Z': '2026-12-30 22:00',
    '2026-12-31T23:30Z': '2026-12-31 22:00', '2027-01-01T01:30Z': '2027-01-01 02:30', // over New Year
    '2027-07-01T10:30Z': '2027-07-01 12:30', '2027-07-01T10:29Z': '2027-07-01 02:30', // summer time
    '2027-03-28T01:04Z': '2027-03-28 02:30', '2027-03-28T22:10Z': '2027-03-28 22:00', // the night without a 02:30, and just after that short day
  };
  for (const [at, time] of Object.entries(cases)) assert.equal(lastTime(Date.parse(at)), time, at);
});

test('only when due: not twice, not while one runs, and one more try after a failure', () => {
  const now = Date.parse('2026-12-30T11:49Z'), before = run('2026-12-30T01:34:00Z'), go = (...runs) => due([...runs, before], now)[0];
  assert.equal(go(), true);
  assert.equal(go(run('2026-12-30T11:34:00Z')), false);
  assert.equal(go(run('2026-12-30T11:34:00Z', null, 'in_progress')), false);
  assert.equal(go(run('2026-12-30T11:20:00Z', null, 'queued')), false); // started by hand just before
  assert.equal(go(run('2026-12-30T11:34:00Z', 'failure')), true);
  assert.equal(go(run('2026-12-30T11:45:00Z', 'failure'), run('2026-12-30T11:34:00Z', 'failure')), false);
  assert.equal(go(run('2026-12-30T11:45:00Z'), run('2026-12-30T11:34:00Z', 'failure')), false);
});

// Every check of a year, with some skipped. works: does a refresh started then succeed
function year({ skip = () => false, works = () => true }) {
  const runs = [];
  for (let at = Date.parse('2027-01-01T00:04Z'), i = 0; at < Date.parse('2028-01-01T00:00Z'); at += 15 * MIN, i++) {
    if (skip(i)) continue;
    const seen = runs.slice(-20).map(r => r.at + 28 * MIN > at ? run(new Date(r.at).toISOString(), null, 'in_progress') : run(new Date(r.at).toISOString(), r.ok ? 'success' : 'failure'));
    if (due(seen, at)[0]) runs.push({ at, ok: works(at) });
  }
  return runs;
}
test('a whole year: three a day, also with skipped checks, and never more than six when all fail', () => {
  const all = year({}), days = 365 * 3;
  assert.ok(Math.abs(all.length - days) <= 1, `${all.length}`);
  assert.ok(Math.max(...all.slice(1).map((r, i) => r.at - all[i].at)) <= 11 * 60 * MIN); // 10 hours at night, and one more when the clocks go back
  assert.equal(new Set(all.map(r => lastTime(r.at))).size, all.length); // never twice for the same set time
  assert.ok(Math.abs(year({ skip: i => i % 4 }).length - days) <= 1); // GitHub starts one check in four
  const failing = year({ works: () => false });
  assert.ok(Math.abs(failing.length - days * 2) <= 2, `${failing.length}`);
});

test('starts the refresh once, and leaves GitHub alone when it has trouble', async t => {
  let runs = [run('2026-12-30T01:34:00Z')], started = [], status = 200, auth;
  const server = createServer((req, res) => {
    auth = req.headers.authorization;
    if (status !== 200) return res.writeHead(status).end();
    if (req.method === 'GET') return res.end(JSON.stringify({ workflow_runs: runs }));
    let body = ''; req.on('data', d => body += d).on('end', () => { started.push([req.url, JSON.parse(body)]); runs = [run('2026-12-30T11:34:05Z', null, 'queued'), ...runs]; res.writeHead(204).end(); });
  });
  await new Promise(r => server.listen(0, r)); t.after(() => server.close());
  const env = { GITHUB_API_URL: `http://localhost:${server.address().port}`, GITHUB_REPOSITORY: 'a/b', GITHUB_TOKEN: 'temporary' }, check = more => main({ now: Date.parse('2026-12-30T11:34Z'), pause: 1, env, ...more });
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  assert.equal(await check({ dry: true }), true); assert.equal(started.length, 0);
  assert.equal(await check(), true); assert.equal(await check(), false);
  assert.deepEqual(started, [['/repos/a/b/actions/workflows/update.yml/dispatches', { ref: 'main' }]]);
  assert.equal(auth, 'Bearer temporary');
  status = 503; assert.equal(await check(), false);
  status = 403; await assert.rejects(check(), /403/);
  assert.equal(started.length, 1);
});
