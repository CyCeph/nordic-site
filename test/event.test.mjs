import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import event from '../api/event.js';
import { seal } from '../api/_session.js';
import { next, past } from '../site/events.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const db = turso(), site = createServer(event), wasOpen = next.voting;
let base;
test.before(async () => { next.voting = true; Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db) }); base = await listen(site); });
test.after(() => { next.voting = wasOpen; db.close(); site.close(); });

const user = (id, country = 'NO') => `session=${seal({ id, name: `p${id}`, country }, 60)}`;
const get = async (cookie = '') => (await fetch(base, { headers: { cookie } })).json();
const post = async (cookie, body, type = 'application/json') => { const r = await fetch(base, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const song = (title, url) => ({ do: 'suggest', artist: 'A', title, url });

test('voting needs a sign-in, JSON, and a Nordic player or an earlier mapper', async () => {
  assert.equal((await post('', song('x'))).status, 401);
  assert.equal((await post(user(1), song('x'), 'text/plain')).status, 415);
  assert.equal((await post(user(1, 'US'), song('x'))).status, 403);
  assert.deepEqual((await get()).songs, []);
  const abroad = past.flatMap(r => r.maps).find(m => m[2] === 'Verti')[1];
  assert.equal((await post(user(abroad, 'PL'), { do: 'vote', song: 99, on: true })).status, 200);
});

test('one suggestion each, starting with your own vote; bad links and empty titles are refused', async () => {
  for (const url of ['javascript:alert(1)', 'http://youtube.com/x', 'https://evil.com/youtube.com', 'https://notyoutube.com/x', 'https://youtube.com@evil.com/']) assert.equal((await post(user(1), song('x', url))).status, 400, url);
  assert.equal((await post(user(1), song('  '))).status, 400);
  assert.equal((await post(user(1), song('y'.repeat(101)))).status, 400);
  const r = await post(user(1), song('First', 'https://www.youtube.com/watch?v=1'));
  assert.deepEqual(r.songs.map(s => [s.title, s.votes, s.voted]), [['First', 1, 1]]);
  assert.deepEqual((await post(user(1), song('Second'))).songs.map(s => s.title), ['First']);
});

test('votes count once per person and can be taken back', async () => {
  const [{ id }] = (await get()).songs;
  await post(user(2), { do: 'vote', song: id, on: true });
  assert.equal((await post(user(2), { do: 'vote', song: id, on: true })).songs[0].votes, 2);
  assert.equal((await get()).songs[0].voted, 0);
  assert.equal((await post(user(2), { do: 'vote', song: id, on: false })).songs[0].votes, 1);
  await post(user(2), song('Third'));
  assert.equal((await post(user(3), { do: 'vote', song: id + 999, on: true })).songs.length, 2);
  await post(user(1), { do: 'vote', song: id, on: false });
  await post(user(1), song('Again')); // already has one, so this must not give the vote back either
  assert.equal((await get()).songs.find(s => s.id === id).votes, 0);
});

test('only the one who suggested it or an admin can remove a song', async () => {
  const first = (await get()).songs.find(s => s.title === 'First').id, third = (await get()).songs.find(s => s.title === 'Third').id;
  assert.equal((await post(user(3), { do: 'remove', song: first })).songs.length, 2);
  assert.deepEqual((await post(user(1), { do: 'remove', song: first })).songs.map(s => s.title), ['Third']);
  assert.deepEqual((await post(user(4586304), { do: 'remove', song: third })).songs, []);
});

test('nothing changes once voting is closed', async () => {
  next.voting = false;
  assert.equal((await post(user(1), song('Late'))).status, 409);
  next.voting = true;
});
