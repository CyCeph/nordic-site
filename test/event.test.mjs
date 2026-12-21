import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import event from '../api/event.js';
import { query } from '../api/_events.js';
import { seal } from '../api/_session.js';
import { next, past } from '../site/events.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const db = turso(), site = createServer(event), wasOpen = next.voting;
let base;
test.before(async () => { next.voting = next.signups = true; Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db) }); base = await listen(site); await role(4023183, 'moderator'); });
const role = (id, r) => query([r ? ["INSERT INTO roles VALUES (?, 'p', ?, 1, '')", id, r] : ['DELETE FROM roles WHERE user_id = ?', id]]);
test.after(() => { next.voting = next.signups = wasOpen; db.close(); site.close(); });

const user = (id, country = 'NO') => `session=${seal({ id, name: `p${id}`, country }, 60)}`;
const get = async (cookie = '') => (await fetch(base, { headers: { cookie } })).json();
const post = async (cookie, body, type = 'application/json') => { const r = await fetch(base, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const song = (title, url) => ({ do: 'suggest', artist: 'A', title, url });

test('voting needs a sign-in, JSON, and a Nordic player or an earlier mapper', async () => {
  assert.equal((await post('', song('x'))).status, 401);
  assert.equal((await post(user(1), song('x'), 'text/plain')).status, 415);
  assert.equal((await post(user(1, 'US'), { do: 'join', on: true })).status, 403);
  assert.deepEqual((await get()).songs, []);
  const abroad = past.flatMap(r => r.maps).find(m => m[2] === 'Verti')[1];
  assert.equal((await post(user(abroad, 'PL'), { do: 'vote', song: 99, on: true })).status, 403); // hasn't joined yet
  assert.equal((await post(user(1), song('x'))).status, 403);
  for (const c of [user(abroad, 'PL'), user(1), user(2), user(3), user(5), user(6)]) assert.equal((await post(c, { do: 'join', on: true })).taking, true);
  assert.equal((await post(user(abroad, 'PL'), { do: 'vote', song: 99, on: true })).status, 200);
});

test('one suggestion each, without a vote of its own; bad links and empty titles are refused', async () => {
  for (const url of ['javascript:alert(1)', 'http://youtube.com/x', 'https://evil.com/youtube.com', 'https://notyoutube.com/x', 'https://youtube.com@evil.com/']) assert.equal((await post(user(1), song('x', url))).status, 400, url);
  assert.equal((await post(user(1), song('  '))).status, 400);
  assert.equal((await post(user(1), song('y'.repeat(101)))).status, 400);
  const r = await post(user(1), song('First', 'https://www.youtube.com/watch?v=1'));
  assert.deepEqual(r.songs.map(s => [s.title, s.votes, s.voted]), [['First', 0, 0]]);
  assert.deepEqual((await post(user(1), song('Second'))).songs.map(s => s.title), ['First']);
});

test('votes count once per person and can be taken back', async () => {
  const [{ id }] = (await get()).songs;
  await post(user(1), { do: 'vote', song: id, on: true });
  await post(user(2), { do: 'vote', song: id, on: true });
  assert.equal((await post(user(2), { do: 'vote', song: id, on: true })).songs[0].votes, 2);
  assert.equal((await get()).songs[0].voted, 0);
  assert.equal((await post(user(2), { do: 'vote', song: id, on: false })).songs[0].votes, 1);
  await post(user(2), song('Third'));
  assert.equal((await post(user(3), { do: 'vote', song: id + 999, on: true })).songs.length, 2);
  await post(user(1), { do: 'vote', song: id, on: false });
  await post(user(1), song('Again')); // already has one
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

test('only admins can change the round, and what they save decides if voting is open', async () => {
  const admin = user(4586304), round = { do: 'round', date: '2027-01-16T18:00:00.000Z', signups: false, voting: false, song: '' };
  assert.equal((await post('', round)).status, 401);
  for (const id of [1, 4023183]) assert.equal((await post(user(id), round)).status, 403);
  assert.deepEqual([(await get(user(4023183))).admin, (await get(user(4023183))).removes, (await get(admin)).admin], [false, true, true]);
  for (const bad of [{ date: 'soon' }, { date: '2027-02-31T18:00:00.000Z' }, { date: null }, { voting: 'yes' }, { signups: undefined }, { song: 'x'.repeat(201) }]) assert.equal((await post(admin, { ...round, ...bad })).status, 400);
  assert.deepEqual((await get()).now, { date: next.date, signups: true, voting: true, song: next.song });

  await post(user(5), song('Keep'));
  assert.deepEqual((await post(admin, round)).now, { date: round.date, signups: false, voting: false, song: null });
  const { id } = (await get()).songs[0];
  for (const b of [song('Late'), { do: 'vote', song: id, on: true }]) assert.equal((await post(user(6), b)).status, 409);
  assert.equal((await post(user(5), { do: 'remove', song: id })).status, 409);
  assert.deepEqual((await post(admin, { ...round, date: '', voting: true })).now, { date: null, signups: false, voting: true, song: null });
  assert.equal((await post(user(6), { do: 'vote', song: id, on: true })).songs[0].votes, 1);
  assert.deepEqual((await post(admin, { ...round, voting: true, song: 'A – Keep' })).now, { date: round.date, signups: false, voting: false, song: 'A – Keep' });
  assert.deepEqual((await post(user(4023183), { do: 'remove', song: id })).songs, []);
});

test('admins add any number of songs, and only votes from people taking part count', async () => {
  const admin = user(4586304), votes = async t => (await get()).songs.find(s => s.title === t)?.votes;
  await post(admin, { do: 'round', date: '', signups: false, voting: false, song: '' });
  assert.equal((await post(user(7), { do: 'join', on: true })).status, 409); // locked until someone opens it
  assert.equal((await get()).people.some(p => p.id === 7), false);
  for (const t of ['One', 'Two']) assert.equal((await post(admin, song(t))).status, 200); // also before voting opens
  assert.deepEqual([await votes('One'), await votes('Two')], [0, 0]);
  await post(admin, { do: 'round', date: '', signups: true, voting: true, song: '' });
  const { id } = (await get()).songs.find(s => s.title === 'One'), up = { do: 'vote', song: id, on: true };
  assert.equal((await post(admin, up)).status, 403); // the manager votes only when taking part
  assert.equal((await post(admin, { do: 'join', on: true })).taking, true);
  for (const c of [admin, user(1), user(2)]) await post(c, up);
  assert.equal(await votes('One'), 3);
  await post(user(1), { do: 'join', on: false });
  assert.equal(await votes('One'), 2);

  assert.equal((await post(user(1), { do: 'let', user: 2, on: false })).status, 403);
  assert.equal((await post(admin, { do: 'let', user: 2, on: false })).people.find(p => p.id === 2).removed, 1);
  assert.equal(await votes('One'), 1);
  assert.equal((await get()).people.some(p => p.id === 2), false);
  await post(user(2), { do: 'join', on: false });
  assert.deepEqual((({ taking, off }) => [taking, off])(await post(user(2), { do: 'join', on: true })), [false, true]); // can't slip back in
  assert.equal((await post(user(2), up)).status, 403);
  await post(admin, { do: 'let', user: 2, on: true });
  assert.equal(await votes('One'), 1); // back in, but the old vote is gone
  await post(user(2), up);
  assert.equal(await votes('One'), 2);
});

test('an event organizer can open and close sign-ups', async () => {
  const set = signups => post(user(8), { do: 'round', date: '', signups, voting: false, song: '' });
  assert.equal((await set(true)).status, 403);
  await role(8, 'organizer');
  try {
    assert.equal((await set(false)).now.signups, false);
    assert.equal((await post(user(7), { do: 'join', on: true })).status, 409);
    await set(true);
    assert.equal((await post(user(7), { do: 'join', on: true })).taking, true);
    await set(false);
    assert.equal((await post(user(7), { do: 'join', on: false })).taking, false); // leaving always works
  } finally { await role(8); }
});

test('nobody is told who voted, not even an admin', async () => {
  for (const s of (await get(user(4586304))).songs) assert.deepEqual(Object.keys(s).sort(), ['artist', 'by_admin', 'id', 'title', 'url', 'user_id', 'username', 'voted', 'votes']);
});

test('a moderator can take people off the round and let them back, but not run it', async () => {
  const mod = user(4023183), names = async c => (await get(c)).people.map(p => [p.id, p.removed]);
  await role(8, 'organizer');
  await post(user(8), { do: 'round', date: '', signups: true, voting: true, song: '' });
  await post(user(20), { do: 'join', on: true });
  assert.equal((await post(user(21), { do: 'let', user: 20, on: false })).status, 403);
  assert.equal((await post(mod, { do: 'let', user: 20, on: false })).status, 200);
  assert.ok(!(await names('')).some(([id]) => id === 20)); // others don't see who was taken off
  assert.deepEqual((await names(mod)).find(([id]) => id === 20), [20, 1]);
  assert.equal((await post(mod, { do: 'let', user: 20, on: true })).status, 200);
  assert.ok((await names('')).some(([id]) => id === 20));
  assert.equal((await post(mod, { do: 'round', date: '', signups: false, voting: false, song: '' })).status, 403);
  await role(8);
});
