import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import event from '../api/event.js';
import { query } from '../api/_events.js';
import { seal } from '../api/_session.js';
import { next, past } from '../site/events.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
// Set 700 was uploaded by one person, whom osu! then names for every difficulty; in set 701 the mappers are filled in
const map = (id, sr, version, owner, mode = 'fruits') => ({ id, mode, convert: false, difficulty_rating: sr, version, user_id: owner, owners: [{ id: owner, username: `p${owner}` }] });
const set = (id, beatmaps) => ({ id, artist: 'Ar', title: `Set ${id}`, creator: 'p2', user_id: 2, submitted_date: '2027-01-17T01:00:00Z', beatmaps });
const sets = {
  700: set(700, [map(72, 5.996, 'P1\'s Rain', 2), map(71, 3.2, 'kiwi was here', 2), map(73, 6.5, 'Leinou\'s Sacrifice of p1', 2), map(74, 7, 'Nobody\'s Hard', 2), map(75, 1, '[4K] x', 2, 'mania')]),
  701: set(701, [map(81, 4, 'p1\'s joke by someone else', 3), map(82, 5, 'Mine', 2)]),
  702: set(702, [map(91, 4, '4K', 2, 'mania')]),
};
let asked = 0;
const osu = createServer((req, res) => {
  asked++;
  if (req.url === '/oauth/token') return res.end('{"access_token":"t"}');
  const s = sets[req.url.match(/^\/api\/v2\/beatmapsets\/(\d+)$/)?.[1]];
  res.writeHead(s ? 200 : req.url.endsWith('/500') ? 500 : 404); res.end(JSON.stringify(s ?? {}));
});
const db = turso(), site = createServer(event), was = { ...next };
let base;
test.before(async () => { next.voting = next.signups = next.suggestions = true; Object.assign(process.env, { OSU_URL: await listen(osu), OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db) }); base = await listen(site); await role(4023183, 'moderator'); });
const role = (id, r) => query([r ? ["INSERT INTO roles VALUES (?, 'p', ?, 1, '')", id, r] : ['DELETE FROM roles WHERE user_id = ?', id]]);
test.after(() => { Object.assign(next, was); db.close(); osu.close(); site.close(); });

