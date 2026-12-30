import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { due, rankedPosts, reminderPost, send, weeklyPost } from '../tools/discord.mjs';
import { lastDay } from '../site/events.js';
import { isoWeek } from '../tools/update.mjs';

const map = (title, more) => ({ set: 1, title, artist: 'A', diff: 'Rain', mapper: 'M_m', sr: 4.4, len: 125, bpm: 200, ...more });
const weeks = {
  '2026-W52': { picks: [{ level: 'easy', map: 1 }, { level: 'hard', map: 2 }], maps: { 1: map('One'), 2: map('Two') }, scores: [
    [10, 1, 100.4, 99, 1, 0, '', '2026-12-22T10:00', 'S'], [11, 1, 200, 99, 1, 0, '', '2026-12-22T10:00', 'S'], [99, 1, 300, 99, 1, 0, '', '2026-12-22T10:00', 'S'],
    [12, 9, 50, 99, 1, 0, '', '2026-12-22T10:00', 'S']] },
  '2026-W53': { picks: [{ level: 'easy', map: 3 }, { level: 'medium', map: 4 }], maps: { 3: map('Himegoto*Crisisters'), 4: map('Four') }, scores: [] },
};
const who = new Map([[10, { name: 'CyCeph' }], [11, { name: '[ Mack ]' }], [12, { name: 'x_x' }]]);
const vote = { year: 2026, closes: '2027-01-10T22:59:00.000Z', votes: 4 };
const all = { weeks, swaps: {}, who, ballot: { now: null, done: [] }, ranked: [] }, open = { ...all, ballot: { now: vote, done: [] } };
const out = (posted, data, at) => due(posted, data, new Date(at)).map(([change]) => change);

test('the weekly maps go out once, on Monday or Tuesday, in the daytime', () => {
  assert.deepEqual(out({}, all, '2026-12-28T05:17Z'), [{ week: '2026-W53' }]);
  assert.deepEqual(out({ week: '2026-W52' }, all, '2026-12-29T12:00Z'), [{ week: '2026-W53' }]);
  assert.deepEqual(out({ week: '2026-W53' }, all, '2026-12-28T12:00Z'), []);
  for (const at of ['2026-12-28T03:48Z', '2026-12-28T22:17Z', '2026-12-30T12:00Z', '2026-12-26T12:00Z']) assert.deepEqual(out({}, all, at), [], at);
  assert.deepEqual(out({}, all, '2027-01-04T12:00Z'), []); // no maps picked for that week yet
});

test('the reminder goes out once in the last three days, and again if the closing time moves', () => {
  assert.deepEqual(out({}, open, '2027-01-07T17:00Z'), []);
  assert.deepEqual(out({}, open, '2027-01-08T05:30Z'), [{ reminded: vote.closes }]);
  assert.deepEqual(out({ reminded: vote.closes }, open, '2027-01-09T12:00Z'), []);
  assert.deepEqual(out({ reminded: '2027-01-09T22:59:00.000Z' }, open, '2027-01-09T12:00Z'), [{ reminded: vote.closes }]);
});

test('the results of the vote are never posted', () => {
  const closed = { ...all, weeks: {}, ballot: { now: null, done: [{ year: 2026, votes: 4, top: [[1, 10, 'CyCeph', 40]], best: [] }] } };
  for (const posted of [{}, { reminded: vote.closes }]) for (const at of ['2027-01-11T05:17Z', '2027-01-12T12:00Z', '2027-01-20T12:00Z']) assert.deepEqual(out(posted, closed, at), []);
});

