import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import admin from '../api/admin.js';
import event from '../api/event.js';
import invites from '../api/invites.js';
import site from '../api/site.js';
import { about } from '../api/_about.js';
import { join } from '../api/members.js';
import { query } from '../api/_events.js';
import { seal } from '../api/_session.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const known = { 11: 'Eleven', 12: 'Twelve', 13: '0115', 4586304: 'CyCeph' };
const maps = { 53: ['fruits', 1, 6.1], 50: ['fruits', 1, 5.31], 51: ['osu', 1, 5.3], 52: ['fruits', 4, 5.3] };
const osu = createServer((req, res) => {
  const map = maps[req.url.match(/^\/api\/v2\/beatmaps\/(\d+)$/)?.[1]];
  if (map) return res.end(JSON.stringify({ id: 50, mode: map[0], ranked: map[1], difficulty_rating: map[2], version: 'Rain', total_length: 90, bpm: 180, beatmapset: { id: 5, title: 'Song', artist: 'A', creator: 'M' } }));
  const key = decodeURIComponent(req.url.split('/')[4] ?? ''), id = key.startsWith('@') ? Object.keys(known).find(k => known[k].toLowerCase() === key.slice(1).toLowerCase()) : known[key] && key;
  if (req.url !== '/oauth/token' && !id) { res.writeHead(404); return res.end('{}'); }
  res.end(JSON.stringify(req.url === '/oauth/token' ? { access_token: 't' } : { id: +id, username: known[id] }));
});
const db = turso(), routes = { '/event': event, '/invites': invites, '/site': site }, server = createServer((req, res) => (routes[req.url] ?? admin)(req, res));
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db), OSU_URL: await listen(osu) }); process.env.INVITES = '{"NO":"https://discord.gg/old","SE":"https://discord.gg/se"}'; base = await listen(server); });
test.after(() => { db.close(); osu.close(); server.close(); });