const user = (id, country = 'NO') => `session=${seal({ id, name: `p${id}`, country }, 60)}`;
const get = async (cookie = '') => (await fetch(base, { headers: { cookie } })).json();
const post = async (cookie, body, type = 'application/json') => { const r = await fetch(base, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const settle = (cookie, b = {}) => post(cookie, { do: 'round', round: next.round, date: '', signups: false, suggestions: false, voting: false, song: '', file: '', ...b });
const song = (title, url) => ({ do: 'suggest', artist: 'A', title, url });

test('voting needs a sign-in, JSON, and a Nordic player or an earlier mapper', async () => {
  assert.equal((await post('', song('x'))).status, 401);
  assert.equal((await post(user(1), song('x'), 'text/plain')).status, 415);
  assert.equal((await post(user(1, 'US'), song('x'))).status, 403); // from elsewhere, and not let in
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
  next.voting = next.suggestions = false;
  assert.equal((await post(user(1), song('Late'))).status, 409);
  next.voting = next.suggestions = true;
});

test('only admins can change the round, and what they save decides if voting is open', async () => {
  const admin = user(4586304), round = { do: 'round', round: next.round, date: '2027-01-16T18:00:00.000Z', signups: false, suggestions: false, voting: false, song: '', file: '' };
  assert.equal((await post('', round)).status, 401);
  for (const id of [1, 4023183]) assert.equal((await post(user(id), round)).status, 403);
  assert.deepEqual([(await get(user(4023183))).admin, (await get(user(4023183))).removes, (await get(admin)).admin], [false, true, true]);
  for (const bad of [{ date: 'soon' }, { date: '2027-02-31T18:00:00.000Z' }, { date: null }, { voting: 'yes' }, { signups: undefined }, { suggestions: undefined }, { file: 'http://x.com/a.osz' }, { file: 'javascript:alert(1)' }, { file: `https://x.com/${'x'.repeat(500)}` }, { song: 'x'.repeat(201) }]) assert.equal((await post(admin, { ...round, ...bad })).status, 400);
  assert.deepEqual((await get()).now, { date: next.date, signups: true, voting: true, song: next.song, suggestions: true, file: null });

  await post(user(5), song('Keep'));
  assert.deepEqual((await post(admin, round)).now, { date: round.date, signups: false, voting: false, song: null, suggestions: false, file: null });
  const { id } = (await get()).songs[0];
  for (const b of [song('Late'), { do: 'vote', song: id, on: true }]) assert.equal((await post(user(6), b)).status, 409);
  assert.equal((await post(user(5), { do: 'remove', song: id })).status, 409);
  assert.deepEqual((await post(admin, { ...round, date: '', voting: true })).now, { date: null, signups: false, voting: true, song: null, suggestions: false, file: null });
  assert.equal((await post(user(6), { do: 'vote', song: id, on: true })).songs[0].votes, 1);
  assert.deepEqual((await post(admin, { ...round, voting: true, suggestions: true, song: 'A – Keep', file: 'https://discord.com/channels/1/2/3' })).now, { date: round.date, signups: false, voting: false, song: 'A – Keep', suggestions: false, file: 'https://discord.com/channels/1/2/3' });
  assert.deepEqual((await post(user(4023183), { do: 'remove', song: id })).songs, []);
});

test('admins add any number of songs, and only votes from people taking part count', async () => {
  const admin = user(4586304), votes = async t => (await get()).songs.find(s => s.title === t)?.votes;
  await settle(admin, { signups: false, voting: false });
  assert.equal((await post(user(7), { do: 'join', on: true })).status, 409); // locked until someone opens it
  assert.equal((await get()).people.some(p => p.id === 7), false);
  for (const t of ['One', 'Two']) assert.equal((await post(admin, song(t))).status, 200); // also before voting opens
  assert.deepEqual([await votes('One'), await votes('Two')], [0, 0]);
  await settle(admin, { signups: true, voting: true });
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
  const set = signups => settle(user(8), { signups });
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
  await settle(user(8), { signups: true, voting: true });
  await post(user(20), { do: 'join', on: true });
  assert.equal((await post(user(21), { do: 'let', user: 20, on: false })).status, 403);
  assert.equal((await post(mod, { do: 'let', user: 20, on: false })).status, 200);
  assert.ok(!(await names('')).some(([id]) => id === 20)); // others don't see who was taken off
  assert.deepEqual((await names(mod)).find(([id]) => id === 20), [20, 1]);
  assert.equal((await post(mod, { do: 'let', user: 20, on: true })).status, 200);
  assert.ok((await names('')).some(([id]) => id === 20));
  assert.equal((await settle(mod, { signups: false, voting: false })).status, 403);
  await role(8);
});

test('people from elsewhere ask to join, and an organizer or moderator decides', async () => {
  const admin = user(4586304), mod = user(4023183), guest = user(50, 'DE'), join = on => ({ do: 'join', on });
  const state = ({ taking, asking, off }) => [taking, asking, off], listed = async c => (await get(c)).people.find(p => p.id === 50)?.removed;
  await settle(admin, { voting: true });
  assert.equal((await post(guest, join(true))).status, 409); // asking needs open sign-ups too
  await settle(admin, { signups: true, suggestions: true, voting: true });
  assert.deepEqual(state(await post(guest, join(true))), [false, true, false]);
  assert.deepEqual(state(await post(guest, join(true))), [false, true, false]); // asking twice changes nothing
  assert.deepEqual([await listed(''), await listed(user(1)), await listed(mod)], [undefined, undefined, 2]); // only those who decide see it
  const { id } = (await post(admin, song('For guests'))).songs.find(s => s.title === 'For guests'), up = { do: 'vote', song: id, on: true };
  for (const b of [song('Mine'), up, { do: 'let', user: 50, on: true }]) assert.equal((await post(guest, b)).status, 403);
  assert.deepEqual(state(await post(guest, join(false))), [false, false, false]);

  await post(guest, join(true));
  assert.equal((await post(user(1), { do: 'let', user: 50, on: true })).status, 403);
  await post(mod, { do: 'let', user: 50, on: true });
  assert.deepEqual(state(await get(guest)), [true, false, false]);
  assert.equal(await listed(''), 0);
  assert.equal((await post(guest, up)).songs.find(s => s.id === id).votes, 1);
  assert.equal((await post(guest, song('Mine'))).status, 200);
  assert.deepEqual(state(await post(guest, join(false))), [false, false, false]);
  assert.deepEqual(state(await post(guest, join(true))), [false, true, false]); // leaving means asking again

  await post(admin, { do: 'let', user: 50, on: false });
  await post(guest, join(false));
  assert.deepEqual(state(await post(guest, join(true))), [false, false, true]); // a no stays a no
  assert.equal((await post(guest, up)).status, 403);
  // someone who asked and may join by themselves by now is in at once
  await post(user(51, 'DE'), join(true));
  assert.equal((await post(user(51), join(true))).taking, true);
});

test('suggestions have their own switch, so they can be collected before the vote', async () => {
  const admin = user(4586304), late = song('Collected');
  await settle(admin, { signups: true, suggestions: true });
  assert.equal((await post(user(30), late)).status, 403); // hasn't joined
  await post(user(30), { do: 'join', on: true });
  const r = await post(user(30), late), { id } = r.songs.find(s => s.title === 'Collected');
  assert.equal((await post(user(30), { do: 'vote', song: id, on: true })).status, 409);
  await settle(admin, { signups: true, voting: true });
  await post(user(31), { do: 'join', on: true });
  assert.equal((await post(user(31), song('Too late'))).status, 409);
  assert.equal((await post(user(31), { do: 'vote', song: id, on: true })).songs.find(s => s.id === id).votes, 1);
  await settle(admin, { signups: true, suggestions: true });
  assert.equal((await post(user(30), { do: 'remove', song: id })).songs.some(s => s.id === id), false); // you can change your mind while they're collected
  // a round saved before the switch existed took suggestions while voting was open
  await query([["DELETE FROM settings WHERE key = ?", `round:${next.round}`], ['UPDATE rounds SET voting = 1']]);
  assert.equal((await get()).now.suggestions, true);
});

test('an organizer finishes a round from its osu! link, and can take it back', async () => {
  const boss = user(8), no = next.round, link = id => `https://osu.ppy.sh/beatmapsets/${id}#fruits/1`, look = (set, round = no) => post(boss, { do: 'look', round, set });
  const finish = (mappers, set = link(700), round = no) => post(boss, { do: 'finish', round, set, mappers });
  await role(8, 'organizer');
  await settle(boss, { date: '2027-01-16T18:00:00.000Z', signups: true });
  for (const id of [1, 40]) await post(user(id), { do: 'join', on: true });
  const before = asked;
  for (const c of [user(1), user(4023183)]) for (const b of [{ do: 'look' }, { do: 'finish' }, { do: 'reopen' }]) assert.equal((await post(c, { ...b, round: no, set: link(700) })).status, 403);
  for (const [set, status] of [['https://evil.com/beatmapsets/700', 400], ['', 400], [link(past[0].set), 409]]) assert.equal((await look(set)).status, status);
  assert.equal(asked, before); // osu! isn't asked for any of those
  for (const [set, status] of [[link(702), 400], [link(404), 404], [link(500), 502]]) assert.equal((await look(set)).status, status);

  const { found } = await look(link(700)), jonne = past.flatMap(r => r.maps).find(m => m[3].startsWith('Leinou'))[1];
  assert.deepEqual(found.maps, [{ id: 71, diff: 'kiwi was here', sr: 3.2, mapper: 0 }, { id: 72, diff: 'P1\'s Rain', sr: 6, mapper: 1 }, { id: 73, diff: 'Leinou\'s Sacrifice of p1', sr: 6.5, mapper: jonne }, { id: 74, diff: 'Nobody\'s Hard', sr: 7, mapper: 0 }]);
  assert.deepEqual((await look(link(701))).found.maps.map(m => m.mapper), [3, 2]); // osu! knows better than the name
  assert.deepEqual((await get()).finished, []); // looking changes nothing

  for (const bad of [undefined, {}, { 71: 2, 72: 1, 73: jonne }, { 71: 2, 72: 1, 73: jonne, 74: 999 }]) assert.equal((await finish(bad)).status, 400);
  const done = await finish({ 71: 2, 72: 1, 73: jonne, 74: 40 });
  assert.deepEqual([done.round, done.now, done.people, done.songs, done.reopen], [no + 1, { date: null, signups: false, voting: false, song: null, suggestions: false, file: null }, [], [], no]);
  assert.deepEqual((await get()).finished, [{ round: no, date: '2027-01-16', artist: 'Ar', title: 'Set 700', set: 700, maps: [[71, 2, 'p2', 'kiwi was here', 3.2], [72, 1, 'p1', 'P1\'s Rain', 6], [73, jonne, 'ES Jonne', 'Leinou\'s Sacrifice of p1', 6.5], [74, 40, 'p40', 'Nobody\'s Hard', 7]] }]);
  assert.equal((await get()).reopen, undefined);
  assert.equal((await get(user(1, 'US'))).joins, true); // mapped in it, so may join from anywhere now

  // a tab left open on the old round can't touch the new one
  assert.equal((await finish({ 71: 2, 72: 1, 73: jonne, 74: 40 })).status, 409);
  assert.equal((await settle(boss, { signups: true })).status, 409);
  assert.equal((await look(link(700), no + 1)).status, 409); // already used
  assert.equal((await settle(boss, { round: no + 1, signups: true })).now.signups, true);

  assert.equal((await post(boss, { do: 'reopen', round: no })).status, 409);
  const back = await post(boss, { do: 'reopen', round: no + 1 });
  assert.deepEqual([back.round, back.finished, back.reopen, back.now.date, back.people.some(p => p.id === 40)], [no, [], null, '2027-01-16T18:00:00.000Z', true]);
  assert.equal((await post(boss, { do: 'reopen', round: no })).status, 409); // nothing left to take back
  assert.equal((await get(user(1, 'US'))).joins, false);
  await role(8);
});

test('songs saved before a round is planned are only for organizers', async () => {
  const admin = user(4586304), { round } = await get(), was = { ...next };
  await query([['DELETE FROM participants WHERE round = ?', round], ['DELETE FROM songs WHERE round = ?', round]]);
  Object.assign(next, { voting: false, signups: false, suggestions: false });
  try {
    const plan = b => post(admin, { do: 'round', round, date: '', signups: false, suggestions: false, voting: false, song: '', file: '', ...b });
    await plan();
    assert.deepEqual((await post(admin, song('Secret'))).songs.map(s => s.title), ['Secret']);
    assert.deepEqual((await get(admin)).songs.map(s => s.title), ['Secret']);
    for (const c of ['', user(1)]) assert.deepEqual((await get(c)).songs, []);
    await plan({ signups: true });
    for (const c of ['', user(1)]) assert.deepEqual((await get(c)).songs.map(s => s.title), ['Secret']);
  } finally { Object.assign(next, was); }
});
