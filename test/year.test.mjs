// The page of a year: what tools/year.mjs saves for it, from made-up players
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { about } from '../api/_about.js';
import { readYear, snapshotRows, writeSnapshot } from '../tools/snapshot.mjs';
import { buildYear, emptyYear, leaveOut, updateYears } from '../tools/year.mjs';
import { turso } from './turso.mjs';

const person = (id, more) => ({ id, name: `p${id}`, country: 'NO', nordic: id, ...more });
const play = (uid, map, pp, date, mods = '') => [uid, map, pp, 99, 100, 0, mods, date, 'S'];
const maps = Object.fromEntries([1, 2, 3, 4, 5].map(id => [id, { title: `m${id}`, set: id * 10, convert: id === 5 }]));
const stat = more => ({ day: '2027-06-01', since: null, pp: 100, was: 500, rank: 400, plays: 10, seconds: 7200, ...more });
const base = { people: [person(1), person(2), person(3)], plays: [], maps, global: [], weeks: {}, checked: new Set(), stats: new Map() };

test('the daily stats of a year: from just before New Year, or the first day after it, to its last day', async () => {
  const server = turso('schema.sql');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const env = { TURSO_URL: `http://127.0.0.1:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  const save = (day, ...list) => writeSnapshot(list.flatMap(([id, pp, plays, playTime, globalRank]) => snapshotRows([person(id, { pp, plays, inactive: playTime == null })], new Map(playTime == null ? [] : [[id, { pp, plays, playTime, globalRank }]]), day)), env);
  try {
    assert.equal((await readYear(2027, env)).size, 0); // nothing saved yet
    await save('2026-12-01', [3, 900, 90, 900, 9]);
    await save('2026-12-31', [1, 1000, 100, 3600, 50], [4, 400, 40, null]);
    assert.equal((await readYear(2027, env)).size, 0); // the year hasn't started
    await save('2027-03-04', [2, 300, 5, 100, 900], [3, 950, 95, 1000, 8], [4, 410, 41, 5000, 700]);
    await save('2027-12-31', [1, 1500, 160, 7200, 30], [2, 350, 9, 200, 800], [3, 960, 99, 1100, 7], [4, 450, 49, 8600, 600]);
    await save('2028-01-02', [1, 9999, 9999, 99999, 1]);
    const y = await readYear(2027, env);
    assert.deepEqual(y.get(1), { day: '2027-12-31', since: null, pp: 500, was: 50, rank: 30, plays: 60, seconds: 3600 });
    assert.deepEqual(y.get(2), { day: '2027-12-31', since: '2027-03-04', pp: 50, was: 900, rank: 800, plays: 4, seconds: 100 }); // new on the list
    assert.equal(y.get(3).since, '2027-03-04'); // last seen a month before New Year: what they did in December doesn't count
    assert.deepEqual([y.get(4).pp, y.get(4).was, y.get(4).seconds], [50, null, 3600]); // inactive at New Year, so no hours from then: from their first day back
    assert.deepEqual([(await readYear(2028, env)).get(1).pp, (await readYear(2028, env)).get(1).since], [8499, null]);
    // The last save of a year stopped halfway: the others keep their day before it. Someone off the list for over a week is gone
    await save('2028-12-20', [3, 970, 100, 1200, 7]);
    await save('2028-12-30', [1, 10009, 10009, 100009, 1], [2, 360, 12, 230, 790]);
    await save('2028-12-31', [1, 10019, 10019, 100019, 1]);
    const half = await readYear(2028, env);
    assert.deepEqual([...half].map(([id, x]) => [id, x.day]).sort(), [[1, '2028-12-31'], [2, '2028-12-30']]);
    assert.equal(buildYear(2028, { ...base, stats: half }).to, '2028-12-31');
    assert.equal(await readYear(2027, {}), null);
  } finally { server.close(); }
});

test('only what was done in the year counts, and who we know nothing about gets no 0', () => {
  const y = buildYear(2027, { ...base, stats: new Map([[1, stat()], [2, stat({ plays: 0 })], [3, stat({ pp: -5.2, was: null })]]), checked: new Set([1]),
    plays: [play(1, 1, 500, '2026-12-31T23:59'), play(1, 2, 300, '2027-01-01T00:00', 'HDHR'), play(1, 5, 200, '2027-12-31T23:59', 'NC'), play(1, 3, 400, '2028-01-01T00:00')],
    global: [play(1, 1, 5, '2027-02-02T10:00'), play(1, 2, 5, '2026-02-02T10:00')], weeks: { '2026-W53': { picks: [{ level: 'easy', map: 3 }, { level: 'hard', map: 4 }], swaps: { hard: 5 }, scores: [play(1, 3, 9, '2026-12-31T10:00'), play(1, 4, 9, '2027-01-02T10:00'), play(1, 5, 9, '2027-01-02T10:00')] } } }); // 4 was swapped for 5
  assert.deepEqual(y.players, [[1, 'p1', 'NO', 100, 500, 400, 2, 10, 2, [2, 300, 'HDHR'], 1, 1], [3, 'p3', 'NO', -5, null, 400, 2, 10, null, 0, null, null]]); // 2 didn't play
  assert.deepEqual(Object.fromEntries(Object.entries(y.kinds).map(([k, l]) => [k, l.map(s => s[1])])), { nm: [], hd: [2], hr: [2], dt: [5], fl: [], convert: [5] });
  assert.deepEqual([y.maps, y.to, y.final], [{ 2: ['m2', 20], 5: ['m5', 50] }, '2027-06-01', undefined]);
});

test('each player is in a specialty once, with their best play', () => {
  const y = buildYear(2027, { ...base, plays: [play(1, 1, 100, '2027-02-02T10:00', 'HR'), play(1, 2, 300, '2027-02-02T10:00', 'HR'), play(2, 1, 200, '2027-02-02T10:00', 'HR')] });
  assert.deepEqual(y.kinds.hr, [[1, 2, 300, 'HR'], [2, 1, 200, 'HR']]);
});

test('#1s add up over the year, also past the 100 osu! lists and after losing one', () => {
  const first = buildYear(2027, { ...base, global: [play(1, 1, 5, '2027-02-02T10:00'), play(1, 2, 5, '2027-02-03T10:00')] });
  const later = buildYear(2027, { ...base, old: first, global: [play(1, 2, 5, '2027-04-03T10:00'), play(1, 3, 5, '2027-05-03T10:00')] });
  assert.deepEqual([first.players[0][10], later.players[0][10], later.taken[1]], [2, 3, [1, 2, 3]]);
  assert.deepEqual(buildYear(2027, { ...base, old: later, off: [1] }).players, []); // they asked us to leave their plays out
});

test('top plays add up over the year: each one counts once, also after it is pushed out or beaten', () => {
  const run = (old, ...plays) => buildYear(2027, { ...base, old, plays }), tops = y => y.players.find(p => p[0] === 1)?.[8], fl = play(1, 1, 100, '2027-02-02T10:00', 'FL');
  const one = run({}, fl, play(1, 2, 300, '2027-02-03T10:00'), play(1, 3, 250, '2026-11-01T10:00')), same = run(one, fl, play(1, 2, 300, '2027-02-03T10:00'));
  assert.deepEqual([tops(one), tops(same)], [2, 2]);
  const two = run(same, play(1, 2, 320, '2027-05-01T10:00', 'HR'), play(1, 4, 400, '2027-05-02T10:00')); // one map beaten, one new, and the FL play pushed out
  assert.deepEqual([tops(two), two.got[1]], [4, [4, '2027-05-02T10:00']]);
  assert.deepEqual([two.kinds.fl, two.maps[1]], [[[1, 1, 100, 'FL']], ['m1', 10]]); // still their best one with FL
  assert.deepEqual(run(two).players[0].slice(8, 10), [4, [4, 400, '']]); // no top plays collected for them any more
  assert.deepEqual(run(two).maps[4], ['m4', 40]);
  assert.deepEqual(run(two, play(1, 4, 380, '2027-05-02T10:00')).players[0][9], [4, 380, '']); // osu! took some pp off it
  assert.deepEqual(run(two, play(1, 3, 390, '2027-06-02T10:00')).players[0].slice(8, 10), [5, [4, 400, '']]);
  const away = buildYear(2027, { ...base, old: two, people: [person(2)], plays: [] });
  assert.deepEqual([away.players, tops(run(away, play(1, 5, 410, '2027-07-01T10:00')))], [[], 5]); // missing in one refresh, back in the next with nothing lost
  assert.deepEqual(run(two, play(1, 1, 90, '2027-02-02T10:00', 'FL')).kinds.fl, [[1, 1, 90, 'FL']]); // back in with new pp: osu!'s newest number
  assert.deepEqual([tops(buildYear(2027, { ...base, old: two, off: [1] })), buildYear(2027, { ...base, old: two, off: [1] }).kinds.fl], [undefined, []]);
});

test('hours stay when osu! stops ranking someone, and the top 100 is the one of that year', () => {
  const old = buildYear(2027, { ...base, stats: new Map([[1, stat()]]) });
  const now = buildYear(2027, { ...base, old, people: [person(1), person(2, { nordic: 101 }), person(3, { nordic: null })], stats: new Map([[1, stat({ seconds: null, rank: null })]]) });
  assert.deepEqual([now.players[0][6], now.top], [2, [1]]);
});

test('a year is finished by the first refresh after it, then left alone, and the next one starts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'years-')), url = pathToFileURL(dir + '/'), asked = [];
  const read = async y => { asked.push(y); return new Map([[1, stat({ day: `${y}-12-31` })]]); }, load = async y => JSON.parse(await readFile(new URL(`${y}.json`, url), 'utf8'));
  const run = (date, more) => updateYears(new Date(date), { ...base, plays: [play(1, 2, 300, '2027-03-01T10:00', 'HR'), play(2, 1, 200, '2027-03-01T10:00')], ...more }, { dir: url, read });
  try {
    await run('2026-12-30T12:00:00Z');
    assert.deepEqual([await load(2027), asked.splice(0)], [emptyYear(2027), []]);
    await run('2027-12-20T12:00:00Z');
    assert.deepEqual([(await load(2027)).final, asked.splice(0)], [undefined, [2027]]);
    await assert.rejects(load(2028));
    await run('2027-12-26T12:00:00Z');
    assert.deepEqual([await load(2028), asked.splice(0)], [emptyYear(2028), [2027]]);
    await run('2028-01-01T05:17:00Z');
    const done = await load(2027);
    assert.deepEqual([done.final, (await load(2028)).final, asked.splice(0)], [true, undefined, [2027, 2028]]);
    await run('2028-06-01T05:17:00Z', { plays: [], people: [] });
    assert.deepEqual([await load(2027), asked.splice(0)], [done, [2028]]);
    await run('2028-06-02T05:17:00Z', { off: [1] });
    const left = await load(2027);
    assert.deepEqual([left.players.find(p => p[0] === 1).slice(8, 11), left.kinds.hr, left.kinds.nm.length, left.maps, left.players.length], [[null, 0, null], [], 1, { 1: ['m1', 10] }, done.players.length]);
    await updateYears(new Date('2028-06-03T05:17:00Z'), base, { dir: url, read: async () => null }); // no database: everything stays
    assert.deepEqual(await load(2027), left);
  } finally { await rm(dir, { recursive: true }); }
});

test('while the daily stats can’t be read, top plays and #1s still count, and the year isn’t finished', async () => {
  const dir = pathToFileURL(`${await mkdtemp(join(tmpdir(), 'year-'))}/`), file = async () => JSON.parse(await readFile(new URL('2027.json', dir), 'utf8'));
  const input = { ...base, plays: [play(1, 1, 100, '2027-02-01T10:00:00Z')] }, down = async () => { throw new Error('Turso 403'); };
  try {
    await updateYears(new Date('2027-02-02T12:00:00Z'), input, { dir, read: async () => new Map([[1, stat({ seconds: 7560 })]]) });
    const [was] = (await file()).players;
    await assert.rejects(updateYears(new Date('2027-02-03T12:00:00Z'), { ...input, plays: [...input.plays, play(1, 2, 200, '2027-02-03T10:00:00Z')], global: [[1, 3, 0, 0, 0, 0, '', '2027-02-03T11:00:00Z']] }, { dir, read: down }), /403/);
    const [now] = (await file()).players;
    assert.deepEqual(now.slice(0, 8), was.slice(0, 8)); // pp, places, hours and plays as they were
    assert.deepEqual([now[8], now[9][0], now[10]], [2, 2, 1]);
    await updateYears(new Date('2027-02-04T12:00:00Z'), input, { dir, read: async () => new Map([[1, stat()]]) }); // both lost again before it was back
    assert.deepEqual([(await file()).players[0][8], (await file()).players[0][10]], [2, 1]);
    await assert.rejects(updateYears(new Date('2028-01-01T05:00:00Z'), input, { dir, read: down }));
    assert.ok(!(await file()).final);
  } finally { await rm(dir, { recursive: true }); }
});
test('a day without hours and rank is no start of the year when there is a better one just before', async () => {
  const server = turso('schema.sql');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const env = { TURSO_URL: `http://127.0.0.1:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' }, x = more => new Map([[1, { pp: 1000, plays: 100, playTime: 3600, globalRank: 50, ...more }]]);
  try {
    await writeSnapshot(snapshotRows([person(1)], x(), '2026-12-30'), env);
    await writeSnapshot(snapshotRows([person(1, { pp: 1000, plays: 100 })], new Map(), '2026-12-31'), env);
    await writeSnapshot(snapshotRows([person(1)], x({ pp: 1100, playTime: 7200, globalRank: 40 }), '2027-01-02'), env);
    const r = (await readYear(2027, env)).get(1);
    assert.deepEqual([r.was, r.seconds, r.since], [50, 3600, null]);
  } finally { server.close(); }
});

test('the file of the first year is in place, and leaving someone out of an empty one is fine', async () => {
  const file = JSON.parse(await readFile(new URL('../site/data/years/2027.json', import.meta.url), 'utf8'));
  assert.equal(file.year, 2027);
  assert.deepEqual(leaveOut(emptyYear(2027), [1]), emptyYear(2027));
});

test('its link has a title, and a year without a page is a 404', async () => {
  assert.equal((await about('/year/2027')).title, 'The year 2027');
  assert.match((await about('/year')).title, /^The year 20\d\d$/);
  for (const path of ['/year/2026', '/year/2099', '/year/x', '/year/02027']) assert.equal(await about(path), null, path);
});
