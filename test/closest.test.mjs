// Who is closest to the FC of a bounty, against a stand-in osu! server
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import live from '../api/live.js';
import { fits } from '../api/_closest.js';
import { bounties, firstFc } from '../site/events.js';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const score = (id, mods, miss, combo) => ({ user: { id, username: `p${id}` }, mods, accuracy: .99, max_combo: combo, statistics: { count_miss: miss } });
let asked = 0, down = false;
const osu = createServer((req, res) => {
  if (req.url !== '/oauth/token') asked++;
  if (down) res.statusCode = 500;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(req.url === '/oauth/token' ? { access_token: 't' } : { scores: [score(1, [], 7, 100), score(2, ['HT'], 0, 900), score(3, ['HD'], 3, 200), score(4, [], 3, 300), score(5, ['EZ', 'HD'], 1, 800)] }));
});
const site = createServer(live);
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 'test', OSU_URL: await listen(osu) }); base = await listen(site); });
test.after(() => { osu.close(); site.close(); });
const ask = id => fetch(`${base}/api/live?bounty=${id}`);
const open = bounties.maps.find(b => firstFc(b) && !b.won && b.goal.endsWith('without HT or EZ'));

test('fewest misses first, then the longest combo, without the mods that don’t count', async () => {
  const r = await ask(open.id);
  assert.deepEqual((await r.json()).closest.map(s => s.id), [4, 3, 1]);
  assert.match(r.headers.get('cache-control'), /s-maxage/);
});
test('everyone opening a bounty at the same moment shares one question to osu!', async () => {
  const before = asked, all = await Promise.all(Array.from({ length: 30 }, () => ask(open.id)));
  for (const r of all) assert.deepEqual((await r.json()).closest.map(s => s.id), [4, 3, 1]);
  assert.ok(asked - before < 5, `${asked - before} questions`);
  const then = asked;
  await ask(open.id);
  assert.equal(asked, then + 1); // later ones ask again
});
test('only open bounties for a first FC ask osu!', async () => {
  const before = asked;
  for (const id of ['', 'x', 999, '__proto__', ...bounties.maps.filter(b => b.won || !firstFc(b)).map(b => b.id)]) assert.equal((await ask(id)).status, 404, `${id}`);
  assert.equal(asked, before);
});
test('the mods in a goal', () => {
  const yes = [['First FC', 'EZ'], ['First FC, without HT or EZ', 'HDNF'], ['First FC with HDHR', 'HDHR'], ['First FC with HDHR', 'FLHDHR'], ['First FC with NM', ''], ['First FC with DT, HDDT or NFDT', 'NC'], ['First FC with HR, without NF', 'HR']];
  const no = [['First FC, without HT or EZ', 'HDHT'], ['First FC, without HT', 'DC'], ['First FC with HDHR', 'HR'], ['First FC with NM', 'HD'], ['First FC with DT, HDDT or NFDT', 'HR'], ['First FC with HR, without NF', 'HRNF']];
  for (const [goal, mods] of yes) assert.ok(fits(goal, mods), `${goal}: ${mods}`);
  for (const [goal, mods] of no) assert.ok(!fits(goal, mods), `${goal}: ${mods}`);
});
test('says so, uncached, when osu! doesn’t answer', async () => {
  down = true;
  const r = await ask(open.id);
  down = false;
  assert.equal(r.status, 502);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
