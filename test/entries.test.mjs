import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { countries, cupSlug, tournamentsPast } from '../site/events.js';

const { list } = JSON.parse(await readFile(new URL('../site/data/entries.json', import.meta.url), 'utf8'));

test('other tournaments: newest first, each once, without our own cups, and only Nordic players', () => {
  assert.deepEqual(list.map(t => t.start), list.map(t => t.start).sort().reverse());
  assert.equal(new Set(list.map(t => t.slug)).size, list.length);
  const ours = new Set(tournamentsPast.map(cupSlug));
  for (const t of list) {
    assert.ok(!ours.has(t.slug), t.slug);
    assert.equal(new Set(t.nordic.map(p => p.id)).size, t.nordic.length, t.slug);
    for (const p of t.nordic) assert.ok([undefined, 1, 2, 3].includes(p.place) && Number.isSafeInteger(p.id) && p.name && Object.hasOwn(countries, p.flag), t.slug);
  }
});