test('the weekly post lists the maps, swapped ones too, and who passed last week', () => {
  const p = weeklyPost(weeks, '2026-W53', { '2026-W53': { medium: { map: 7, info: map('Swapped') } } }, who);
  assert.match(p.content, /^## Maps of week 53\nPass them without NoFail by Sunday 3 January to get on /);
  assert.deepEqual(p.embeds.map(e => e.title), ['A - Himegoto\\*Crisisters \\[Rain\\]', 'A - Swapped \\[Rain\\]', 'Who passed last week’s maps']);
  assert.deepEqual([p.embeds[1].url, p.embeds[0].description], ['https://osu.ppy.sh/b/7', '4.40★, 2:05, 200 BPM, mapped by M\\_m']);
  assert.equal(p.embeds[2].description, 'One: **\\[ Mack \\]** (200 pp), **CyCeph** (100 pp)\nTwo: nobody!'); // most pp first, nobody we don't know, only that week's maps
  assert.equal(weeklyPost({ '2026-W53': weeks['2026-W53'] }, '2026-W53', {}, who).embeds.length, 2);
  const none = { ...weeks, '2026-W52': { ...weeks['2026-W52'], scores: [] } };
  assert.equal(weeklyPost(none, '2026-W53', {}, who).embeds.length, 2); // no box when nobody passed any of them
});

test('the last day is the Sunday of that week, also around New Year', () => {
  assert.deepEqual(['2026-W01', '2026-W53', '2027-W01', '2027-W52', '2028-W09'].map(lastDay), ['Sunday 4 January', 'Sunday 3 January', 'Sunday 10 January', 'Sunday 2 January', 'Sunday 5 March']);
  for (let t = Date.UTC(2026, 0, 4); t < Date.UTC(2040, 0, 1); t += 7 * 864e5) { // every Sunday
    const d = new Date(t);
    assert.equal(lastDay(isoWeek(d)), `Sunday ${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}`);
  }
});

const set = (id, day, more) => ({ set: id, artist: 'A', title: `T*${id}`, mapper: 'm_m', date: `2026-12-${day}T10:00:00Z`, maps: [[id * 10, 'Cup', 1.5, 26], [id * 10 + 1, '[x]', 5.234, null]], ...more });
test('ranked maps go out once each, oldest first, and none of the old ones when it is switched on', () => {
  const data = { ...all, ranked: [set(3, 25), set(2, 24), set(1, 23)] }, at = new Date('2026-12-26T12:00Z');
  assert.deepEqual(due({}, data, at), [[{ ranked: '2026-12-25T10:00:00Z' }, null, 'DISCORD_WEBHOOK_RANKED']]);
  const [[change, post, to], ...rest] = due({ ranked: '2026-12-23T10:00:00Z' }, data, at);
  assert.deepEqual([change, to, rest], [{ ranked: '2026-12-25T10:00:00Z' }, 'DISCORD_WEBHOOK_RANKED', []]);
  assert.deepEqual(post.embeds.map(e => e.title), ['A - T\\*2', 'A - T\\*3']);
  assert.match(post.content, /^## 2 new ranked maps\n/);
  assert.equal(post.embeds[0].description, 'Mapped by m\\_m\n\n[Cup](https://osu.ppy.sh/b/20) 1.50★, 26 pp\n[\\[x\\]](https://osu.ppy.sh/b/21) 5.23★');
  assert.deepEqual(due(change, data, at), []);
  assert.deepEqual(due({ ranked: '2026-12-23T10:00:00Z' }, data, new Date('2026-12-26T02:48Z')), []); // waits until morning
});

test('many ranked maps are split the way Discord allows', () => {
  const sets = Array.from({ length: 23 }, (_, i) => set(i + 1, 20)), long = sets.map(s => ({ ...s, maps: Array.from({ length: 12 }, (_, i) => [i, 'x'.repeat(60), 3, 100]) }));
  assert.deepEqual(rankedPosts(sets).map(([, p]) => p.embeds.length), [10, 10, 3]);
  for (const [, p] of rankedPosts(long)) assert.ok(p.embeds.length <= 10 && p.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0) <= 6000);
  assert.equal(rankedPosts(long).flatMap(([, p]) => p.embeds).length, 23);
  assert.deepEqual(rankedPosts([]), []);
});

test('nothing pings anyone', () => {
  for (const p of [weeklyPost(weeks, '2026-W53', {}, who), reminderPost(vote), rankedPosts([set(1, 20)])[0][1]]) assert.deepEqual(p.allowed_mentions, { parse: [] });
  assert.match(reminderPost(vote).content, /<t:1799621940:F>.*4 people have voted/);
  assert.match(reminderPost({ ...vote, votes: 1 }).content, /1 person has voted/);
});

test('it sends JSON, and says so when Discord turns it down', async () => {
  let got, status = 200;
  const s = createServer(async (req, res) => { let raw = ''; for await (const c of req) raw += c; got = [req.method, req.url, JSON.parse(raw)]; res.writeHead(status); res.end('{}'); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const hook = `http://127.0.0.1:${s.address().port}/hook`;
  await send(hook, { content: 'hi' });
  assert.deepEqual(got, ['POST', '/hook?wait=true', { content: 'hi' }]);
  status = 429;
  await assert.rejects(send(hook, { content: 'hi' }), /429/);
  s.close();
});
