import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plain, starKey } from '../site/mods.js';
import { traitsOf } from '../site/traits.js';
import { modStars, rankedSets } from '../tools/update.mjs';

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
  const sets = [set(1, '2026-12-20T00:00:00Z', [{ mode: 'fruits', difficulty_rating: 5.129 }, { mode: 'osu', difficulty_rating: 1 }, { mode: 'fruits', difficulty_rating: 1.9 }]),
    set(2, '2026-12-19T00:00:00Z', [{ mode: 'osu', difficulty_rating: 1 }]), set(3, '2026-10-01T00:00:00Z', [{ mode: 'fruits', difficulty_rating: 2 }])];
  assert.deepEqual(rankedSets(sets, new Date('2026-12-21T00:00:00Z')), [{ set: 1, title: 't', artist: 'a', mapper: 'm', date: '2026-12-20T00:00:00Z', sr: [1.9, 5.13] }]);
});
