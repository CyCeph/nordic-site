import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import members from '../api/members.js';
import me from '../api/me.js';
import { seal } from '../api/_session.js';
import { membersKey } from '../tools/update.mjs';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const db = turso(), site = createServer((req, res) => ({ members, me })[req.url.slice(5)](req, res));
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db) }); base = await listen(site); });
test.after(() => { db.close(); site.close(); });

const user = (id, country = 'NO') => `session=${seal({ id, name: `P${id}`, country }, 600)}`;
const list = async (key = membersKey('t')) => { const r = await fetch(`${base}/api/members`, { headers: { Authorization: `Bearer ${key}` } }); return r.ok ? (await r.json()).members : r.status; };
const visit = async cookie => { const r = await fetch(`${base}/api/me`, { headers: { cookie } }); return { user: (await r.json()).user, cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
const post = (cookie, on) => fetch(`${base}/api/members`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });

test('only the update script can read who signed in', async () => {
  assert.equal(await list('wrong'), 403);
  assert.equal(await list(''), 403);
  assert.equal((await fetch(`${base}/api/members`, { headers: { cookie: user(1) } })).status, 403);
  assert.deepEqual(await list(), []);
});

test('Nordic players join once by signing in, others do not', async () => {
  const first = await visit(user(5));
  assert.equal(first.user.listed, true);
  const away = await visit(user(6, 'DE'));
  assert.equal(away.user.listed, null);
  assert.equal((await visit(away.cookie)).cookie, undefined); // counted once, then the cookie remembers
  assert.equal((await visit('')).user, null);
  assert.deepEqual(await list(), [5]);
  const again = await visit(first.cookie); // the cookie remembers, no new one needed
  assert.equal(again.user.listed, true);
  assert.equal(again.cookie, undefined);
});

test('leaving sticks, also after signing in again', async () => {
  const left = await post(user(5), false);
  assert.equal(left.status, 200);
  assert.equal((await visit(left.headers.get('set-cookie').split(';')[0])).user.listed, false);
  assert.equal((await visit(user(5))).user.listed, false);
  assert.deepEqual(await list(), []);
  assert.deepEqual(await (await fetch(`${base}/api/members`, { headers: { Authorization: `Bearer ${membersKey('t')}` } })).json(), { members: [], off: [5] }); // so a finished year leaves them out too
  assert.equal((await post(user(5), true)).status, 200);
  assert.deepEqual(await list(), [5]);
  assert.equal((await post('', true)).status, 401);
  assert.equal((await post(user(6, 'DE'), true)).status, 403);
  assert.equal((await post(user(5), 'yes')).status, 400);
});

test('signing in still works when the database is down', async () => {
  const url = process.env.EVENTS_URL; process.env.EVENTS_URL = 'http://127.0.0.1:1';
  for (const c of ['NO', 'DE']) { const v = await visit(user(7, c)); assert.deepEqual([v.user.id, v.cookie], [7, undefined]); } // asked again next time
  process.env.EVENTS_URL = url;
});
