// The titles, texts and pictures that Discord shows for a link
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import page, { fill, pictureOf } from '../api/page.js';
import { about } from '../api/_about.js';
import { draw } from '../api/_card.js';
import { tournamentsPast, cupSlug } from '../site/events.js';

const data = name => JSON.parse(readFileSync(new URL(`../site/data/${name}.json`, import.meta.url)));
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const server = createServer(page);
let base;
test.before(() => new Promise(r => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => server.close());

test('a player, also one further down, a map, a weekly map, a cup and a comparison each get their own', async () => {
  const [p, r] = data('nordic').players, low = data('players').players.at(-1), [id, m] = Object.entries(data('best').maps)[0], w = Object.values(data('weekly').weeks).at(-1).picks[0].map;
  assert.equal((await about(`/player/${p.id}`)).title, p.name);
  assert.match((await about(`/player/${p.id}`)).text, /^#1 in the Nordics, #1 in \w+\. \d+ \d{3} pp, \d+\.\d\d% accuracy\.$/);
  assert.equal((await about(`/player/${low[0]}`)).title, low[1]);
  assert.equal((await about(`/map/${id}`)).title, `${m.artist} – ${m.title}`);
  assert.ok(await about(`/map/${w}`));
  assert.match((await about('/cup/ndcc')).text, /Won by/);
  assert.match((await about('/bounties/3')).alt, /Won by Veeti\.$/);
  assert.match((await about('/bounties/19')).alt, /Won by Phob and Kyako\.$/); // two winners
  assert.equal((await about(`/compare/${p.id}/${r.id}`)).title, `${p.name} vs ${r.name}`);
  assert.equal(await about(`/compare/${p.id}/${p.id}`), null);
  assert.equal((await about('/events/votes')).title, 'Top players by vote'); // no vote is open in the tests
});
test('what isn’t there gives a 404, still with the site', async () => {
  for (const path of ['/player/1', '/player', '/map/x', '/map/__proto__', '/cup/nope', '/nope', '/constructor', '/compare/1/2', '/player/0012863098', '/player/1e3', '/bounties/999', '/bounties/x']) {
    const r = await fetch(base + path);
    assert.equal(r.status, 404, path);
    assert.match(await r.text(), /src="\/app\.js"/);
  }
});
test('names can’t break out of the page', () => {
  const out = fill(html, '/player/1', { title: '"><script>$&</script>', text: 'a "b" $1', image: 'https://a.ppy.sh/1' });
  assert.ok(!out.includes('<script>$&'));
  assert.ok(out.includes('<meta property="og:title" content="&quot;&gt;&lt;script&gt;$&amp;&lt;/script&gt;">'));
  assert.ok(out.includes('<meta property="og:description" content="a &quot;b&quot; $1">'));
});
test('the page’s own files are asked for from the top, so they load under /player/ too', () => {
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.match(url, /^(\/|#|https:)/, url);
});

// ---------- the pictures
const q = s => new URLSearchParams(s), png = b => b.subarray(1, 4).toString() === 'PNG' && [b.readUInt32BE(16), b.readUInt32BE(20)].join('x') === '1200x630';
// osu! is never asked in the tests: every picture from there fails, or is what `osu` says
let osu = async () => { throw new Error('offline'); };
const real = globalThis.fetch;
test.before(() => { globalThis.fetch = (url, ...rest) => /^https:\/\/(a|assets)\.ppy\.sh\//.test(url) ? osu(url) : String(url).startsWith('http://127.0.0.1') ? real(url, ...rest) : assert.fail(`asked ${url}`); });
test.after(() => { globalThis.fetch = real; });

test('each way to sort the leaderboard has its own embed, for every country too', async () => {
  const seen = new Set();
  for (const by of ['pp', 'gains', 'best', 'firsts', 'score', 'plays']) for (const c of ['', 'NO', 'SE', 'FI', 'DK', 'IS', 'FO', 'GL', 'AX', 'SJ', 'BV', 'top100']) {
    const { title, text, card } = await about('/leaderboard', q({ by, country: c }));
    seen.add(title);
    assert.ok(text.endsWith('.') && !/undefined|NaN/.test(title + text + JSON.stringify(card)), `${by} ${c}`);
    if (card) assert.ok(card.rows.length <= 5 && card.rows.every(r => c === '' || c === 'top100' || r.country === c), `${by} ${c}`);
  }
  assert.equal(seen.size, 6 * 11); // the old Top 100 links are about the whole leaderboard
  const versus = (await about('/countries')).card.rows;
  assert.ok(versus.length === 5 && new Set(versus.map(r => r.country)).size === 5 && versus.every(r => /^[\d\s\u2060\u00a0\u202f]+$/.test(r.value)), JSON.stringify(versus));
  assert.equal((await about('/leaderboard', q({ by: 'gains' }))).title, 'Most pp gained');
  assert.equal((await about('/leaderboard', q({ by: 'constructor', country: '__proto__' }))).title, 'Top Nordic players');
});
test('a picture is a PNG of the right size, also without anything from osu!, and then it isn’t kept', async () => {
  const [p, r] = data('nordic').players, [id] = Object.keys(data('best').maps);
  for (const path of ['/leaderboard', `/player/${p.id}`, `/compare/${p.id}/${r.id}`, `/map/${id}`, '/challenges', '/bounties', '/bounties/completed', '/bounties/stats', '/bounties/1', '/bounties/3', '/bounties/19', ...tournamentsPast.map(cupSlug).filter(Boolean).map(s => `/cup/${s}`)]) {
    const out = await draw((await about(path)).card);
    assert.ok(png(out.png) && !out.whole, path);
  }
  assert.ok(png((await draw((await about('/countries')).card)).png)); // only flags
  assert.ok(png((await draw({ kind: 'vote', title: 'Vote for the top 10 Nordic players of 2026', sub: 'Open until Sunday 10 January' })).png));
});
test('a broken picture from osu! doesn’t take the embed with it', async () => {
  osu = async () => new Response('<html>not a picture</html>', { headers: { 'Content-Type': 'image/png' } });
  const out = await draw((await about('/leaderboard')).card);
  assert.ok(png(out.png) && !out.whole);
  osu = async () => { throw new Error('offline'); };
});
test('the page points at its picture, and only that address is drawn', async () => {
  const path = `/player/${data('nordic').players[0].id}`, page = await (await real(base + path)).text();
  const url = page.match(/property="og:image" content="https:\/\/ctbnordic\.com([^"]+)"/)[1];
  assert.equal(url, pictureOf(path, q(), (await about(path)).card));
  const r = await real(base + url);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.ok(png(Buffer.from(await r.arrayBuffer())));
  for (const other of [`/embed${path}.png`, `/embed${path}.png?v=old`, `${url}&x=1`, url.replace('.png', '/more.png')]) {
    const r = await real(base + other, { redirect: 'manual' });
    assert.deepEqual([r.status, r.headers.get('location')], [302, url], other);
  }
  for (const none of ['/embed/feed.png', '/embed/nope.png', '/embed/player/1.png']) assert.equal((await real(base + none, { redirect: 'manual' })).headers.get('location'), '/img/share.png?2', none);
  const sorted = (await (await real(`${base}/leaderboard?country=NO&by=gains&x=1`)).text());
  assert.match(sorted, /og:url" content="https:\/\/ctbnordic\.com\/leaderboard\?by=gains&amp;country=NO"/);
  assert.match(sorted, /og:image" content="https:\/\/ctbnordic\.com\/embed\/leaderboard\.png\?by=gains&amp;country=NO&amp;v=[\w-]{10}"/);
});

// ---------- the plays for one page, in place of the two big files
test('a map gets everyone’s plays on it, and Best play the highest of each player', async () => {
  const best = data('best'), plays = data('plays'), all = [...best.scores, ...plays.scores], get = async path => { const r = await real(base + path); return [r.status, await r.json()]; };
  const count = Map.groupBy(all, s => s[1]), id = [...count].sort((a, b) => b[1].length - a[1].length)[0][0];
  const [status, x] = await get(`/embed/map/${id}.json`);
  assert.equal(status, 200);
  assert.deepEqual([x.id, x.map, x.scores.length], [id, best.maps[id] ?? plays.maps[id], count.get(id).length]);
  assert.ok(Object.keys(x.stars).every(k => k.startsWith(`${id}:`)));
  assert.deepEqual(await get('/embed/map/1.json'), [200, { id: 1, map: null, scores: [], stars: {} }]);
  for (const f of [best, plays]) {
    const uid = f.scores[0][0], [, mine] = await get(`/embed/player/${uid}.json`), ids = [...new Set(mine.scores.map(s => `${s[1]}`))];
    assert.deepEqual([mine.id, mine.scores], [uid, f.scores.filter(s => s[0] === uid)]);
    assert.deepEqual(mine.maps, Object.fromEntries(ids.map(m => [m, best.maps[m] ?? plays.maps[m]])));
    assert.ok(Object.keys(mine.stars).every(k => ids.includes(k.split(':')[0])));
  }
  assert.deepEqual(await get('/embed/player/1.json'), [200, { id: 1, scores: [], maps: {}, stars: {} }]);
  const [, { plays: top }] = await get('/embed/best.json');
  assert.equal(top.length, new Set(all.map(s => s[0])).size);
  for (const [uid, map, pp, , title] of top.slice(0, 50)) { assert.equal(pp, Math.max(...all.filter(s => s[0] === uid).map(s => s[2]))); assert.equal(title, (best.maps[map] ?? plays.maps[map]).title); }
  // Countries counts the clears since the dump the way Challenges does, from every top play
  const [, fresh] = await get('/embed/cleared.json'), land = new Map([...data('players').players.map(p => [p[0], p[2]]), ...data('nordic').players.map(p => [p.id, p.country])]);
  for (const m of data('completion').left) assert.deepEqual(new Set(fresh[m.map]), new Set(best.scores.filter(s => s[1] === m.map && !s[6].includes('NF')).map(s => land.get(s[0])).filter(Boolean)), `${m.map}`);
  for (const none of ['/embed/map/x.json', '/embed/player/x.json', '/embed/map/__proto__.json', '/embed/plays.json']) assert.equal((await get(none))[0], 404, none);
});
test('Events has no other pages than its own, and the sitemap only lists what is there', async () => {
  assert.equal(await about('/events/nope'), null);
  assert.equal(await about('/events/constructor'), null);
  for (const path of ['/events', '/events/votes', '/events/speedmapping', '/admin/events']) assert.ok(await about(path), path);
  const listed = [...readFileSync(new URL('../site/sitemap.xml', import.meta.url), 'utf8').matchAll(/<loc>https:\/\/ctbnordic\.com([^<]+)/g)].map(m => new URL(m[1], 'http://x'));
  assert.ok(listed.length > 10);
  for (const u of listed) assert.ok(u.pathname === '/' || await about(u.pathname, u.searchParams), u.href);
});
