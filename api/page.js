// Every page except the home page: site/index.html, with the title, text and picture that Discord and search engines show for that address.
// vercel.json sends /player/123, /feed and so on here. The page itself is drawn in the browser (site/app.js), the same for all of them.
import { readFile } from 'node:fs/promises';
import { countries, cupSlug, tournamentsPast } from '../site/events.js';

const SITE = 'https://ctbnordic.com';
const read = name => readFile(new URL(`../site/${name}`, import.meta.url), 'utf8');
const kept = {}; // a file is read once per server; a data refresh starts new ones
const load = name => kept[name] ??= read(`data/${name}.json`).then(JSON.parse).catch(e => { delete kept[name]; throw e; });

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = x => Math.round(x).toLocaleString('en-US').replace(/,/g, ' ');
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function player(id) {
  const p = (await load('nordic')).players.find(p => p.id === +id);
  if (p) return p;
  const x = (await load('players')).players.find(x => x[0] === +id); // the order of the fields: pack in tools/update.mjs
  return x && { id: x[0], name: x[1], country: x[2], rank: x[3], nordic: x[4], pp: x[5], acc: x[6] };
}
async function map(id) {
  for (const w of Object.values((await load('weekly')).weeks)) if (w.maps[id]) return w.maps[id];
  for (const name of ['best', 'plays']) { const m = (await load(name)).maps[id]; if (m) return m; }
}
const TITLES = { leaderboard: 'Nordic leaderboard', challenges: 'Challenges', feed: 'Feed', community: 'Feed', events: 'Events', tournaments: 'Tournaments', discords: 'Discords', feedback: 'Feedback', admin: 'Admin' };

// What to show for an address: { title, text, image, wide }, only { title } for the site's own text and picture, or null when there's no such page
export async function about(path) {
  const [name, a, b] = path.split('/').filter(Boolean);
  if (name === 'player') {
    const p = await player(a);
    const ranks = p && [p.nordic && `#${n(p.nordic)} in the Nordics`, p.rank && `#${n(p.rank)} in ${countries[p.country]}`].filter(Boolean).join(', ');
    return p ? { title: p.name, text: `${ranks ? `${ranks}. ` : ''}${n(p.pp)} pp, ${p.acc.toFixed(2)}% accuracy.`, image: `https://a.ppy.sh/${p.id}` } : null;
  }
  if (name === 'compare') {
    const [p, r] = [await player(a), await player(b)];
    return p && r ? { title: `${p.name} vs ${r.name}`, text: `${n(p.pp)} pp against ${n(r.pp)} pp. See the maps they share.` } : null;
  }
  if (name === 'map') {
    const m = /^\d+$/.test(a) ? await map(a) : null;
    return m ? { title: `${m.artist} – ${m.title}`, text: `${m.sr.toFixed(2)}★ ${m.diff}, ${clock(m.len)}, ${m.bpm} BPM, mapset by ${m.mapper}. See which Nordic players have it.`, image: `https://assets.ppy.sh/beatmaps/${+m.set}/covers/cover.jpg`, wide: true } : null;
  }
  if (name === 'cup') {
    const t = tournamentsPast.find(t => a && cupSlug(t) === a);
    return t ? { title: t.name, text: `${t.year}. Won by ${(t.top[0].players ?? [t.top[0]]).map(u => u[1]).join(', ')}. See the mappools and results.` } : null;
  }
  return Object.hasOwn(TITLES, name) ? { title: TITLES[name] } : null;
}

export const fill = (html, path, { title, text, image, wide }) => {
  const put = (attr, value) => { html = html.replace(new RegExp(`(<meta ${attr} content=")[^"]*`), (_, start) => start + esc(value)); };
  html = html.replace(/<title>[^<]*/, () => `<title>${esc(title)} · Nordic Catch`);
  put('property="og:title"', title);
  put('property="og:url"', SITE + path);
  if (text) { put('name="description"', text); put('property="og:description"', text); }
  if (image) {
    put('property="og:image"', image); put('property="og:image:alt"', '');
    html = html.replace(/<meta property="og:image:(width|height)"[^>]*>\n?/g, '');
    if (!wide) put('name="twitter:card"', 'summary'); // a small square beside the text
  }
  return html;
};

export default async function handler(req, res) {
  const path = new URL(req.url, 'http://x').pathname;
  let html = await read('index.html'), found = {};
  try {
    found = await about(path);
    if (found) html = fill(html, path, found);
  } catch (e) { console.error('No preview for', path, e); } // the page itself still works
  // Vercel keeps this until the next deployment, and every data refresh is one
  res.writeHead(found ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600' });
  res.end(html);
}
