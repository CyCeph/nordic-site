// Which maps a player has passed, against a stand-in osu! server
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import live from '../api/live.js';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const asked = [];
let down = false;
const osu = createServer((req, res) => {
  if (req.url !== '/oauth/token') asked.push(decodeURIComponent(req.url));
  if (down) res.statusCode = 500;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(req.url === '/oauth/token' ? { access_token: 't' } : { beatmaps_passed: [{ id: 3710976, version: 'chrysanthemums' }] }));
});
const site = createServer(live);
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 'test', OSU_URL: await listen(osu) }); base = await listen(site); });
test.after(() => { osu.close(); site.close(); });

test('gives the ids of the maps passed, counting every mod', async () => {
  const r = await fetch(`${base}/api/live?user=12863098&sets=1809311,22`);
  assert.deepEqual(await r.json(), { passed: [3710976] });
  assert.equal(asked.at(-1), '/api/v2/users/12863098/beatmaps-passed?ruleset_id=2&no_diff_reduction=0&beatmapset_ids[]=1809311&beatmapset_ids[]=22');
});
test('anything but ids, or more than 50 mapsets, never reaches osu!', async () => {
  const before = asked.length;
  for (const q of ['user=', 'user=1', 'user=me&sets=1', 'user=1/../2&sets=1', 'user=1&sets=1,x', `user=1&sets=${Array(51).fill(1)}`]) assert.equal((await fetch(`${base}/api/live?${q}`)).status, 400, q);
  assert.equal(asked.length, before);
});
test('says so, uncached, when osu! doesn’t answer', async () => {
  down = true;
  const r = await fetch(`${base}/api/live?user=1&sets=1`);
  down = false;
  assert.equal(r.status, 502);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