const user = id => `session=${seal({ id, name: `p${id}`, country: 'NO' }, 60)}`, owner = 4586304;
const get = async (id, path = '/') => (await fetch(base + path, { headers: id ? { cookie: user(id) } : {} })).json();
const post = async (id, body, type = 'application/json') => { const r = await fetch(base, { method: 'POST', headers: { ...id && { cookie: user(id) }, 'Content-Type': type }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const give = (who, role) => ({ do: 'role', who, role }), cup = { do: 'tournament', name: 'Nordic Cup', url: 'https://osu.ppy.sh/x', date: '2099-01-10', note: '2v2' };

test('moderators look after the site, admins also change roles and invites, and nobody else changes anything', async () => {
  assert.deepEqual(await get(), { ready: true, role: null });
  assert.deepEqual(await get(11), { ready: true, role: null });
  assert.equal((await post(0, give('Eleven', 'admin'))).status, 401);
  assert.equal((await post(owner, give('Eleven', 'admin'), 'text/plain')).status, 415);
  await post(owner, give('Eleven', 'moderator')); await post(owner, give('Twelve', 'organizer'));
  const upkeep = [cup, { do: 'untournament', id: 1 }, { do: 'signup', slug: 'some-cup', show: false }, { do: 'notice', text: 'hi' }, { do: 'notice', text: '' }, { do: 'map', week: '2026-W01', level: 'easy', map: '' }];
  const power = [...['admin', 'organizer', 'moderator'].map(r => give('Eleven', r)), { do: 'unrole', user: 12 }, { do: 'server', place: 'NO', url: '' }, { do: 'block', who: 'Twelve' }, { do: 'unblock', user: 12 }, { do: 'nonsense' }, {}];
  for (const id of [12, 99]) for (const b of [...upkeep, ...power]) assert.equal((await post(id, b)).status, 403);
  for (const b of upkeep) assert.equal((await post(11, b)).status, 200, b.do);
  for (const b of power) assert.equal((await post(11, b)).status, 403, b.do);
  assert.deepEqual(await get(12), { ready: true, role: 'organizer' });
  const seen = await get(11);
  assert.deepEqual(Object.keys(seen).sort(), ['members', 'ready', 'role', 'site', 'tournaments']); // no roles, no invites
  assert.ok(!JSON.stringify(seen).includes('discord.gg'));
  assert.deepEqual((await get(owner)).people, [{ id: 11, name: 'Eleven', role: 'moderator' }, { id: 12, name: 'Twelve', role: 'organizer' }]);
});

test('counts everyone who signed in once per country, also after they take their plays off', async () => {
  await query([['DROP TABLE guests']]); // as on the live database before the first one
  assert.deepEqual((await get(owner)).members, []);
  for (const p of [{ id: 21, name: 'Ola', country: 'NO' }, { id: 22, name: 'Lisa', country: 'SE' }, { id: 21, name: 'Ola', country: 'NO' }, { id: 23, name: 'Hans', country: 'DE' }, { id: 24, name: 'Uwe', country: 'DE' }, { id: 23, name: 'Hans', country: 'DE' }]) await join(p);
  await query([['UPDATE members SET listed = 0 WHERE user_id = ?', 22]]);
  assert.deepEqual((await get(owner)).members, [{ country: 'DE', n: 2 }, { country: 'NO', n: 1 }, { country: 'SE', n: 1 }]);
  assert.deepEqual((await query([['SELECT user_id, username FROM members ORDER BY user_id']]))[0], [{ user_id: 21, username: 'Ola' }, { user_id: 22, username: 'Lisa' }]);
  assert.deepEqual((await query([['SELECT user_id, username FROM guests']]))[0], [{ user_id: 23, username: 'Hans' }, { user_id: 24, username: 'Uwe' }]);
  assert.doesNotMatch(JSON.stringify(await get(owner)), /Hans|Ola/); // the page only gets the numbers
  assert.equal((await get(12)).members, undefined); // organizers don't see the page
});

test('people are found by name, a name of digits, or a profile link', async () => {
  assert.equal((await post(owner, give('0115', 'moderator'))).did, '0115 is now a moderator.');
  assert.equal((await post(owner, give('https://osu.ppy.sh/users/11/fruits', 'organizer'))).did, 'Eleven is now an organizer.');
  assert.equal((await post(owner, give('https://osu.ppy.sh/users/99', 'organizer'))).status, 404);
  for (const b of [give('nobody', 'moderator'), give('https://osu.ppy.sh/users/%E0%A4%A', 'moderator')]) assert.equal((await post(owner, b)).status, 404);
  for (const b of [give('', 'moderator'), give('Eleven', 'owner'), give('Eleven')]) assert.equal((await post(owner, b)).status, 400);
  assert.equal((await post(owner, give('CyCeph', 'moderator'))).status, 409);
  assert.equal((await get(owner)).people.length, 3);
});

test('admins block people from Feedback and let them back, and only admins see who', async () => {
  const r = await post(owner, { do: 'block', who: 'https://osu.ppy.sh/users/12' });
  assert.deepEqual([r.did, r.blocked], ['Twelve can’t send feedback any more.', [{ id: 12, name: 'Twelve' }]]);
  assert.ok(!JSON.stringify(await get(0, '/site')).includes('Twelve'));
  for (const [who, status] of [['CyCeph', 409], ['nobody', 404], ['', 400]]) assert.equal((await post(owner, { do: 'block', who })).status, status);
  assert.deepEqual((await post(owner, { do: 'unblock', user: 12 })).blocked, []);
});

test('admins give roles, but only the owner touches admins', async () => {
  assert.equal((await post(owner, give('Eleven', 'admin'))).status, 200);
  assert.equal((await post(11, give('Twelve', 'moderator'))).status, 200);
  assert.equal((await post(11, give('Twelve', 'admin'))).status, 403);
  await post(owner, give('Twelve', 'admin'));
  assert.equal((await post(11, give('Twelve', 'moderator'))).status, 403);
  assert.equal((await post(11, { do: 'unrole', user: 12 })).status, 403);
  assert.equal((await post(11, { do: 'unrole', user: owner })).status, 200); // nothing to remove
  assert.equal((await get(owner)).role, 'owner');
  assert.equal((await post(owner, { do: 'unrole', user: 11 })).status, 200);
  assert.equal((await post(11, cup)).status, 403); // at once
});

const ago = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
test('tournaments reach the Tournaments page until 3 days after they start', async () => {
  for (const bad of [{ name: ' ' }, { date: '2099-02-31' }, { date: '' }, { url: 'javascript:alert(1)' }, { url: 'http://x.com' }, { note: 'x'.repeat(201) }, { date: '2020-01-01' }, { date: ago(3) }]) assert.equal((await post(owner, { ...cup, ...bad })).status, 400);
  await post(12, cup);
  const r = await post(owner, { ...cup, name: 'Old Cup', date: ago(2), url: '' });
  assert.deepEqual(r.tournaments.map(t => t.name), ['Old Cup', 'Nordic Cup']);
  assert.deepEqual((await get(0, '/event')).tournaments.map(t => t.name), ['Old Cup', 'Nordic Cup']); // still going on
  await query([['UPDATE tournaments SET date = ? WHERE name = ?', ago(3), 'Old Cup']]);
  assert.deepEqual((await get(0, '/event')).tournaments, [{ name: 'Nordic Cup', url: cup.url, date: cup.date, note: '2v2' }]);
  await post(owner, { do: 'untournament', id: r.tournaments[1].id });
  assert.deepEqual((await get(0, '/event')).tournaments, []);
});

test('a tournament from wyBin can be shown or hidden, and everyone sees which', async () => {
  for (const bad of [{ slug: '' }, { slug: 'a:b' }, { slug: 5 }, { show: 'yes' }, { show: undefined }]) assert.equal((await post(owner, { do: 'signup', slug: 'some-cup', show: true, ...bad })).status, 400);
  assert.deepEqual((await post(owner, { do: 'signup', slug: 'some-cup', show: true })).site.signups, { 'some-cup': 'show' });
  assert.deepEqual((await get(0, '/site')).signups, { 'some-cup': 'show' });
  await post(owner, { do: 'signup', slug: 'some-cup', show: false });
});

test('the notice, Discord invites and weekly maps can be changed, and everyone but signed-in visitors gets no invites', async () => {
  for (const b of [{ do: 'notice', text: 'x'.repeat(201) }, { do: 'notice', text: 'hi', url: 'javascript:alert(1)' }, { do: 'server', place: 'US', url: '' }, { do: 'server', place: 'NO', url: 'https://evil.com/discord.gg/x' }]) assert.equal((await post(owner, b)).status, 400);
  assert.deepEqual((await post(owner, { do: 'notice', text: 'Round 5 soon', url: 'https://ctbnordic.com/' })).site.notice, { text: 'Round 5 soon', url: 'https://ctbnordic.com/' });
  await post(owner, { do: 'server', place: 'NO', url: 'https://discord.gg/new' });
  await post(owner, { do: 'server', place: 'SE', url: '' });
  assert.deepEqual(await get(99, '/invites'), { NO: 'https://discord.gg/new', SE: '' });
  assert.equal((await fetch(base + '/invites')).status, 401);
  const swap = (map, level = 'medium', week = '2026-W52') => post(owner, { do: 'map', week, level, map });
  // 6.1 stars is the middle level in week 52, and the top one from week 53
  for (const [level, week, status] of [['hard', '2026-W52', 400], ['medium', '2026-W53', 400], ['hard', '2026-W53', 200]]) assert.equal((await swap('https://osu.ppy.sh/beatmaps/53', level, week)).status, status, `${week} ${level}`);
  await swap('', 'hard', '2026-W53');
  for (const [map, level] of [['https://osu.ppy.sh/beatmapsets/5'], ['https://osu.ppy.sh/beatmaps/51'], ['https://osu.ppy.sh/beatmaps/52'], ['https://osu.ppy.sh/beatmaps/50', 'hard'], ['https://osu.ppy.sh/beatmaps/50', 'constructor']]) assert.equal((await swap(map, level)).status, 400, map);
  assert.equal((await swap('https://osu.ppy.sh/beatmaps/404')).status, 404);
  assert.equal((await swap('https://osu.ppy.sh/beatmapsets/5#fruits/50')).site.weeks['2026-W52'].medium.map, 50);
  assert.equal((await about('/map/50')).title, 'A – Song'); // at once, not after the next refresh
  const open = JSON.stringify(await get(0, '/site'));
  assert.ok(open.includes('Round 5 soon') && open.includes('"map":50') && !open.includes('discord.gg'));
  assert.deepEqual(JSON.parse(open).servers, ['NO']); // that there is one, not where
  await swap(''); await post(owner, { do: 'notice', text: '' });
  assert.equal(await about('/map/50'), null);
  assert.deepEqual(await get(0, '/site'), { bounties: {}, bountyManagers: [], links: null, notice: null, weeks: {}, feedOff: [], signups: { 'some-cup': 'hide' }, servers: ['NO'] });
  assert.equal((await post(99, { do: 'notice', text: 'hacked' })).status, 403);
});

test('admins choose what the Feed shows, moderators and others cannot', async () => {
  assert.equal((await post(11, { do: 'feed', off: ['converts'] })).status, 403);
  assert.equal((await post(owner, { do: 'feed', off: ['plays'] })).status, 400);
  assert.equal((await post(owner, { do: 'feed' })).status, 400);
  assert.equal((await post(owner, { do: 'feed', off: ['ranked', 'converts'] })).status, 200);
  assert.deepEqual((await get(0, '/site')).feedOff, ['converts', 'ranked']);
  assert.equal((await post(owner, { do: 'feed', off: [] })).status, 200);
  assert.deepEqual((await get(0, '/site')).feedOff, []);
});

test('a notice that links to the yearly vote goes away when the vote closes, and one saved later stays', async () => {
  const vote = { do: 'notice', text: 'Vote now', url: 'https://ctbnordic.com/#/events/votes' }, soon = ms => new Date(Date.now() + ms).toISOString();
  const closes = at => query([["INSERT INTO settings VALUES ('topvote:2026', ?, 1, '') ON CONFLICT (key) DO UPDATE SET value = excluded.value", at]]), saved = at => query([["UPDATE settings SET updated_at = ? WHERE key = 'notice'", at]]);
  const up = async () => (await get(0, '/site')).notice?.text;
  await closes(soon(6e4));
  assert.equal((await post(owner, vote)).did, 'The notice is on every page now. It goes away when the vote closes.');
  await saved(soon(-6e4));
  assert.equal(await up(), 'Vote now');
  await closes(soon(-1000));
  assert.equal(await up(), undefined);
  assert.equal((await get(owner)).site.notice, null); // the Admin page has an empty form again
  await closes(soon(6e4)); // opened again, or moved
  assert.equal(await up(), 'Vote now');
  await closes(soon(-1000));
  assert.equal((await post(owner, { ...vote, text: 'The results are in' })).did, 'The notice is on every page now.');
  assert.equal(await up(), 'The results are in');
  await post(owner, { do: 'notice', text: 'Round 5 soon', url: 'https://ctbnordic.com/#/events' });
  await saved(soon(-6e4));
  assert.equal(await up(), 'Round 5 soon'); // nothing to do with the vote
  await query([["DELETE FROM settings WHERE key IN ('notice', 'topvote:2026')"]]);
});
