import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cupSlug, tournamentsPast } from '../site/events.js';
import { cup, splitName } from '../tools/cups.mjs';

const cups = JSON.parse(await readFile(new URL('../site/data/cups.json', import.meta.url), 'utf8'));

test('every finished cup on wyBin is saved, and its last match was won by the winner in events.js', () => {
  for (const t of tournamentsPast.filter(cupSlug)) {
    const c = cups[cupSlug(t)];
    assert.ok(c, `run "node tools/cups.mjs" to save ${t.name}`);
    const m = c.stages.at(-1).matches.at(-1), ids = list => list.map(p => p[0]).sort();
    assert.deepEqual(ids(c.sides[m.won === 1 ? m.a : m.b].players), ids(t.top[0].players ?? [t.top[0]]), t.name);
  }
});

test('the difficulty is the last bracket, also with brackets inside it or in the title', () => {
  assert.deepEqual(splitName('A - B [Rain]'), ['A - B', 'Rain']);
  assert.deepEqual(splitName('A - B [Long ver.] [Rain]'), ['A - B [Long ver.]', 'Rain']);
  assert.deepEqual(splitName('A - B [X\'s Insane [Edit]]'), ['A - B', 'X\'s Insane [Edit]']);
  assert.deepEqual(splitName('A - B'), ['A - B', '']);
});

test('keeps played matches and walkovers, names slots, and saves no Discord ids', () => {
  const p = id => ({ id, discordId: 'secret', user: { userOsu: { id: id * 10, username: `p${id}` } } });
  const m = (id, more) => ({ id, date: 0, time: `1${id}:00`, playerOne: p(1), playerTwo: p(2), assignedReferees: [{ discordId: 'secret' }], ...more });
  const map = (id, beatmapOrder) => ({ beatmapId: id, beatmapsetId: 1, beatmapOrder, name: `A - B [${id}]`, creator: 'x', starRating: 5, totalLength: 60 });
  const out = cup([{ name: 'Semi Finals', modBrackets: [{ name: 'Hard Rock', beatmaps: [map(8, 2), map(7, 1)] }, { name: 'Tiebreaker', beatmaps: [map(9, 1)] }], matches: [
    m(3, { opponentOneScore: 2, opponentTwoScore: 6, loserBracketMatch: true, multiplayerLink: 'javascript:alert(1)' }),
    m(1, { opponentOneScore: 0, opponentTwoScore: 0, opponentOneWbdWinner: true }),
    m(2, {}), m(4, { opponentOneScore: 6, opponentTwoScore: 0, softDeleted: true }),
  ] }]);
  const [g] = out.stages;
  assert.equal(g.name, 'Semifinals');
  assert.deepEqual(g.pool.map(x => [x.slot, x.map]), [['HR1', 7], ['HR2', 8], ['TB', 9]]);
  assert.deepEqual(g.matches, [{ a: 'p1', b: 'p2', won: 1, lobby: undefined }, { a: 'p1', b: 'p2', won: 2, score: [2, 6], lower: true, lobby: undefined }]);
  assert.ok(!JSON.stringify(out).includes('secret'));
});
