// Runs the whole sign-in against a stand-in osu! server: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import login from '../api/login.js';
import callback from '../api/callback.js';
import invites from '../api/invites.js';
import me from '../api/me.js';
import { seal } from '../api/_session.js';
import { byPp, levelName } from '../site/events.js';
import { addPasses, goneQuiet, isoWeek, keepLower, keepPlayer, keepScores, idleIn, looksBroken, pickWeekly, useSwaps, yearStarts } from '../tools/update.mjs';

const routes = { login, callback, invites, me };
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const osu = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(req.url === '/oauth/token' ? { access_token: 't' } : { id: 7, username: 'Tester', country_code: 'NO' }));
});
const site = createServer((req, res) => routes[new URL(req.url, 'http://x').pathname.slice(5)](req, res));
let base;
const go = (path, cookie = '') => fetch(base + path, { redirect: 'manual', headers: { cookie } });

test.before(async () => {
  Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 'test', SESSION_SECRET: 'x'.repeat(32), INVITES: '{"NO":"https://discord.gg/example"}', OSU_URL: await listen(osu) });
  base = await listen(site);
});
test.after(() => { osu.close(); site.close(); });

test('posting to login signs out, and only that', async () => {
  const out = await fetch(`${base}/api/login`, { method: 'POST', redirect: 'manual' });
  assert.equal(out.status, 302);
  assert.equal(out.headers.get('location'), '/');
  assert.match(out.headers.get('set-cookie'), /^session=;.*Max-Age=0/);
  assert.doesNotMatch((await go('/api/login')).headers.get('set-cookie'), /session=/);
});
test('invites are refused without a session', async () => {
  const r = await go('/api/invites');
  assert.equal(r.status, 401);
  assert.ok(!(await r.text()).includes('discord.gg'));
});

test('forged, tampered and expired sessions are refused', async () => {
  const good = seal({ id: 7 }, 60), [body, sig] = good.split('.');
  const other = Buffer.from(JSON.stringify({ id: 8, exp: Date.now() + 1e6 })).toString('base64url');
  for (const c of [`${other}.${sig}`, `${body}.`, `${body}.abc`, 'junk', seal({ id: 7 }, -1)]) assert.equal((await go('/api/invites', `session=${c}`)).status, 401);
});

test('signing in gives the invites', async () => {
  const start = await go('/api/login');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = start.headers.getSetCookie()[0].split(';')[0];
  const done = await go(`/api/callback?code=abc&state=${state}`, jar);
  const session = done.headers.getSetCookie().find(c => c.startsWith('session='));
  assert.match(session, /HttpOnly; SameSite=Lax/);
  const r = await go('/api/invites', session.split(';')[0]);
  assert.deepEqual(await r.json(), { NO: 'https://discord.gg/example' });
  assert.equal((await (await go('/api/me', session.split(';')[0])).json()).user.name, 'Tester');
});

test('only Nordic players get the invites', async () => {
  for (const country of ['DE', 'US', '', undefined]) {
    const r = await go('/api/invites', `session=${seal({ id: 8, name: 'Hans', country }, 60)}`);
    assert.equal(r.status, 403, country);
    assert.ok(!(await r.text()).includes('discord.gg'));
  }
  for (const country of ['NO', 'SE', 'FI', 'DK', 'IS', 'FO', 'GL', 'AX']) assert.equal((await go('/api/invites', `session=${seal({ id: 7, country }, 60)}`)).status, 200, country);
});

test('a callback with the wrong state does not sign in', async () => {
  const r = await go('/api/callback?code=abc&state=evil', 'login_state=mine');
  assert.ok(!r.headers.getSetCookie().some(c => c.startsWith('session=')));
  assert.match(r.headers.get('location'), /login=expired/);
});

test('inactive players keep their pp', () => {
  const ash = { id: 7297777, country: 'IS', pp: 19729 }, quiet = { id: 1, country: 'IS', pp: 5000, change: 12 }, passed = { id: 2, country: 'IS', pp: 90 };
  const ranked = Array.from({ length: 50 }, (_, i) => ({ id: 100 + i, country: 'IS', pp: 1000 - i }));
  assert.deepEqual(goneQuiet([ash, quiet, passed], ranked, 'IS', 50).map(p => p.id), [7297777, 1]);
  assert.deepEqual(keepPlayer(quiet, [{ user: { country_code: 'IS' } }]), { id: 1, country: 'IS', pp: 5000, inactive: true });
  assert.equal(keepPlayer(quiet, null), null); // account removed
  assert.equal(keepPlayer(quiet, [{ user: { country_code: 'DE' } }]), null); // moved away
  assert.equal(keepPlayer(ash, null).pp, 19729); // always stays
  assert.equal(goneQuiet([{ ...ash, pp: 1 }], ranked, 'IS').length, 1);
  assert.deepEqual(goneQuiet([quiet, passed], ranked.slice(1), 'IS', 50).map(p => p.id), [1]); // one short of full is still full
});

