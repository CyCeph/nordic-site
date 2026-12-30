// What people played, as tools/played.mjs saves it: made-up plays in a stand-in database
import test from 'node:test';
import assert from 'node:assert/strict';
import { turso as send } from '../tools/snapshot.mjs';
import { savePlayed } from '../tools/played.mjs';
import { turso } from './turso.mjs';

const play = (uid, map, at, ...mods) => ({ user_id: uid, ended_at: `${at}Z`, beatmap: { id: map, total_length: 90 }, beatmapset: { id: map * 10, title: `It's "${map}"`, artist: 'あ', creator: 'm' }, mods: mods.map(acronym => ({ acronym })) });

for (const file of ['schema.sql', undefined]) test(`each play is saved once, ${file ? 'with the tables there' : 'and the tables are made when they are missing'}`, async () => {
  const server = file ? turso(file) : turso();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const env = { TURSO_URL: `http://127.0.0.1:${server.address().port}`, TURSO_WRITE_TOKEN: 'w' };
  const read = async sql => (await send([{ sql }], env))[0].response.result.rows.map(r => r.map(v => v.type === 'integer' ? +v.value : v.value));
  try {
    const day = [play(1, 5, '2027-01-02T10:00:00', 'HD', 'CL'), play(1, 5, '2027-01-02T10:03:00'), play(2, 6, '2027-01-02T10:00:00', 'DT')];
    assert.equal(await savePlayed(day, [], env), 3);
    await savePlayed([...day, play(1, 5, '2027-01-02T18:00:00')], [], env); // the next refresh sees the same ones again
    assert.deepEqual(await read('SELECT user_id, at, map, mods FROM played ORDER BY 1, 2'), [[1, '2027-01-02T10:00:00', 5, 'HD'], [1, '2027-01-02T10:03:00', 5, ''], [1, '2027-01-02T18:00:00', 5, ''], [2, '2027-01-02T10:00:00', 6, 'DT']]);
    assert.deepEqual(await read('SELECT * FROM played_maps ORDER BY map'), [[5, 50, `It's "5"`, 'あ', 'm', 90], [6, 60, `It's "6"`, 'あ', 'm', 90]]);
    await savePlayed([play(1, 7, '2027-01-03T10:00:00'), play(2, 7, '2027-01-03T10:00:00')], [2], env); // 2 asked us to leave their plays out
    assert.deepEqual(await read('SELECT user_id, count(*) FROM played GROUP BY 1'), [[1, 4]]);
    const many = Array.from({ length: 2500 }, (_, i) => play(3, i + 100, new Date(Date.UTC(2027, 1, 1) + i * 6e4).toISOString().slice(0, 19)));
    await savePlayed(many, [], env);
    assert.deepEqual(await read('SELECT count(*), count(DISTINCT map) FROM played WHERE user_id = 3'), [[2500, 2500]]);
    await savePlayed([], [], env);
    assert.equal(await savePlayed(day, [], {}), null); // no database set up
  } finally { server.close(); }
});
