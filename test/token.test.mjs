// The site's own osu! login is reused between lookups (askOsu in api/_session.js), against a stand-in osu! server
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { askOsu } from '../api/_session.js';

let given = 0, lookups = 0, lasts = 86400, down = false, valid = () => true;
const osu = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/oauth/token') {
    if (down) { res.statusCode = 500; return res.end('{}'); }
    return setTimeout(() => res.end(JSON.stringify({ access_token: `t${++given}`, expires_in: lasts })), 20);
  }
  lookups++;
  if (!valid(req.headers.authorization)) { res.statusCode = 401; return res.end('{}'); }
  if (req.url.endsWith('/gone')) { res.statusCode = 404; return res.end('{}'); }
  res.end(JSON.stringify({ with: req.headers.authorization }));
});
test.before(async () => { await new Promise(r => osu.listen(0, '127.0.0.1', r)); Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', OSU_URL: `http://127.0.0.1:${osu.address().port}` }); });
test.after(() => osu.close());

// These build on each other: the login stays in memory from one to the next
test('a failed login isn’t remembered', async () => {
  down = true;
  await assert.rejects(Promise.all([askOsu('a'), askOsu('b')]), /osu! token 500/);
  down = false;
  assert.deepEqual([await askOsu('a'), given], [{ with: 'Bearer t1' }, 1]);
});
test('one login does for many lookups', async () => {
  assert.deepEqual(await Promise.all([askOsu('a'), askOsu('b'), askOsu('gone')]), [{ with: 'Bearer t1' }, { with: 'Bearer t1' }, null]);
  assert.equal(given, 1);
});
test('when osu! ends it early, lookups at the same moment share one new login', async () => {
  valid = auth => auth !== 'Bearer t1';
  assert.deepEqual(await Promise.all([askOsu('a'), askOsu('b'), askOsu('c')]), Array(3).fill({ with: 'Bearer t2' }));
  assert.equal(given, 2);
});
test('if osu! refuses the new one too, it stops after one more try', async () => {
  valid = () => false; lookups = 0;
  await assert.rejects(askOsu('a'), /osu! a 401/);
  assert.deepEqual([lookups, given], [2, 3]);
  valid = () => true;
});
test('a new login is made five minutes before the old one runs out', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  valid = auth => auth !== 'Bearer t3';
  assert.deepEqual(await askOsu('a'), { with: 'Bearer t4' });
  valid = () => true;
  t.mock.timers.tick((lasts - 301) * 1000);
  assert.deepEqual(await askOsu('a'), { with: 'Bearer t4' });
  t.mock.timers.tick(2000);
  assert.deepEqual(await askOsu('a'), { with: 'Bearer t5' });
});
