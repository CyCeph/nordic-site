import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import admin from '../api/admin.js';
import site from '../api/site.js';
import { about } from '../api/_about.js';
import { seal } from '../api/_session.js';
import { bounties, bountiesNow, bountyOver, bountyStats, nextBounty, openNow, overNow, payers, renumbered } from '../site/events.js';
import { goalKey, goalShort } from '../site/mods.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const known = { 11: 'Eleven', 12: 'Twelve' }, first = bounties.maps.find(b => !b.won);
const set = { id: 5, title: 'Song', artist: 'A', ranked_date: '2020-02-03T10:00:00Z' };
const maps = { 50: { mode: 'fruits', ranked: 1 }, 51: { mode: 'osu', ranked: 1 }, 52: { mode: 'mania', ranked: 1 }, 53: { mode: 'fruits', ranked: 4 }, 54: { mode: 'fruits', ranked: -2 } };
const score = (map, at = '2099-01-01T00:00:00Z', mode = 'fruits') => ({ mode, created_at: at, beatmap: { id: map }, user: { id: 12, username: 'Twelve' } });
const scores = { 1: score(50), 2: score(51), 3: score(50, '2001-01-01T00:00:00Z'), 4: score(50, undefined, 'osu'), 5: score(first.map) };
const osu = createServer(async (req, res) => {
  const [, , , kind, id, more] = req.url.split('/').map(decodeURIComponent), send = x => { res.writeHead(x ? 200 : 404); res.end(JSON.stringify(x ?? {})); };
  if (req.url === '/oauth/token') return send({ access_token: 't' });
  if (kind === 'beatmaps' && more) { let body = ''; for await (const x of req) body += x; const { ruleset, mods } = JSON.parse(body); return send(ruleset === 'fruits' && { attributes: { star_rating: { '': 5.314, HR: 7.126, DT: 8.5 }[mods.join('')] } }); }
  if (kind === 'beatmaps') return send(maps[id] && { id: +id, difficulty_rating: 5.314, version: 'Rain', total_length: 90, beatmapset: set, ...maps[id] });
  if (kind === 'scores') return send(scores[id]);
  const found = Object.keys(known).find(k => `@${known[k]}`.toLowerCase() === id.toLowerCase() || k === id);
  send(found && { id: +found, username: known[found] });
});
const db = turso(), server = createServer((req, res) => (req.url === '/site' ? site : admin)(req, res));
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db), OSU_URL: await listen(osu) }); base = await listen(server); });
test.after(() => { db.close(); osu.close(); server.close(); });

