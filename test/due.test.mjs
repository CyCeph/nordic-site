// When the data refresh starts, against a stand-in GitHub: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { due, lastTime, main, next } from '../tools/due.mjs';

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

// Every quarter of a year, with some skipped. works: does a refresh started then succeed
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

const check = (id, status = 'waiting', display_title = 'Next check', created_at = '2026-12-30T11:00:00Z') => ({ id, status, display_title, created_at });
test('one next check at a time, and none when the wait timer is gone', () => {
  const now = Date.parse('2026-12-30T11:30Z'), me = check(5, 'in_progress');
  assert.equal(next([me], 5, true, now), true);
  assert.equal(next([check(6), me], 5, true, now), false); // someone else's is already waiting
  assert.equal(next([me, check(4, 'completed')], 5, true, now), true);
  const both = [check(6, 'in_progress'), me]; // two at the same moment: exactly one goes on
  assert.deepEqual([next(both, 5, true, now), next(both, 6, true, now)], [false, true]);
  const backup = check(9, 'in_progress', 'Check'); // started by GitHub's schedule
  assert.equal(next([backup], 9, false, now), true);
  assert.equal(next([backup, me], 9, false, now), false);
  assert.equal(next([backup, me], 5, true, now), true);
  assert.throws(() => next([me], 5, true, Date.parse('2026-12-30T11:00:20Z')), /didn’t wait/);
  assert.throws(() => next([], 5, true, now), /didn’t wait/);
});

test('starts the refresh once and the next check once, also when GitHub has trouble', async t => {
  let runs, checks, started, down, auth;
  const server = createServer((req, res) => {
    auth = req.headers.authorization;
    const file = req.url.match(/workflows\/(\w+)\.yml/)[1];
    if (down[file]) { down[file]--; return res.writeHead(down.status ?? 503).end(); }
    if (req.method === 'GET') return res.end(JSON.stringify({ workflow_runs: file === 'update' ? runs : checks }));
    let body = ''; req.on('data', d => body += d).on('end', () => {
      started.push([file, JSON.parse(body)]);
      if (file === 'update') runs = [run('2026-12-30T11:34:05Z', null, 'queued'), ...runs]; else checks = [check(6), ...checks];
      res.writeHead(204).end();
    });
  });
  await new Promise(r => server.listen(0, r)); t.after(() => server.close());
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const env = { GITHUB_API_URL: `http://localhost:${server.address().port}`, GITHUB_REPOSITORY: 'a/b', GITHUB_TOKEN: 'temporary', GITHUB_RUN_ID: '5', GITHUB_REF_NAME: 'main', WAITED: 'true' };
  const go = more => main({ now: Date.parse('2026-12-30T11:34Z'), pause: 1, env, ...more });
  const fresh = (trouble = {}) => { runs = [run('2026-12-30T01:34:00Z')]; checks = [check(5, 'in_progress')]; started = []; down = trouble; };
  const both = [['timer', { ref: 'main', inputs: { wait: 'true' } }], ['update', { ref: 'main' }]];
  fresh(); assert.equal(await go({ dry: true }), true); assert.deepEqual(started, []);
  assert.equal(await go(), true); assert.equal(await go(), false);
  assert.deepEqual(started, both); assert.equal(auth, 'Bearer temporary');
  fresh({ timer: 4, update: 4 }); await go(); assert.deepEqual(started, both); // answers the fifth time
  fresh({ timer: 99 }); await assert.rejects(go(), /503/); assert.deepEqual(started, [both[1]]); // one failing doesn't stop the other
  fresh({ update: 99 }); await assert.rejects(go(), /503/); assert.deepEqual(started, [both[0]]);
  fresh({ timer: 1, status: 403 }); await assert.rejects(go(), /403/); // wrong set-up isn't tried again
  fresh(); checks[0].created_at = '2026-12-30T11:33:50Z'; await assert.rejects(go(), /didn’t wait/); assert.deepEqual(started, [both[1]]); // no endless loop
});
