// The titles, texts and pictures that Discord shows for a link
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import page, { about, fill } from '../api/page.js';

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
  assert.equal((await about(`/compare/${p.id}/${r.id}`)).title, `${p.name} vs ${r.name}`);
  assert.deepEqual(await about('/events/votes'), { title: 'Events' });
});
test('what isn’t there gives a 404, still with the site', async () => {
  for (const path of ['/player/1', '/player', '/map/x', '/map/__proto__', '/cup/nope', '/nope', '/constructor', '/compare/1/2']) {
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
  assert.ok(out.includes('<meta name="twitter:card" content="summary">') && !out.includes('og:image:width'));
});
test('the page’s own files are asked for from the top, so they load under /player/ too', () => {
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.match(url, /^(\/|#|https:)/, url);
});
