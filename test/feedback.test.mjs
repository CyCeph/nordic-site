import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import feedback, { LIMIT, LIMIT_ALL } from '../api/feedback.js';
import me from '../api/me.js';
import { query } from '../api/_events.js';
import { seal } from '../api/_session.js';
import { turso } from './turso.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const got = [];
let refuse = false;
const bot = createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  got.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
  res.writeHead(refuse ? 403 : 200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(refuse ? { code: 50007 } : { id: '55' }));
});
const db = turso(), site = createServer((req, res) => (req.url === '/api/me' ? me : feedback)(req, res));
let base;
test.before(async () => {
  Object.assign(process.env, { OSU_CLIENT_ID: '1', OSU_CLIENT_SECRET: 't', SESSION_SECRET: 'x'.repeat(32), EVENTS_TOKEN: 't', EVENTS_URL: await listen(db), DISCORD_URL: await listen(bot), DISCORD_BOT_TOKEN: 'hush', FEEDBACK_TO: '123456789012345678', SITE_URL: 'https://site.test' });
  base = await listen(site);
});
test.after(() => { db.close(); bot.close(); site.close(); });
test.beforeEach(async () => { got.length = 0; refuse = false; await query([['DELETE FROM feedback']]); });

const user = id => `session=${seal({ id, name: `p${id}`, country: 'US', listed: true }, 60)}`;
const post = async (cookie, body, type = 'application/json') => { const r = await fetch(`${base}/api/feedback`, { method: 'POST', headers: { cookie, 'Content-Type': type }, body: JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
const hello = { kind: 'bug', text: 'Hello', page: 'player/12' };

test('a message arrives as a DM from the bot, with who sent it and from where', async () => {
  assert.equal((await post(user(7), { ...hello, text: ' One\r\n\n\n\nTwo\u0007 [a](https://evil.test) @everyone ' })).status, 200);
  assert.deepEqual(got.map(g => [g.url, g.auth]), [['/api/v10/users/@me/channels', 'Bot hush'], ['/api/v10/channels/55/messages', 'Bot hush']]);
  assert.equal(got[0].body.recipient_id, '123456789012345678');
  const [e] = got[1].body.embeds;
  assert.deepEqual([e.title, e.author.name, e.author.url, e.fields[0].name, e.fields[0].value], ['Bug', 'p7', 'https://osu.ppy.sh/users/7', 'Page they had open before writing', 'https://site.test/#/player/12']);
  assert.equal(e.description, 'One\n\nTwo \\[a](https://evil.test) @everyone');
  assert.deepEqual(got[1].body.allowed_mentions, { parse: [] });
});

test('needs a sign-in, JSON, a known kind and a message of a fair length', async () => {
  assert.equal((await post('', hello)).status, 401);
  assert.equal((await post(user(7), hello, 'text/plain')).status, 415);
  for (const bad of [{ kind: 'constructor' }, { text: ' \n ' }, { text: 5 }, { text: 'y'.repeat(1001) }]) assert.equal((await post(user(7), { ...hello, ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
  assert.equal((await fetch(`${base}/api/feedback`)).status, 405);
  assert.equal(got.length, 0);
  await post(user(7), { ...hello, page: '](https://evil.test' });
  assert.equal(got[1].body.embeds[0].fields, undefined); // an odd page is left out
});

test('only a few a day, also when sent at the same time', async () => {
  const all = await Promise.all(Array.from({ length: LIMIT + 3 }, () => post(user(7), hello)));
  assert.equal(all.filter(r => r.status === 200).length, LIMIT);
  assert.equal(all.filter(r => r.status === 429).length, 3);
  assert.equal((await post(user(8), hello)).status, 200);
  await query([["UPDATE feedback SET sent_at = '2026-01-01T00:00:00.000Z'"]]);
  assert.equal((await post(user(7), hello)).status, 200); // a day later
  await query(Array.from({ length: LIMIT_ALL }, (_, i) => ['INSERT INTO feedback VALUES (?, ?)', 100 + i, new Date().toISOString()]));
  assert.equal((await post(user(9), hello)).status, 429);
});

test('many accounts together still can’t send more than the daily cap', async () => {
  const all = await Promise.all(Array.from({ length: LIMIT_ALL + 8 }, (_, i) => post(user(200 + i), hello)));
  assert.equal(all.filter(r => r.status === 200).length, LIMIT_ALL);
  assert.equal(got.filter(g => g.url.endsWith('/messages')).length, LIMIT_ALL);
});

test('someone blocked sends nothing and uses up nobody else’s messages', async () => {
  const block = value => query([["INSERT INTO settings VALUES ('block:7', ?, 1, '') ON CONFLICT (key) DO UPDATE SET value = excluded.value", value]]);
  await query(Array.from({ length: LIMIT_ALL }, () => ['INSERT INTO feedback VALUES (7, ?)', new Date().toISOString()]));
  assert.equal((await post(user(8), hello)).status, 429);
  await block('p7');
  assert.equal((await post(user(7), hello)).status, 403);
  assert.equal(got.length, 0);
  assert.equal((await post(user(8), hello)).status, 200);
  await block('');
  assert.equal((await post(user(7), hello)).status, 200);
});

test('a DM that fails says so, does not count, and never shows the token', async t => {
  const logged = t.mock.method(console, 'error', () => {});
  refuse = true;
  for (let i = 0; i <= LIMIT; i++) { const r = await post(user(7), hello); assert.equal(r.status, 502); assert.doesNotMatch(JSON.stringify(r), /hush/); }
  assert.match(logged.mock.calls[0].arguments.join(' '), /403, code 50007/);
  assert.ok(logged.mock.calls.every(c => !/hush/.test(c.arguments.join(' '))));
  refuse = false;
  assert.equal((await post(user(7), hello)).status, 200);
});

test('off until the bot and the owner are set', async () => {
  const flag = async () => (await (await fetch(`${base}/api/me`)).json()).feedback;
  assert.equal(await flag(), true);
  process.env.FEEDBACK_TO = 'CyCeph';
  assert.equal(await flag(), false);
  assert.equal((await post(user(7), hello)).status, 503);
  process.env.FEEDBACK_TO = '123456789012345678';
});
