import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { statsOf, totalsOf } from '../tools/stats.mjs';
import { snapshotRows, writeSnapshot } from '../tools/snapshot.mjs';
import { countries } from '../site/events.js';
import { turso } from './turso.mjs';

const person = (id, country) => ({ id, name: `p${id}`, country });
const play = (uid, map, pp, mods, date) => [uid, map, pp, 99, 500, 0, mods, date, 'S'];
const maps = { 1: { set: 10, title: 'One', diff: 'Rain', convert: false }, 2: { set: 20, title: 'Two', diff: 'Insane', convert: true } };

test('mods and converts per country, only where there are enough top plays to say', () => {
  const some = (k, uid, map, mods) => Array.from({ length: k }, () => play(uid, map, 100, mods, '2020-05-01T00:00:00Z'));
  const scores = [...some(25, 1, 1, 'HDDT'), ...some(20, 2, 2, 'SD'), ...some(5, 1, 1, 'EZNC'), ...some(49, 3, 2, '')];
  const { style, players } = statsOf({ scores, maps, people: [person(1, 'NO'), person(2, 'NO'), person(3, 'GL')] });
  assert.deepEqual(style, { NO: [40, 40, 50, 0, 60, 10] }); // converts, no mods (SD counts as none, as everywhere on the site), HD, HR, DT with NC, EZ
  assert.deepEqual(players, { all: 3, NO: 2, GL: 1 });
});

test('each year has its number of plays and five of them: the best of each player first, and more from the same one only to fill up', () => {
  const at = (uid, pp, year) => play(uid, 1, pp, '', `${year}-12-31T23:59:59Z`);
  const scores = [at(1, 90, 2019), at(1, 80, 2019), at(1, 70, 2019), at(2, 20, 2019), at(3, 10, 2019), at(1, 60, 2019), ...[1, 2, 3, 4, 5, 6].flatMap(i => [at(i, i * 10, 2020), at(6, 100 + i, 2020)]),
    play(2, 2, 500, 'HR', '2022-01-01T00:00:00Z'), at(99, 900, 2022), play(1, 77, 900, '', '2022-01-01T00:00:00Z')]; // 99 is off the list, 77 is a map we know nothing about
  const { years, maps: used } = statsOf({ scores, maps, people: [...[1, 3, 4, 5, 6].map(i => person(i, 'SE')), person(2, 'FI')] });
  assert.deepEqual(years.all.map(([y, k, best]) => [y, k, best.map(s => s[4])]), [[2019, 6, [90, 80, 70, 20, 10]], [2020, 12, [106, 50, 40, 30, 20]], [2022, 1, [500]]]);
  assert.deepEqual(years.FI.at(-1), [2022, 1, [[2, 'p2', 'FI', 2, 500, 'HR']]]);
  assert.deepEqual(used, { 1: [10, 'One', 'Rain'], 2: [20, 'Two', 'Insane'] });
});

test('totals add up, and whoever osu! gives no figures for counts once, with their last saved day', async () => {
  const figures = (hits, playTime, plays) => ({ pp: 1, plays, playTime, hits }), people = [person(1, 'NO'), person(2, 'SE'), person(3, 'NO'), person(4, 'DK')];
  const now = new Map([[1, figures(1000, 60, 5)], [3, figures(10, null, 1)]]);
  assert.deepEqual(await totalsOf(people, now, {}), { all: [1010, 60, 6], NO: [1010, 60, 6] });
  const server = turso('schema.sql');
  await new Promise(r => server.listen(0, r));
  const env = { TURSO_URL: `http://localhost:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  try {
    const save = (day, list, x) => writeSnapshot(snapshotRows(list, x, day), env);
    const left = person(5, 'FI'), back = person(1, 'DK'); // 5 is off the leaderboard, 1 was in Denmark before
    await save('2026-12-01', [people[1], left, back], new Map([[2, figures(100, 30, 2)], [5, figures(5000, 90, 7)], [1, figures(900, 50, 4)]]));
    await save('2026-12-02', [people[1], left], new Map([[2, figures(200, 40, 3)], [5, figures(6000, 100, 8)]]));
    await save('2026-12-03', [people[1], person(6, 'IS')], new Map()); // no figures that day
    const all = { all: [7210, 200, 17], NO: [1010, 60, 6], SE: [200, 40, 3], FI: [6000, 100, 8] };
    assert.deepEqual(await totalsOf(people, now, env), all);
    // 5 comes back, now from Sweden: their old day no longer counts
    assert.deepEqual(await totalsOf([...people, person(5, 'SE')], new Map([...now, [5, figures(6100, 101, 9)]]), env), { all: [7310, 201, 18], NO: [1010, 60, 6], SE: [6300, 141, 12] });
  } finally { server.close(); }
});

test('the saved file has what the page shows', async () => {
  const { totals, players, style, years, maps } = JSON.parse(await readFile(new URL('../site/data/stats.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys({ ...totals, ...players, ...style, ...years }).every(c => c === 'all' || Object.hasOwn(countries, c)));
  assert.ok(Object.values(totals).every(x => x.length === 3 && x.every(Number.isSafeInteger)));
  assert.ok(Object.values(style).every(x => x.length === 6 && x.every(p => p >= 0 && p <= 100)));
  for (const list of Object.values(years)) for (const [, count, best] of list) assert.ok(best.length && best.length <= count && best.every(s => maps[s[3]]));
});