test('lower-ranked players who left the rankings', () => {
  const p = { id: 1, name: 'Old', country: 'IS', pp: 500, acc: 98, plays: 10 };
  const user = (is_ranked, country_code = 'IS') => ({ username: 'New', country_code, statistics_rulesets: { fruits: { is_ranked, pp: is_ranked ? 510.4 : 0, hit_accuracy: 98.123, play_count: 12 } } });
  assert.deepEqual(keepLower(p, user(false)), { ...p, name: 'New', inactive: true }); // keeps the last pp, not osu!'s 0
  assert.deepEqual(keepLower({ ...p, inactive: true }, user(true)), { id: 1, name: 'New', country: 'IS', pp: 510, acc: 98.12, plays: 12 }); // only missed by the pages, or back
  assert.equal(keepLower(p, undefined), null); // account removed
  assert.equal(keepLower(p, { username: 'New', country_code: 'IS' }), p); // no figures this time
  assert.equal(keepLower(p, user(false, 'DE')), null); // moved away
});

test('inactive players stay on the ranked score list', () => {
  const now = [{ id: 1, country: 'IS', score: 90 }, { id: 2, country: 'IS', score: 50 }], ash = { id: 7297777, country: 'IS', score: 10, pp: 19729 };
  const quiet = { id: 3, country: 'IS', score: 70, pp: 500 }, low = { id: 4, country: 'IS', score: 40 }, passed = { id: 5, country: 'IS', score: 60 };
  const people = [{ id: 3, inactive: true }, { id: 4, inactive: true }, { id: 5 }];
  assert.deepEqual(keepScores(now, [now[0], ash, quiet, low, passed], people, 2), [...now, ash, quiet]); // Ash also without an account
});

test('weeks and weekly picks', () => {
  assert.equal(isoWeek(new Date('2026-12-20T23:00Z')), '2026-W51');
  assert.equal(isoWeek(new Date('2027-01-01T00:00Z')), '2026-W53');
  const maps = Object.fromEntries([3, 4, 5, 6, 7, 7.5].map((sr, i) => [i + 1, { sr, len: 100, convert: false }]));
  const a = pickWeekly(maps, '2026-W51');
  assert.deepEqual(a, pickWeekly(maps, '2026-W51'));
  assert.deepEqual(a.map(p => p.level), ['easy', 'medium', 'hard']);
  assert.ok(!pickWeekly(maps, '2026-W52', a.map(p => p.map)).some(p => a.some(q => q.map === p.map)));
  // from week 53 of 2026: under 3 stars, 3 to 6, and 6 up to 8. The weeks before keep their own levels
  const edges = { 1: 2.99, 2: 3, 3: 5.99, 4: 6, 5: 8 }, all = Object.fromEntries(Object.entries(edges).map(([id, sr]) => [id, { sr, len: 90 }]));
  for (const week of ['2026-W53', '2027-W01', '2027-W30']) { const [easy, medium, hard] = pickWeekly(all, week).map(p => p.map); assert.equal(easy, 1); assert.ok([2, 3].includes(medium)); assert.equal(hard, 4); }
  assert.deepEqual(['2026-W52', '2026-W53', '2027-W01'].map(w => ['easy', 'medium', 'hard'].map(l => levelName(w, l)).join(', ')), ['Under 4.5 stars, 4.5 to 6.2 stars, 6.2 stars and up', ...Array(2).fill('Under 3 stars, 3 to 6 stars, 6 stars and up')]);
  // a map nobody here plays gets three tickets against one for a popular one: often, but not always
  const two = { 1: { sr: 7, len: 90 }, 2: { sr: 7, len: 90 } }, draws = Array.from({ length: 400 }, (_, i) => pickWeekly(two, `${2100 + (i >> 5)}-W${10 + i % 32}`, [], { 1: 20 })[0].map);
  const share = draws.filter(id => id === 2).length / 400;
  assert.ok(share > .65 && share < .85, `${share}`);
  assert.deepEqual(pickWeekly({}, '2026-W51'), []);
});

test('signing in to vote leads back to Events', async () => {
  const start = await go('/api/login?to=events'), state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = start.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await go(`/api/callback?code=abc&state=${state}`, jar)).headers.get('location'), '/events');
  assert.equal((await go('/api/callback?error=x', jar)).headers.get('location'), '/events?login=cancelled');
  assert.doesNotMatch(new URL((await go('/api/login?to=https://evil.com')).headers.get('location')).searchParams.get('state'), /evil/);
});

test('sign-in returns to the page it started from, and only to a page of the site', async () => {
  for (const [to, back] of [['player/4586304', '/player/4586304'], ['admin/roles', '/admin/roles'], ['https://evil.example', '/discords'], ['feed?x=1', '/discords']]) {
    const start = await go(`/api/login?to=${encodeURIComponent(to)}`), state = new URL(start.headers.get('location')).searchParams.get('state');
    assert.equal((await go(`/api/callback?code=abc&state=${state}`, start.headers.getSetCookie()[0].split(';')[0])).headers.get('location'), back);
  }
});

