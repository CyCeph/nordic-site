import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import admin from '../api/admin.js';
import site from '../api/site.js';
import { seal } from '../api/_session.js';
import { linksNow } from '../site/links.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const osu = createServer((req, res) => res.end(JSON.stringify(req.url === '/oauth/token' ? { access_token: 't' } : { id: 11, username: 'Eleven' })));
const db = turso(), server = createServer((req, res) => (req.url === '/site' ? site : admin)(req, res));
let base;
test.before(async () => { Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db), OSU_URL: await listen(osu) }); base = await listen(server); });
test.after(() => { db.close(); osu.close(); server.close(); });

const owner = 4586304;
const post = async (id, body) => { const r = await fetch(base, { method: 'POST', headers: { ...id && { cookie: `session=${seal({ id, name: `p${id}`, country: 'NO' }, 60)}` }, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const now = async () => linksNow((await (await fetch(`${base}/site`)).json()).links);
const one = { do: 'link', name: 'New tool', url: 'https://example.com/a', about: 'Does things', group: 'maps', more: '' };

test('the list it came with is whole, and each heading is in one piece', () => {
  const all = linksNow(null), heads = all.map(l => l.group).filter((g, i, a) => g !== a[i - 1]);
  assert.equal(heads.length, new Set(heads).size);
  for (const l of all) { assert.ok(l.name && (l.url || l.more.length), l.name); for (const url of [l.url, ...l.more.map(x => x[1])].filter(Boolean)) assert.equal(new URL(url).protocol, 'https:', l.name); }
});

test('only admins change links', async () => {
  const all = [one, { do: 'movelink', id: 1, by: 1 }, { do: 'unlink', id: 1 }], before = await now();
  for (const b of all) assert.equal((await post(0, b)).status, 401);
  for (const role of [null, 'bounty manager', 'moderator', 'organizer']) { if (role) await post(owner, { do: 'role', who: 'Eleven', role }); for (const b of all) assert.equal((await post(11, b)).status, 403, `${role} ${b.do}`); }
  assert.deepEqual(await now(), before);
  await post(owner, { do: 'role', who: 'Eleven', role: 'admin' });
  assert.equal((await post(11, { do: 'movelink', id: 1, by: 1 })).status, 200);
  assert.deepEqual((await now()).slice(0, 2).map(l => l.id), [2, 1]);
  await post(11, { do: 'movelink', id: 1, by: -1 });
  assert.deepEqual(await now(), before);
});

test('a link is added last under its heading, changed, moved and removed', async () => {
  const before = await now(), names = async group => (await now()).filter(l => l.group === group).map(l => l.name);
  assert.equal((await post(owner, { ...one, more: 'Sheet https://example.com/s\n\n Old version  https://example.com/o ' })).did, 'New tool is on the list.');
  const l = (await now()).find(l => l.name === 'New tool');
  assert.deepEqual({ ...l, id: 0 }, { id: 0, group: 'Maps', name: 'New tool', url: one.url, about: one.about, more: [['Sheet', 'https://example.com/s'], ['Old version', 'https://example.com/o']] });
  assert.equal((await names('Maps')).at(-1), 'New tool');
  await post(owner, { do: 'movelink', id: l.id, by: -1 });
  assert.equal((await names('Maps')).at(-2), 'New tool');
  await post(owner, { ...one, id: l.id, name: 'Newer' }); // stays where it is
  assert.equal((await names('Maps')).at(-2), 'Newer');
  await post(owner, { ...one, id: l.id, group: 'Skins' });
  assert.deepEqual([(await now()).at(-1).group, await names('Skins')], ['Skins', ['New tool']]);
  assert.equal((await post(owner, { do: 'movelink', id: l.id, by: -1 })).status, 400); // not out of its heading
  await post(owner, { do: 'unlink', id: l.id });
  assert.deepEqual(await now(), before);
  for (const b of [{ ...one, id: l.id }, { do: 'unlink', id: l.id }, { do: 'movelink', id: l.id, by: 1 }, { do: 'unlink' }]) assert.equal((await post(owner, b)).status, 404);
});

test('what can’t be a link is refused', async () => {
  const before = await now();
  for (const bad of [{ name: '' }, { name: 'x'.repeat(61) }, { url: '' }, { url: 'javascript:alert(1)' }, { url: 'http://example.com' }, { about: 'x'.repeat(121) }, { group: ' ' }, { group: 'x'.repeat(41) }, { more: 'https://example.com' }, { more: 'Sheet javascript:alert(1)' }, { more: 'A https://a.b\n'.repeat(5) }, { more: {} , url: '' }])
    assert.equal((await post(owner, { ...one, ...bad })).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual(await now(), before);
});
