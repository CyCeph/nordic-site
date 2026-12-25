import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardClears, clearsBySet, completion, converts } from '../tools/completion.mjs';

const map = (id, date, sr = 3) => ({ beatmap_id: id, beatmapset_id: id * 10, ranked_date: date, title: `t${id}`, artist: 'a', difficulty_name: 'd', difficulty_rating: sr, total_length: 90 });
const maps = [map(1, '2020-05-01T10:00:00Z', 5.123), map(2, '2020-06-01T00:00:00Z', 2.5), map(3, '2021-01-01T00:00:00Z', 4), map(4, '2021-02-01T00:00:00Z', 1.2), map(5, '2026-12-01T05:00:00Z', 1), map(6, '2026-12-10T00:00:00Z', 1)];
const out = completion(maps, [[1, 'NO'], [1, 'SE'], [1, 'FI'], [3, 'NO']], '2026-12-01');

test('a map cleared from several countries counts once overall and once in each country', () => {
  assert.equal(out.cleared, 2);
  assert.deepEqual(out.countries, { NO: 2, SE: 1, FI: 1 });
});

test('maps ranked on or after the dump day are left out', () => {
  assert.equal(out.total, 4);
  assert.deepEqual(out.left.map(m => m.map).sort(), [2, 4]);
});

test('the maps left are sorted easiest first, with the rating rounded', () => {
  assert.deepEqual(out.left.map(m => [m.map, m.sr]), [[4, 1.2], [2, 2.5]]);
  assert.equal(completion([map(7, '2020-01-01T00:00:00Z', 4.5678)], [], '2026-12-01').left[0].sr, 4.57);
});

test('a map left keeps the day it was ranked, for sorting', () => {
  assert.deepEqual(out.left.map(m => m.ranked), ['2021-02-01', '2020-06-01']);
});

test('the years add up to the totals', () => {
  assert.deepEqual(out.years, { 2020: [1, 2], 2021: [1, 2] });
  const sum = i => Object.values(out.years).reduce((a, y) => a + y[i], 0);
  assert.equal(sum(0), out.cleared);
  assert.equal(sum(1), out.total);
  assert.equal(out.total, out.cleared + out.left.length);
});

test('converts: ALL gives the total, so a map cleared in two countries counts once', () => {
  const c = converts([['ALL', '2020', 5, 8], ['ALL', '2021', 1, 4], ['NO', '2020', 4, 8], ['NO', '2021', 1, 4], ['SE', '2020', 3, 8], ['GL', '2020', 0, 8]], '2026-12-01');
  assert.deepEqual(c, { day: '2026-12-01', total: 12, cleared: 6, countries: { NO: 5, SE: 3 }, years: { 2020: [5, 8], 2021: [1, 4] }, lands: { NO: { 2020: 4, 2021: 1 }, SE: { 2020: 3 } } });
});

test('a map leaderboard counts Nordic passes without NoFail, once per country', () => {
  const s = (country, mods = [], passed = true) => ({ user: { country_code: country }, mods: mods.map(acronym => ({ acronym })), passed });
  assert.deepEqual(boardClears([s('US'), s('NO', ['DT', 'HR']), s('NO'), s('AX'), s('SJ'), s('SE', ['NF']), s('FI', [], false)]), ['AX', 'NO', 'SJ']);
  assert.deepEqual(boardClears([]), []);
});

test('the clears by map give the same count for each country as the totals', () => {
  const x = clearsBySet(maps, [[1, 'NO'], [1, 'SE'], [1, 'FI'], [3, 'NO']], '2026-12-01'), diffs = x.sets.flatMap(s => s[4]);
  assert.equal(diffs.length, out.total);
  assert.deepEqual(Object.fromEntries(x.countries.map((c, i) => [c, diffs.filter(d => d[4] & 1 << i).length])), out.countries);
  assert.deepEqual(x.sets[0], [10, 'a', 't1', '2020-05-01', [[1, 'd', 5.12, 90, 7]]]);
});
