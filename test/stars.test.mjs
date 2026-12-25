import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plain, starKey } from '../site/mods.js';
import { traitsOf } from '../site/traits.js';
import { modStars, nordicFirsts, perfectPp, rankedSets } from '../tools/update.mjs';

test('mods are named the same whatever their order, and mods that keep the rating are left out', () => {
  assert.deepEqual(['DTEZ', 'EZDT', 'NCEZFL', 'HDHR', 'DC', 'HDFL', '', undefined].map(starKey), ['EZDT', 'EZDT', 'EZDT', 'HR', 'HT', '', '', '']);
});

test('SD and PF alone count as playing without mods', () => {
  assert.deepEqual(['', undefined, 'PF', 'SD', 'PFMU', 'PFHD', 'SDHR', 'NF', 'DT'].map(plain), [true, true, true, true, true, false, false, false, false]);
  const p = mods => ({ mods, miss: 0, len: 60, sr: 4 });
  assert.equal(traitsOf([p('PF'), p('SD'), p(''), p('PFHD')])[2], 75);
});

const play = (map, mods) => [1, map, 100, 99, 100, 0, mods, '2026-12-20T00:00', 'S'];

test('asks osu! once per map and mods, keeps known ratings, and asks again after a rating update', async () => {
  const asked = [], ask = async (id, mods) => { asked.push(`${id}:${mods.join('')}`); return 5.1733; };
  const best = [play(1, 'DTEZ'), play(1, 'NCEZFL'), play(1, 'HD'), play(2, 'HR'), play(3, 'DT'), play(9, 'DT')];
  const maps = { 1: { sr: 3.68 }, 2: { sr: 4 }, 3: { sr: 2.5 } };
  const out = await modStars(best, maps, { '2:HR': [4.4, 4], '3:DT': [3.3, 2.4], '7:DT': [1, 1] }, ask);
  assert.deepEqual(asked, ['1:EZDT', '3:DT']);
  assert.deepEqual(out, { '1:EZDT': [5.17, 3.68], '2:HR': [4.4, 4], '3:DT': [5.17, 2.5] });
});

test('keeps old ratings and gives up early when osu! is down', async () => {
  let asked = 0;
  const maps = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i, { sr: 2 }]));
  const out = await modStars(Object.keys(maps).map(id => play(+id, 'DT')), maps, { '0:DT': [3, 1.9] }, async () => { asked++; throw new Error('503'); });
  assert.equal(asked, 5);
  assert.deepEqual(out, { '0:DT': [3, 1.9] });
});

test('newly ranked sets: last 30 days, only osu!catch difficulties, easiest first', () => {
  const set = (id, date, beatmaps) => ({ id, title: 't', artist: 'a', creator: 'm', ranked_date: date, beatmaps });
  const sets = [set(1, '2026-12-20T00:00:00Z', [{ id: 12, version: 'Rain', mode: 'fruits', difficulty_rating: 5.129, max_combo: 1000, ar: 9 }, { mode: 'osu', difficulty_rating: 1 }, { id: 11, version: 'Cup', mode: 'fruits', difficulty_rating: 1.9 }]),
    set(2, '2026-12-19T00:00:00Z', [{ mode: 'osu', difficulty_rating: 1 }]), set(3, '2026-10-01T00:00:00Z', [{ mode: 'fruits', difficulty_rating: 2 }])];
  assert.deepEqual(rankedSets(sets, new Date('2026-12-21T00:00:00Z')), [{ set: 1, title: 't', artist: 'a', mapper: 'm', date: '2026-12-20T00:00:00Z', sr: [1.9, 5.13], maps: [[11, 'Cup', 1.9, null], [12, 'Rain', 5.13, 293]] }]);
});

test('pp of a perfect play without mods, against plays osu! has', () => {
  const REAL = [[1.92231, 215, 5.5, 39.7], [3.8763, 565, 9, 158.9], [8.55915, 1094, 10, 906.4], [10.086, 3769, 10, 1553.9]]; // stars, full combo, AR, osu!'s pp
  for (const [sr, combo, ar, pp] of REAL) assert.ok(Math.abs(perfectPp({ difficulty_rating: sr, max_combo: combo, ar }) - pp) < 0.06, `${sr} AR${ar}`);
  assert.equal(perfectPp({ difficulty_rating: 3, ar: 9 }), null);
});

test('a Nordic #1 is news when it was taken from another player', () => {
  const s = (user, map, pp, day) => [user, map, pp, 99, 100, 0, '', `2026-12-${day}T00:00`, 'S'];
  const got = nordicFirsts([
    s(1, 10, 100, '01'), s(2, 10, 120, '05'), s(3, 10, 110, '03'), // 2 took it from 3, who had passed 1
    s(1, 11, 200, '01'), s(2, 11, 150, '09'),                      // set first and never beaten
    s(1, 12, 300, '02'),                                           // nobody else has it
    s(1, 13, 90, '06'), s(2, 13, 90, '04'),                        // the same pp: the first one keeps it
    s(3, 14, 50, '01'), s(1, 14, 60, '08'),
  ]);
  assert.deepEqual(got.map(x => [x[1], x[0], x.at(-1)]), [[14, 1, 3], [10, 2, 3]]);
  assert.equal(nordicFirsts([s(3, 14, 50, '01'), s(1, 14, 60, '08'), s(1, 10, 1, '01'), s(2, 10, 2, '02')], 1).length, 1);
});
