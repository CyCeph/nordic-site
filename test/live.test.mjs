// /api/live against a stand-in Turso: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import live from '../api/live.js';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const cell = v => v === null ? { type: 'null' } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : typeof v === 'number' ? { type: 'float', value: v } : { type: 'text', value: v };
const table = rows => ({ type: 'ok', response: { type: 'execute', result: { cols: Object.keys(rows[0]).map(name => ({ name })), rows: rows.map(r => Object.values(r).map(cell)) } } });
const play = { score_id: 1, user_id: 4586304, username: 'CyCeph', country: 'NO', beatmap_id: 99, beatmapset_id: 98, artist: 'A', title: 'T', version: 'V', stars: 5.1, mods: 'HD', pp: 400.5, accuracy: 99.1, max_combo: 900, misses: 0, grade: 'S', position: 3, set_at: new Date().toISOString() };
const mark = { user_id: 4586304, username: 'CyCeph', country: 'NO', kind: 'pp', value: 17000, reached_at: new Date().toISOString() };

let seen, fail = false;
const turso = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  seen = { path: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
  if (fail) { res.writeHead(500); return res.end(); }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ results: [table([play, { ...play, score_id: 2, country: 'RU' }, { ...play, score_id: 3, country: 'AX' }]), table([{ ...mark, country: 'EE' }, mark]), { type: 'ok', response: { type: 'close' } }] }));
});
const site = createServer((req, res) => live(req, res));
let base;
test.before(async () => { process.env.TURSO_URL = await listen(turso); base = await listen(site); });
test.after(() => { turso.close(); site.close(); });

test('without Turso settings the feed is simply off', async () => {
  const url = process.env.TURSO_URL; delete process.env.TURSO_URL;
  assert.deepEqual(await (await fetch(base)).json(), { ready: false });
  process.env.TURSO_URL = url;
});

test('reads plays and milestones with the read token', async () => {
  process.env.TURSO_READ_TOKEN = 'read-only';
  const r = await fetch(base);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /max-age=30/);
  const j = await r.json();
  assert.equal(j.ready, true);
  assert.deepEqual(j.plays[0], play);
  assert.deepEqual([j.plays.map(p => p.country), j.milestones.map(m => m.country)], [['NO', 'AX'], ['NO']]); // only players from the Nordics
  assert.deepEqual(j.milestones[0], mark);
  assert.equal(seen.path, '/v2/pipeline');
  assert.equal(seen.auth, 'Bearer read-only');
  assert.ok(seen.body.requests.filter(q => q.type === 'execute').every(q => /^\s*SELECT/i.test(q.stmt.sql)));
});

test('a Turso failure is a 502, not a crash', async () => {
  fail = true;
  const r = await fetch(base);
  fail = false;
  assert.equal(r.status, 502);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