test('a small region without players does not stop the data update, but an empty big country does', () => {
  assert.deepEqual([looksBroken([], 0), looksBroken([], 4), looksBroken([{}], 900), looksBroken([], 900)], [false, false, false, true]);
});

test('who has not played in a year is counted from the last update before New Year', () => {
  const at = (...plays) => plays.map((n, i) => ({ id: i + 1, plays: n })), now = d => new Date(d);
  assert.deepEqual(yearStarts({}, at(5), '2026-12-25T00:00:00Z', now('2026-12-31T23:00:00Z')), {}); // nothing before the first New Year
  const y27 = yearStarts({}, at(10, 20, 30), '2026-12-31T22:30:00Z', now('2027-01-01T05:17:00Z'));
  assert.deepEqual(y27, { 2027: { 1: 10, 2: 20, 3: 30 } });
  assert.equal(yearStarts(y27, at(99), '2027-06-01T00:00:00Z', now('2027-06-01T05:00:00Z')), y27); // stays as it was
  assert.deepEqual(idleIn(y27, at(10, 21, 30, 7)), { 2027: [1, 3] }); // 4 is new on the list, so they count as playing
  const y28 = yearStarts(y27, at(10, 21, 31), '2027-12-31T22:30:00Z', now('2028-01-01T05:17:00Z'));
  assert.deepEqual(idleIn(y28, at(11, 21, 31)), { 2027: [1], 2028: [2, 3] }); // 1 came back in 2028, too late for 2027
  assert.deepEqual(Object.keys(yearStarts(y28, at(1), '2028-12-31T22:30:00Z', now('2029-01-01T05:00:00Z'))), ['2028', '2029']);
});

test('a week remembers the maps an admin swapped in, until they undo it', () => {
  const weeks = { '2026-W53': { picks: [{ level: 'easy', map: 10 }], maps: { 10: {} }, scores: [] } };
  useSwaps(weeks, { '2026-W53': { easy: { map: 11, info: { title: 'New' } } }, '2020-W01': { easy: { map: 12, info: {} } } });
  assert.deepEqual([weeks['2026-W53'].swaps, weeks['2026-W53'].maps], [{ easy: 11 }, { 10: {}, 11: { title: 'New' } }]);
  useSwaps(weeks, {});
  assert.equal(weeks['2026-W53'].swaps, undefined);
});

test('a weekly pass counts for the week it was set in, also when the refresh runs after midnight', () => {
  const weeks = { '2026-W52': { maps: { 10: {} }, scores: [] }, '2026-W53': { maps: { 20: {} }, scores: [] } };
  const pass = (user_id, beatmap_id, pp, ended_at, mods = [], accuracy = .99) => ({ user_id, beatmap_id, accuracy, ended_at, mods: mods.map(acronym => ({ acronym })), pp, max_combo: 50, statistics: {}, rank: 'A' });
  addPasses(weeks, [
    pass(1, 10, 98, '2026-12-27T23:55:00Z', [], 1), pass(1, 10, 99, '2026-12-27T23:45:00Z', ['HR'], .97), pass(1, 10, 99, '2026-12-27T23:30:00Z', ['HR'], .97), pass(1, 10, null, '2026-12-27T23:00:00Z'), // most pp stays, not the best accuracy, and the first of two that are equal
    pass(2, 10, 100, '2026-12-28T00:10:00Z'), // last week's map, too late
    pass(3, 20, 95, '2026-12-28T00:10:00Z'),
    pass(4, 20, 100, '2026-12-28T00:20:00Z', ['NF']),
    pass(5, 10, 100, '2026-12-20T23:00:00Z'), // a week we don't have
  ]);
  assert.deepEqual(weeks['2026-W52'].scores.map(s => [s[0], s[2], s[7]]), [[1, 99, '2026-12-27T23:30']]);
  assert.deepEqual(weeks['2026-W53'].scores.map(s => [s[0], s[2]]), [[3, 95]]);
});

test('weekly maps: most pp first, then whoever got it first, and plays without pp last', () => {
  const s = (id, pp, date) => [id, 10, pp, 100, 50, 0, '', date, 'S'];
  assert.deepEqual([s(1, 0, '2026-12-21T01:00'), s(2, 300, '2026-12-23T01:00'), s(3, 300, '2026-12-22T01:00'), s(4, 310.5, '2026-12-24T01:00')].sort(byPp).map(x => x[0]), [4, 3, 2, 1]);
});

test('osu! not answering ends the sign-in with a message, instead of waiting for ever', async t => {
  const wait = AbortSignal.timeout, was = process.env.OSU_URL, silent = createServer(() => {});
  process.env.OSU_URL = await listen(silent);
  AbortSignal.timeout = ms => { assert.equal(ms, 8000); return wait.call(AbortSignal, 50); };
  t.after(() => { AbortSignal.timeout = wait; process.env.OSU_URL = was; silent.closeAllConnections(); silent.close(); });
  const r = await go('/api/callback?code=c&state=abc.home', 'login_state=abc.home');
  assert.deepEqual([r.status, r.headers.get('location')], [302, '/discords?login=failed']);
});
