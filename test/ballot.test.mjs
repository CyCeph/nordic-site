import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import ballot from '../api/ballot.js';
import { query } from '../api/_events.js';
import { seal } from '../api/_session.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
// osu! knows players 1 to 99 from Norway and 100 to 199 from Germany; anyone else is gone
let ranks = { 150: 1, 160: 5000, 161: 5001, 162: null, 163: 90000, 165: 5000 }, asked = 0;
let places = { 1: 70000, 150: 12 }; // global ranks in the answer about many players
let idle = { 2026: [3], 2027: [3] };
const osu = createServer((req, res) => {
  if (req.url === '/data/idle.json') return idle ? res.end(JSON.stringify(idle)) : (res.statusCode = 500, res.end()); // the site's own file
  if (req.url === '/oauth/token') return res.end('{"access_token":"t"}');
  const one = req.url.match(/users\/(\d+)\/fruits/)?.[1]; // someone's own rank
  if (one) { asked++; if (ranks === null) return res.writeHead(500).end(); return +one in ranks ? res.end(JSON.stringify({ country_code: +one === 163 ? 'NO' : 'DE', statistics: { global_rank: ranks[one] } })) : res.writeHead(404).end(); }
  const ids = new URL(req.url, 'http://x').searchParams.getAll('ids[]').map(Number);
  res.end(JSON.stringify({ users: ids.filter(id => id < 200).map(id => ({ id, username: `p${id}`, country_code: id === 50 ? 'SJ' : id === 51 ? 'BV' : id < 100 ? 'NO' : 'DE', ...places[id] && { statistics_rulesets: { fruits: { global_rank: places[id] } } } })) }));
});
process.env.SESSION_SECRET = 'x'.repeat(32); // user() below signs with it
const db = turso(), site = createServer(ballot), year = new Date().getUTCFullYear();
let base;
test.before(async () => { Object.assign(process.env, { OSU_URL: await listen(osu), OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', EVENTS_TOKEN: 't', EVENTS_URL: await listen(db) }); base = await listen(site); await query([['DROP TABLE ballots']]); });
test.after(() => { db.close(); osu.close(); site.close(); });

const user = (id, country = 'NO') => `session=${seal({ id, name: `p${id}`, country }, 60)}`, owner = user(4586304);
const get = async (cookie = '') => (await fetch(base, { headers: { cookie } })).json();
const post = async (cookie, body) => { const r = await fetch(base, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const vote = (id, picks, country) => post(user(id, country), { do: 'vote', year, picks });
const soon = days => new Date(Date.now() + days * 864e5).toISOString().slice(0, 17) + '00.000Z';
const start = (b = {}) => post(owner, { do: 'open', year, closes: soon(7), ...b });

test('only admins open a vote, for this year or last, and nothing is needed before that', async () => {
  assert.deepEqual(await get(), { ready: true, admin: false, now: null, done: [], waiting: [] });
  assert.equal((await vote(1, [2])).status, 409);
  await query([["INSERT INTO roles VALUES (300, 'm', 'moderator', 1, '')"], ["INSERT INTO roles VALUES (301, 'o', 'organizer', 1, '')"]]);
  for (const c of [user(1), user(300), user(301)]) for (const b of [{ do: 'open', year, closes: soon(7) }, { do: 'close', year }]) assert.equal((await post(c, b)).status, 403);
  assert.equal((await post('', { do: 'open', year, closes: soon(7) })).status, 401);
  for (const bad of [{ year: year + 1 }, { year: year - 2 }, { closes: '' }, { closes: 'soon' }, { closes: soon(-1) }]) assert.equal((await start(bad)).status, 400);
  const r = await start();
  assert.deepEqual([r.now.year, r.now.votes, r.now.mine, r.years], [year, 0, [], [year, year - 1]]);
  assert.equal((await start({ year: year - 1 })).status, 409); // one at a time
});

test('a vote is up to 10 different Nordic players, and never yourself', async () => {
  assert.equal((await post('', { do: 'vote', year, picks: [2] })).status, 401);
  for (const bad of [undefined, 'x', [1], [2, 2], [0], ['2'], [1.5], [2, 100], [999], [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]]) assert.equal((await vote(1, bad)).status, 400, String(bad));
  assert.equal((await post(user(1), { do: 'vote', year: year - 1, picks: [2] })).status, 409);
  assert.equal((await get()).now.votes, 0);
  const r = await vote(1, [3, 2]);
  assert.deepEqual([r.now.votes, r.now.mine], [1, [[3, 'p3'], [2, 'p2']]]);
  assert.deepEqual((await vote(150, [2, 4974088], 'DE')).now.mine, [[2, 'p2'], [4974088, 'Cameragod']]); // from anywhere, and for someone osu! no longer shows
});

test('from outside the Nordics only the top 5,000 can vote', async () => {
  const may = async id => [!(await get(user(id, 'DE'))).now.barred, (await vote(id, [2], 'DE')).status];
  assert.deepEqual(await may(160), [true, 200]);
  for (const id of [161, 162, 164]) assert.deepEqual(await may(id), [false, 403], String(id)); // one place too low, no rank, gone from osu!
  assert.match((await vote(161, [2], 'DE')).error, /only the top 5\u2009000 of osu!catch/);
  assert.deepEqual(await may(163), [true, 200]); // moved to Norway after signing in
  const before = asked;
  assert.equal((await vote(7, [2])).status, 200); // Nordic: the rank isn't even asked for
  assert.ok(!('barred' in (await get()).now)); // signed out
  assert.equal(asked, before);
  for (const [id, c] of [[160, 'DE'], [163, 'DE'], [7, 'NO']]) assert.equal((await vote(id, [], c)).status, 200);
});

test('a vote that was fine stays fine when the rank drops, and nobody slips in while osu! is down', async t => {
  assert.equal((await vote(165, [2], 'DE')).status, 200);
  ranks[165] = 6000;
  const real = Date.now; t.after(() => { Date.now = real; ranks = was; }); const was = ranks;
  const late = () => user(165, 'DE'), ahead = ms => { Date.now = () => real() + ms; };
  ahead(11 * 6e4); // past the ten minutes
  const c = late();
  assert.equal((await post(c, { do: 'vote', year, picks: [2, 3] })).status, 200);
  const gone = await post(c, { do: 'vote', year, picks: [] }); // they can always take it back, but not vote again
  assert.deepEqual([gone.status, gone.now.barred], [200, true]);
  assert.equal((await post(c, { do: 'vote', year, picks: [2] })).status, 403);
  ranks = null;
  const other = user(166, 'DE'), seen = await get(other);
  assert.deepEqual([seen.ready, seen.now.barred], [true, undefined]);
  assert.equal((await post(other, { do: 'vote', year, picks: [2] })).status, 502);
});

test('players from Svalbard and Bouvet Island count as Nordic', async () => {
  assert.deepEqual((await vote(1, [50, 51])).now.mine, [[50, 'p50'], [51, 'p51']]);
  await vote(1, [3, 2]);
});

test('until it closes nobody sees more than the number of votes and their own', async () => {
  for (const c of ['', user(5), owner]) { const r = await get(c); assert.deepEqual([r.now.votes, r.now.mine, r.done], [2, [], []]); assert.ok(!JSON.stringify(r).includes('p2')); }
});

test('voting again replaces your list, and an empty one takes it back', async () => {
  assert.deepEqual((await vote(1, [2, 3, 4])).now, { year, closes: (await get()).now.closes, votes: 2, mine: [[2, 'p2'], [3, 'p3'], [4, 'p4']], best: {} });
  assert.equal((await vote(5, [9])).now.votes, 3);
  assert.deepEqual((({ votes, mine }) => [votes, mine])((await vote(5, [])).now), [2, []]);
});

test('closing counts the points, and equal points share a place', async () => {
  await vote(6, [4, 3]); // 2: 10 + 10, 3: 9 + 9, 4: 8 + 10, Cameragod: 9
  assert.equal((await post(owner, { do: 'close', year: year - 1 })).status, 409);
  const r = await post(owner, { do: 'close', year });
  const result = { year, votes: 3, top: [[1, 2, 'p2', 20], [2, 3, 'p3', 18], [2, 4, 'p4', 18], [4, 4974088, 'Cameragod', 9]], best: [] };
  assert.deepEqual([r.now, r.done], [null, [{ ...result, hidden: true }]]);
  // they come out in a video first: until an admin shows them, only admins get them
  const others = ['', user(1), user(7), user(300), user(301)]; // signed out, a voter, someone else, a moderator, an organizer
  for (const c of others) { const seen = await get(c); assert.deepEqual([seen.done, seen.waiting], [[], [{ year, votes: 3 }]]); assert.ok(!/p2|Cameragod/.test(JSON.stringify(seen))); }
  for (const c of others.slice(1)) assert.equal((await post(c, { do: 'show', year })).status, 403);
  assert.equal((await post('', { do: 'show', year })).status, 401);
  assert.equal((await post(owner, { do: 'show', year: year - 1 })).status, 409);
  assert.deepEqual((await post(owner, { do: 'show', year })).done, [result]);
  for (const c of others) { const seen = await get(c); assert.deepEqual([seen.done, seen.waiting], [[result], []]); }
  assert.equal((await post(owner, { do: 'show', year })).status, 409); // already done
  assert.equal((await vote(1, [3])).status, 409);

  const again = await start(); // opened again: the votes are still there and the results are hidden
  assert.deepEqual([again.now.votes, again.done], [3, []]);
  assert.equal((await post(owner, { do: 'show', year })).status, 409); // never while it is open
  await query([["UPDATE settings SET value = ? WHERE key LIKE 'topvote:%'", soon(-1)]]);
  assert.equal((await vote(1, [3])).status, 409); // closes by itself
  assert.deepEqual([(await get()).done, (await get(owner)).done[0].votes, (await get(owner)).done[0].hidden], [[], 3, true]); // and hidden again
});

test('specialists are optional, follow the same rules, and the most votes win', async () => {
  await start();
  const cast = (id, picks, best) => post(user(id), { do: 'vote', year, picks, best });
  for (const bad of ['x', [2], { nope: 2 }, { hr: '2' }, { hr: null }, { hr: 1 }, { hr: 100 }, { hr: 999 }]) assert.equal((await cast(1, [2], bad)).status, 400, JSON.stringify(bad));
  assert.equal((await cast(5, [], { hr: 2 })).status, 400);
  const r = await cast(1, [2], { hr: 2, dt: 3, improved: 2 });
  assert.deepEqual([r.now.mine, r.now.best], [[[2, 'p2']], { hr: [2, 'p2'], dt: [3, 'p3'], improved: [2, 'p2'] }]);
  await cast(5, [2], { dt: 4, hr: 2 }); await cast(6, [2]);
  assert.ok(!JSON.stringify(await get(user(7))).includes('p2'));
  const { done } = await post(owner, { do: 'close', year });
  assert.deepEqual(done[0].best, [['hr', 2, [[2, 'p2']]], ['dt', 1, [[3, 'p3'], [4, 'p4']]], ['improved', 1, [[2, 'p2']]]]);
});

test('only the first ten places are shown', async () => {
  await start({ year: year - 1 });
  const cast = (id, picks) => post(user(id), { do: 'vote', year: year - 1, picks });
  await cast(1, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]); await cast(2, [11, 21]); await cast(3, [22]);
  const { done } = await post(owner, { do: 'close', year: year - 1 }), last = done.find(v => v.year === year - 1);
  assert.deepEqual(last.top.map(x => x[0]), [1, 2, 3, 3, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(done.map(v => v.year), [year, year - 1]);
});

test('someone who has passed away stays in the vote of that year, and gets kind words instead of votes later', async t => {
  await query([['DELETE FROM settings'], ['DELETE FROM ballots']]);
  const cast = (year, picks, best) => post(user(1), { do: 'vote', year, picks, best });
  const openVote = y => post(user(4586304), { do: 'open', year: y, closes: soon(7) }); // signed in on that day
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26) });
  await openVote(2026);
  assert.deepEqual((await cast(2026, [7297777], { hr: 7297777 })).now.mine, [[7297777, 'Ash Ketchum']]);
  t.mock.timers.setTime(Date.UTC(2027, 11, 26));
  await openVote(2027);
  for (const r of [await cast(2027, [2, 7297777]), await cast(2027, [2], { hr: 7297777 })]) assert.deepEqual([r.status, r.error.startsWith('Ash passed away in 2026')], [400, true]);
  assert.equal((await cast(2027, [2])).now.votes, 1);
  assert.deepEqual((await get(user(4586304))).done[0].top, [[1, 7297777, 'Ash Ketchum', 10]]); // the 2026 result stays
});

test('from 2027 on, players who have not played that year can not be picked', async t => {
  await query([['DELETE FROM settings'], ['DELETE FROM ballots']]);
  process.env.SITE_URL = process.env.OSU_URL;
  t.after(() => { delete process.env.SITE_URL; });
  const cast = (year, picks, best) => post(user(1), { do: 'vote', year, picks, best }), openVote = y => post(user(4586304), { do: 'open', year: y, closes: soon(7) });
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26) });
  await openVote(2026);
  assert.equal((await cast(2026, [3])).status, 200); // not in the 2026 vote
  t.mock.timers.setTime(Date.UTC(2027, 11, 26));
  await openVote(2027);
  for (const r of [await cast(2027, [2, 3]), await cast(2027, [2], { hr: 3 })]) assert.deepEqual([r.status, r.error], [400, 'Someone on your list hasn’t played osu!catch in 2027, so they can’t be picked.']);
  assert.equal((await cast(2027, [2, 4])).status, 200);
  idle = null; // the list can't be read: voting still works
  assert.equal((await cast(2027, [2, 3])).status, 200);
});

test('admins see who has voted and when, but never for whom', async () => {
  await query([['DELETE FROM settings'], ['DELETE FROM ballots']]);
  const boss = user(4586304), list = async c => { const r = await fetch(`${base}?voters`, { headers: { cookie: c } }); return { status: r.status, ...await r.json() }; };
  assert.deepEqual(await list(boss), { status: 200, year: null, open: false, voters: [] }); // no vote yet
  await post(boss, { do: 'open', year, closes: soon(7) });
  await vote(1, [2]); await new Promise(r => setTimeout(r, 5)); await vote(150, [2, 4], 'DE');
  for (const c of ['', user(1), user(300), user(301)]) { const r = await list(c); assert.deepEqual([r.status, r.voters], [403, undefined]); } // nor moderators and organizers
  const r = await list(boss);
  assert.deepEqual(r.voters.map(({ id, name, country }) => [id, name, country]), [[150, 'p150', 'DE'], [1, 'p1', 'NO']]);
  assert.deepEqual(Object.keys(r.voters[0]).sort(), ['at', 'country', 'id', 'name', 'rank']);
  // the rank is the one from when they first voted, and a list that is taken back starts over
  const rankOf = async id => (await list(boss)).voters.find(v => v.id === id).rank ?? null;
  assert.deepEqual([await rankOf(1), await rankOf(150)], [70000, 12]);
  places = { 1: 80000 }; await vote(1, [2, 3]); await vote(5, [2]);
  assert.deepEqual([await rankOf(1), await rankOf(5)], [70000, null]); // osu! has none for 5
  places = { 1: 80000, 5: 9 }; await vote(5, [3]); await vote(1, []); await vote(1, [2]);
  assert.deepEqual([await rankOf(1), await rankOf(5)], [80000, 9]);
  await vote(5, []);
  for (const c of ['', user(7)]) assert.ok(!/80000|"rank"/.test(JSON.stringify(await get(c)))); // for admins only
  await post(boss, { do: 'close', year });
  assert.deepEqual([(await list(boss)).open, (await list(boss)).voters.length], [false, 2]); // also after it closes
});
