// Every page except the home page: site/index.html, with the title, text and picture that Discord and search engines show for that address (api/_about.js).
// vercel.json sends /player/123, /feed and so on here. The page itself is drawn in the browser (site/app.js), the same for all of them.
// The pictures come from here too, like /embed/player/123.png?v=…: Vercel's free plan takes 12 functions, and that's how many there are.
import { createHash } from 'node:crypto';
import { about, bestPlays, mapPlays, newClears, plainPath, playerPlays, read } from './_about.js';

const SITE = 'https://ctbnordic.com', DEFAULT = '/img/share.png?2';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// v changes with what is in the picture, so Discord asks for a new one when there is something new, and keeps the old one otherwise
const LOOK = 2; // one up when the design changes
export function pictureOf(path, q, card) {
  const [plain, keep] = plainPath(path, q);
  keep.set('v', createHash('sha256').update(JSON.stringify([LOOK, card])).digest('base64url').slice(0, 10));
  return `/embed${plain}.png?${keep}`;
}

export const fill = (html, path, { title, text, alt = text, image }) => { // path: with what it is sorted by, if anything
  const put = (attr, value) => { html = html.replace(new RegExp(`(<meta ${attr} content=")[^"]*`), (_, start) => start + esc(value)); };
  html = html.replace(/<title>[^<]*/, () => `<title>${esc(title)} · Nordic Catch`);
  put('property="og:title"', title);
  put('property="og:url"', SITE + path);
  if (text) { put('name="description"', alt); put('property="og:description"', text); }
  if (image) { put('property="og:image"', SITE + image); put('property="og:image:alt"', `${title}. ${alt}`); }
  return html;
};

async function picture(url, path, q, res) {
  const go = (to, seconds) => { res.writeHead(302, { Location: to, 'Cache-Control': `public, max-age=0, s-maxage=${seconds}` }); res.end(); };
  try {
    const card = (await about(path, q))?.card;
    if (!card) return go(DEFAULT, 600);
    const now = pictureOf(path, q, card);
    if (now !== url) return go(now, 60); // an older one, or made up: only today's is ever drawn
    const { png, whole } = await (await import('./_card.js')).draw(card);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': whole ? 'public, max-age=86400, s-maxage=604800' : 'public, max-age=60, s-maxage=60' });
    res.end(png);
  } catch (e) {
    console.error('No picture for', path, e);
    go(DEFAULT, 60);
  }
}

// /embed/map/123.json, /embed/player/123.json, /embed/best.json and /embed/cleared.json: the few plays a page shows, instead of all of them (need() in site/app.js). Kept until the next deployment, like the pictures
async function plays(path, res) {
  const [, kind, id] = path.match(/^\/(map|player)\/([1-9]\d{0,9})$/) ?? [];
  let status = 200, body = {};
  try { if (id) body = await (kind === 'map' ? mapPlays : playerPlays)(id); else if (path === '/best') body = await bestPlays(); else if (path === '/cleared') body = await newClears(); else status = 404; } catch (e) { status = 500; console.error('No plays for', path, e); }
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=0, s-maxage=86400' : 'no-store' });
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  const { pathname, searchParams: q } = new URL(req.url, 'http://x');
  if (/^\/embed\/.+\.json$/.test(pathname)) return plays(pathname.slice(6, -5), res);
  if (pathname.startsWith('/embed/')) return picture(req.url, pathname.slice(6).replace(/\.png$/, ''), q, res);
  const path = pathname.replace(/(.)\/+$/, '$1');
  if (path === '/bounties' && q.has('sort')) { res.writeHead(301, { Location: `/bounties/completed?${new URLSearchParams({ sort: q.get('sort') })}` }); return res.end(); } // the old address of the completed ones
  let html = await read('index.html'), found = {}, keep = 600;
  try {
    found = await about(path, q);
    if (found) html = fill(html, [path, plainPath(path, q)[1]].filter(String).join('?'), { ...found, image: found.card && pictureOf(path, q, found.card) });
  } catch (e) { keep = 60; console.error('No embed for', path, e); } // the page itself still works
  // Vercel keeps this until the next deployment, and every data refresh is one. Ten minutes at most, for what admins change in between
  res.writeHead(found ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': `public, max-age=0, s-maxage=${keep}` });
  res.end(html);
}