const owner = 4586304, user = id => `session=${seal({ id, name: known[id] ?? `p${id}`, country: 'NO' }, 60)}`;
const post = async (id, body) => { const r = await fetch(base, { method: 'POST', headers: { ...id && { cookie: user(id) }, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const get = async id => (await fetch(base, { headers: { cookie: user(id) } })).json();
const now = async () => bountiesNow((await (await fetch(`${base}/site`)).json()).bounties);
const give = role => post(owner, { do: 'role', who: 'Eleven', role });
const one = { do: 'bounty', map: 'https://osu.ppy.sh/beatmapsets/5#fruits/50', goal: 'First FC with HR', prize: '$15', also: '$5 extra for an SS', by: 'Eleven', ends: '' };

test('only admins and bounty managers change bounties, and a bounty manager changes nothing else', async () => {
  const all = [one, { do: 'wonbounty', id: first.id, who: 'Twelve' }, { do: 'openbounty', id: first.id }, { do: 'unbounty', id: first.id }];
  for (const b of all) assert.equal((await post(0, b)).status, 401);
  for (const role of [null, 'moderator', 'organizer']) { if (role) await give(role); for (const b of all) assert.equal((await post(11, b)).status, 403, `${role} ${b.do}`); }
  const r = await give('bounty manager');
  assert.deepEqual([r.did, r.people], ['Eleven is now a bounty manager.', [{ id: 11, name: 'Eleven', role: 'bounty manager' }]]); // and no longer an organizer
  assert.deepEqual(await get(11), { ready: true, role: 'bounty manager' });
  for (const b of [{ do: 'notice', text: 'hi' }, { do: 'role', who: 'Twelve', role: 'bounty manager' }, { do: 'unrole', user: 11 }, { do: 'server', place: 'NO', url: '' }, { do: 'feed', off: [] }, {}]) assert.equal((await post(11, b)).status, 403, b.do);
  const added = await post(11, one);
  assert.equal(added.status, 200);
  assert.deepEqual(Object.keys(added).sort(), ['did', 'ready', 'role', 'site', 'status']); // no roles, no invites
  const named = async () => (await (await fetch(`${base}/site`)).json()).bountyManagers; // everyone sees who to message
  assert.deepEqual(await named(), [[11, 'Eleven']]);
  await give('moderator');
  assert.deepEqual(await named(), []);
  assert.equal((await post(11, one)).status, 403); // at once
  await give('bounty manager'); await post(owner, { do: 'unrole', user: 11 });
  assert.equal((await post(11, one)).status, 403);
  await give('bounty manager');
  await post(11, { do: 'unbounty', id: (await now())[0].id });
});

test('a bounty gets its map from osu!, and is newest first', async () => {
  assert.deepEqual(await now(), bounties.maps);
  await post(11, { ...one, ends: '2099-05-01T10:00:00.000Z' });
  const [b] = await now(), { id, since, ...rest } = b;
  assert.deepEqual(rest, { map: 50, set: 5, artist: 'A', title: 'Song', diff: 'Rain', sr: 7.13, len: 90, ranked: '2020-02-03', goal: one.goal, prize: '$15', also: one.also, ends: '2099-05-01T10:00:00.000Z', by: [11, 'Eleven'] });
  assert.ok(Math.abs(new Date(since) - Date.now()) < 5000 && !bountyOver(b));
  for (const [map, want] of [[51, { sr: 7.13, ranked: '2020-02-03' }], [53, { sr: 7.13, loved: '2020-02-03' }], [54, { sr: 7.13 }]]) { // a convert, a loved map and a graveyard one
    await post(11, { ...one, map: `https://osu.ppy.sh/beatmaps/${map}` });
    const [{ sr, ranked, loved, id }] = await now();
    assert.deepEqual(JSON.parse(JSON.stringify({ sr, ranked, loved })), want);
    await post(11, { do: 'unbounty', id });
  }
  await post(11, { do: 'bounty', title: 'Christmas event', about: 'Any ranked specific', goal: 'First FC', prize: '€1 to €50', by: 'twelve' });
  assert.deepEqual([(await now())[0].title, (await now())[0].by], ['Christmas event', [12, 'Twelve']]);
  assert.ok((await about('/bounties')).card.rows.some(r => r.name === 'Christmas event' && r.value === '€1 to €50')); // in the picture on Discord too
  const event = (await now())[0].id, link = await about(`/bounties/${event}`);
  assert.deepEqual([link.title, link.text, link.alt, link.card.diff], ['Bounty: Christmas event', 'Bounty by Twelve.', 'First FC. Reward: €1 to €50.', 'Any ranked specific']);
  const dated = await about(`/bounties/${id}`);
  assert.deepEqual([dated.text, dated.alt], ['Bounty by Eleven. Ends 1 May 2099.', 'First FC with HR. Reward: $15 ($5 extra for an SS).']);
  await post(11, { do: 'unbounty', id: event });
  assert.equal(await about(`/bounties/${event}`), null);
  await post(11, { do: 'unbounty', id });
});

test('the stars are with the mods the goal asks for, also after the goal changes', async () => {
  assert.deepEqual(['First FC with HDHR', 'First FC with DT, HDDT or NFDT', 'First FC with EZNC', 'First pass with HR, without HT or NF', 'First FC with NM', 'FC with less than 90% accuracy, with NM, HD or HR', 'First FC, without HT or EZ', 'First FC'].map(goalKey), ['HR', 'DT', 'EZDT', 'HR', '', '', '', '']);
  assert.deepEqual(['First FC with HDHR', 'First FC with DT, HDDT or NFDT', 'First FC with EZNC', 'First FC with NM', 'First FC with HR and 100% accuracy', 'First FC, without HT or EZ', 'First FC', 'First SS with NM', 'First SS with HDHR', 'First SS, without HT or EZ'].map(goalShort), ['+HDHR', '+DT/HDDT/NFDT', '+EZNC', 'NM', '+HR', '', '', 'SS NM', 'SS +HDHR', 'SS']); // in the list's picture
  await post(11, one);
  const [{ id }] = await now(), sr = async goal => { assert.equal((await post(11, { ...one, id, goal })).status, 200); return (await now())[0].sr; };
  assert.deepEqual([await sr('First FC with HDDT'), await sr('First FC'), await sr('First FC with HDHR')], [8.5, 5.31, 7.13]);
  await post(11, { do: 'unbounty', id });
});

test('the open ones are newest first, also in the picture, which says how many it leaves out', async () => {
  const saved = Object.fromEntries([2090, 2092, 2091].map((y, i) => [1e6 + i, { id: 1e6 + i, title: `${y}`, goal: 'First FC', prize: '$1', since: `${y}-01-01T00:00:00Z` }]));
  const open = openNow(saved);
  assert.deepEqual(open.slice(0, 3).map(b => b.title), ['2092', '2091', '2090']);
  assert.ok(open.every((b, i) => !bountyOver(b) && (!i || new Date(open[i - 1].since) >= new Date(b.since))));
  const { card } = await about('/bounties'), all = openNow();
  assert.deepEqual(card.rows.map(r => r.name), all.slice(0, 6).map(b => b.title));
  assert.equal(card.more, all.length > 6 ? `and ${all.length - 6} more` : undefined);
});

test('a new one gets a short number of its own, and the first one keeps its old link', async () => {
  const add = async () => { assert.equal((await post(11, one)).did, 'The bounty is up.'); return (await now())[0].id; }, a = await add(), b = await add();
  assert.ok(a > 100 && a < 1000 && b === a + 1, `${a}, ${b}`);
  await post(11, { do: 'unbounty', id: b });
  assert.equal(await add(), b + 1); // a removed one's number isn't used again, so its link never opens another one
  const before = (await now()).length, both = await Promise.all(Array.from({ length: 4 }, () => post(11, one)));
  assert.ok(both.every(r => r.status === 200));
  assert.equal((await now()).length, before + 4); // added at the same moment, and all there
  for (const { id } of (await now()).filter(x => x.id > 100 && x.goal === one.goal && x.also === one.also)) await post(11, { do: 'unbounty', id });
  const [long, id] = Object.entries(renumbered)[0], old = { [long]: { id: +long, title: 'Old', goal: 'First FC', prize: '$1', since: '2027-01-01T00:00:00Z' } };
  assert.deepEqual([bountiesNow(old)[0].id, nextBounty(old), nextBounty({}), nextBounty({ 101: null })], [id, id + 1, 101, 102]);
  assert.equal(bountiesNow({ ...old, [id]: { ...old[long], id, title: 'Changed' } }).filter(x => x.title === 'Old').length, 0); // once it's changed, only that counts
  assert.ok(!bountiesNow({ ...old, [id]: null }).some(x => x.title === 'Old'));
});

test('the stats count who won and put up the most, and split a shared reward', async () => {
  const b = (id, prize, won, by) => ({ id, title: 'x', goal: 'First FC', prize, since: '2027-01-01T00:00:00Z', ...won && { won }, ...by && { by } }), at = (h, id, ...more) => [id, `p${id}`, null, `2027-01-01T0${h}:00:00Z`, ...more];
  const none = Object.fromEntries(bounties.maps.map(x => [x.id, null])), s = bountyStats({ ...none, 901: b(901, '6 months', at(3, 5, [2, 'p2'])), 902: b(902, '1 month', at(1, 2)), 903: b(903, '$45', at(2, 3)), 904: b(904, '15$ (or 20)', at(4, 4)), 905: b(905, '12 months', null, [7, 'seven']), 906: b(906, '$1 to $50', at(5, 4)) });
  assert.deepEqual([s.won, s.dollars, s.byTime.map(x => x.id)], [5, 80, [902, 903, 901, 904, 906]]);
  assert.deepEqual(s.winners.map(x => [x.id, x.count, x.place]), [[4, 2, 1], [2, 2, 2], [3, 1, 3], [5, 1, 4]]);
  assert.deepEqual(s.earners.map(x => [x.id, x.dollars, x.place]), [[3, 45, 1], [4, 15, 2], [2, 12, 3], [5, 8, 4]]);
  const price = prize => bountyStats({ ...none, 901: b(901, prize, at(1, 2)) }).dollars;
  assert.deepEqual([1, 2, 3, 4, 6, 12, 18, 24, 36].map(m => price(`${m} months`)), [4, 8, 12, 12, 16, 26, 39, 52, 78]); // as osu! sells them
  assert.deepEqual(s.payers.map(x => [x.count, x.place]), [[5, 1], [1, 2]]);
  const { card } = await about('/bounties/stats'), top = bountyStats().winners;
  assert.deepEqual(card.rows.map(r => r.name).length, Math.min(5, top.length));
  assert.equal(top.reduce((a, x) => a + x.dollars, 0), bountyStats().dollars);
});
test('the completed ones have their own address and picture, and old links lead there', async () => {
  const { title, card } = await about('/bounties/completed'), done = overNow();
  assert.ok(done.every(b => bountyOver(b)) && done.length + openNow().length === bounties.maps.length);
  assert.equal(title, 'Completed bounties');
  assert.deepEqual(card.rows.map(r => r.name), done.slice(0, 6).map(b => b.title));
  assert.ok(card.rows.every(r => r.value) && card.more === `and ${done.length - 6} more`);
  const page = (await import('../api/page.js')).default, ask = url => new Promise(r => { let to; page({ url }, { writeHead: (status, h) => { to = [status, h.Location]; }, end: () => r(to) }); });
  assert.deepEqual(await ask('/bounties?sort=new'), [301, '/bounties/completed?sort=new']);
  assert.deepEqual(await ask('/bounties/completed?sort=hard'), [200, undefined]);
});
test('more than one player can put up a bounty', async () => {
  known[13] = 'Salt and Pepper';
  const by = async who => { const r = await post(11, { ...one, by: who }); if (r.status !== 200) return r.error; const [b] = await now(); await post(11, { do: 'unbounty', id: b.id }); return b.by; };
  const both = [[11, 'Eleven'], [12, 'Twelve']];
  for (const who of ['Eleven and Twelve', 'eleven, twelve', 'Eleven & Twelve', 'Eleven, and Twelve', 'Eleven, Twelve, eleven', 'https://osu.ppy.sh/users/11, Twelve']) assert.deepEqual(await by(who), both, who);
  assert.deepEqual(await by('Salt and Pepper'), [13, 'Salt and Pepper']); // one player
  assert.deepEqual(await by('Eleven, Twelve, Salt and Pepper'), [...both, [13, 'Salt and Pepper']]);
  assert.match(await by('Eleven and Nobody'), /“Nobody”/);
  assert.equal(await by('a, b, c, d, e, f'), 'Write up to 5 players.');
  assert.deepEqual(payers({ by: both }), both); assert.deepEqual(payers({ by: both[0] }), [both[0]]); assert.deepEqual(payers({}), [bounties.by]);
  await post(11, { ...one, by: 'Eleven and Twelve' });
  const { id } = (await now())[0];
  delete known[12]; // the ones already on it aren't looked up again
  assert.equal((await post(11, { ...one, id, by: 'Eleven and Twelve' })).status, 200);
  assert.deepEqual((await now())[0].by, both);
  known[12] = 'Twelve'; await post(11, { do: 'unbounty', id });
});

test('says what is wrong with a bounty', async () => {
  for (const [bad, status] of [[{ map: '' }, 400], [{ map: 'https://osu.ppy.sh/beatmapsets/5' }, 400], [{ map: 'https://osu.ppy.sh/b/52' }, 400], [{ map: 'https://osu.ppy.sh/b/404' }, 404], [{ goal: ' ' }, 400], [{ goal: 'x'.repeat(81) }, 400], [{ prize: '' }, 400], [{ prize: 'x'.repeat(25) }, 400], [{ also: 'x'.repeat(41) }, 400], [{ ends: '2020-01-01T00:00:00Z' }, 400], [{ ends: 'soon' }, 400], [{ by: 'nobody' }, 404], [{ id: 999 }, 404], [{ map: '', title: 'Event' }, 400]]) {
    const r = await post(11, { ...one, ...bad });
    assert.equal(r.status, status, JSON.stringify(bad)); assert.ok(r.error);
  }
  assert.deepEqual(await now(), bounties.maps);
});

test('the ones in events.js can be edited, finished, opened again and removed too', async () => {
  const mine = async () => (await now()).find(b => b.id === first.id), edit = { do: 'bounty', id: first.id, goal: 'First SS', prize: '12 months', also: '', by: 'CyCeph' };
  known[owner] = 'CyCeph';
  await post(11, edit);
  const { also, ...kept } = first;
  assert.deepEqual(await mine(), { ...kept, goal: 'First SS', prize: '12 months', by: [owner, 'CyCeph'] }); // its map and how long it has been up stay
  // The whole reward in one box: the months are the big part. The two parts as they come back from there stay the same
  for (const [typed, more, prize, rest] of [['12 months supporter or $26', '', '12 months', 'supporter or $26'], ['1 month supporter', '3 each', '1 month', 'supporter, 3 each'], ['12 months', 'supporter or $26', '12 months', 'supporter or $26'], ['15$ (or 20)', '', '15$ (or 20)'], ['€1 to €50', 'x', '€1 to €50', 'x']]) {
    await post(11, { ...edit, prize: typed, also: more });
    const b = await mine();
    assert.deepEqual([b.prize, b.also], [prize, rest], typed);
  }
  for (const [typed, says] of [['', /^Write the reward/], ['$26 and a very long story about it', /under 25/], [`12 months ${'x'.repeat(41)}`, /under 40/]]) { const r = await post(11, { ...edit, prize: typed }); assert.equal(r.status, 400); assert.match(r.error, says); }
  await post(11, edit);
  const won = who => post(11, { do: 'wonbounty', id: first.id, who });
  for (const [who, status] of [['', 400], ['nobody', 404], ['https://osu.ppy.sh/scores/404', 404], ['https://osu.ppy.sh/scores/1', 400]]) assert.equal((await won(who)).status, status, who);
  assert.equal((await won('https://osu.ppy.sh/scores/5')).did, 'Won by Twelve.');
  assert.deepEqual((await mine()).won, [12, 'Twelve', 5, '2099-01-01T00:00:00Z']);
  assert.equal((await about(`/bounties/${first.id}`)).alt, 'First SS. Won by Twelve.');
  await post(11, { do: 'openbounty', id: first.id });
  assert.ok(!bountyOver(await mine()));
  await won('Twelve'); // without a score, like on a map with no leaderboard
  assert.deepEqual((await mine()).won.slice(0, 3), [12, 'Twelve', 0]);
  await post(11, { do: 'unbounty', id: first.id });
  assert.equal(await mine(), undefined);
  assert.equal((await now()).length, bounties.maps.length - 1);
  assert.equal((await won('Twelve')).status, 404);
});

test('a score only counts on the same map, in osu!catch, after the bounty was put up', async () => {
  await post(11, one);
  const [{ id }] = await now();
  for (const [s, status] of [[2, 400], [3, 400], [4, 400], [1, 200]]) assert.equal((await post(11, { do: 'wonbounty', id, who: `https://osu.ppy.sh/scores/${s}` })).status, status, `score ${s}`);
});

test('the details keep their line breaks, and go when they are emptied', async () => {
  await post(11, { ...one, more: '  Posted  on\u200b Discord.\r\n\r\n\r\n\r\nSee https://osu.ppy.sh/ \n' });
  const [b] = await now(), more = async x => { const r = await post(11, { ...one, id: b.id, ...x }); return r.status === 200 ? (await now()).find(y => y.id === b.id).more : r.status; };
  assert.equal(b.more, 'Posted on Discord.\n\nSee https://osu.ppy.sh/');
  await post(11, { do: 'wonbounty', id: b.id, who: 'Twelve' }); await post(11, { do: 'openbounty', id: b.id });
  assert.equal((await now()).find(y => y.id === b.id).more, b.more); // still there after it's done and opened again
  assert.equal(await more({ more: 'x'.repeat(1001) }), 400);
  assert.equal(await more({ more: ['x'] }), undefined);
  assert.equal(await more({ more: 'x' }), 'x');
  assert.equal(await more({ more: ' \n ' }), undefined);
  await post(11, { do: 'unbounty', id: b.id });
});
