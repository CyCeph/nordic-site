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

test('mods and converts per country, only where ten players have top plays', () => {
  const people = [...Array.from({ length: 10 }, (_, i) => person(i + 1, 'NO')), person(50, 'AX')];
  const scores = [...people.slice(0, 5).map(p => play(p.id, 1, 100, 'HDDT', '2020-05-01T00:00:00Z')), ...people.slice(5, 9).map(p => play(p.id, 2, 90, 'SD', '2021-05-01T00:00:00Z')), play(10, 1, 80, 'EZNC', '2021-06-01T00:00:00Z'), play(50, 2, 70, '', '2021-06-01T00:00:00Z')];
  const { style, players } = statsOf({ scores, maps, people });
  assert.deepEqual(style, { NO: [40, 40, 50, 0, 60, 10] }); // converts, no mods (SD counts as none, as everywhere on the site), HD, HR, DT with NC, EZ
  assert.deepEqual(players, { all: 11, NO: 10, AX: 1 });
});

test('each year has its number of plays and the best of five players, for everyone and per country', () => {
  const scores = [...[1, 2, 3, 4, 5, 6].flatMap(i => [play(i, 1, i * 10, '', '2019-12-31T23:59:59Z'), play(i, 1, i, '', '2019-01-01T00:00:00Z')]), play(7, 2, 500, 'HR', '2022-01-01T00:00:00Z'), play(99, 1, 900, '', '2022-01-01T00:00:00Z'), play(1, 77, 900, '', '2022-01-01T00:00:00Z')]; // 99 is off the list, 77 is a map we know nothing about
  const { years, maps: used } = statsOf({ scores, maps, people: [...[1, 2, 3, 4, 5, 6].map(i => person(i, 'SE')), person(7, 'FI')] });
  assert.deepEqual(years.all.map(([y, k, best]) => [y, k, best.length]), [[2019, 12, 5], [2022, 1, 1]]);
  assert.deepEqual(years.all[0][2].map(s => s[4]), [60, 50, 40, 30, 20]);
  assert.deepEqual(years.FI, [[2022, 1, [[7, 'p7', 'FI', 2, 500, 'HR']]]]);
  assert.deepEqual(used, { 1: [10, 'One', 'Rain'], 2: [20, 'Two', 'Insane'] });
});

test('totals add up, and someone osu! says nothing about counts with their last saved day', async () => {
  const figures = (hits, playTime, plays) => ({ pp: 1, plays, playTime, hits }), people = [person(1, 'NO'), person(2, 'SE'), person(3, 'NO'), person(4, 'DK')];
  const now = new Map([[1, figures(1000, 60, 5)], [3, figures(10, null, 1)]]);
  assert.deepEqual(await totalsOf(people, now, {}), { all: [1010, 60, 6], NO: [1010, 60, 6] });
  const server = turso('schema.sql');
  await new Promise(r => server.listen(0, r));
  const env = { TURSO_URL: `http://localhost:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  try {
    const save = (day, list, x) => writeSnapshot(snapshotRows(list, x, day), env);
    await save('2026-12-01', [people[1]], new Map([[2, figures(100, 30, 2)]]));
    await save('2026-12-02', [people[1]], new Map([[2, figures(200, 40, 3)]]));
    await save('2026-12-03', [people[1]], new Map()); // no figures that day
    assert.deepEqual(await totalsOf(people, now, env), { all: [1210, 100, 9], NO: [1010, 60, 6], SE: [200, 40, 3] });
  } finally { server.close(); }
});

test('the saved file has what the page shows', async () => {
  const { totals, players, style, years, maps } = JSON.parse(await readFile(new URL('../site/data/stats.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys({ ...totals, ...players, ...style, ...years }).every(c => c === 'all' || Object.hasOwn(countries, c)));
  assert.ok(Object.values(totals).every(x => x.length === 3 && x.every(Number.isSafeInteger)));
  assert.ok(Object.values(style).every(x => x.length === 6 && x.every(p => p >= 0 && p <= 100)));
  for (const list of Object.values(years)) for (const [, count, best] of list) assert.ok(best.length && best.length <= count && best.every(s => maps[s[3]]));
});
