// The data files belong together: pages load them one by one (need() in site/app.js), so nothing may point at something in a file that isn't loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lastWeek, mapSteps } from '../tools/update.mjs';

const load = async name => JSON.parse(await readFile(new URL(`../site/data/${name}.json`, import.meta.url), 'utf8'));
const [nordic, best, plays, firsts] = await Promise.all(['nordic', 'best', 'plays', 'firsts'].map(load));

test('the first file stays small, and the home page has what it shows', () => {
  for (const k of ['maps', 'scores', 'stars']) assert.equal(nordic[k], undefined, `${k} belongs in best.json`);
  const ids = new Set(nordic.players.map(p => p.id));
  assert.ok(nordic.recent.every(([uid, , , , title]) => ids.has(uid) && title));
  let id = 0;
  assert.deepEqual(nordic.known.map(step => id += step), Object.keys(best.maps).map(Number));
});

test('every top play has its map, and tracked says how many plays a player has in best.json', () => {
  assert.ok(best.scores.every(s => best.maps[s[1]]));
  assert.ok(plays.scores.every(s => best.maps[s[1]] ?? plays.maps[s[1]]));
  assert.ok([...firsts.global, ...firsts.nordic].every(s => best.maps[s[1]] ?? firsts.maps[s[1]]));
  const count = {};
  for (const [uid] of best.scores) count[uid] = (count[uid] ?? 0) + 1;
  assert.deepEqual(Object.fromEntries(nordic.players.filter(p => p.tracked).map(p => [p.id, p.tracked])), count);
});

test('mapSteps saves the steps between the map ids', () => assert.deepEqual(mapSteps({ 207: {}, 5: {}, 210: {} }), [5, 202, 3]));

test('lastWeek keeps the plays from the last 7 days', () => {
  const play = (map, date) => [1, map, 300, 99, 500, 0, '', date, 'S'];
  assert.deepEqual(lastWeek([play(10, '2026-12-20T12:00'), play(11, '2026-12-20T11:59'), play(10, '2026-12-26T08:00')], { 10: { title: 'A' }, 11: { title: 'B' } }, new Date('2026-12-27T12:00:00Z')),
    [[1, 10, 300, '2026-12-20T12:00', 'A'], [1, 10, 300, '2026-12-26T08:00', 'A']]);
});
