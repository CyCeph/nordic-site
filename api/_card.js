// Draws the pictures in the embeds, 1200 by 630: what about() in api/_about.js gives as card -> a PNG. Discord shows them a third of that size, so nothing is smaller than 28.
import { readFile } from 'node:fs/promises';
import { ImageResponse, getResvgRasterizer } from '@vercel/og';
import { read } from './_about.js';

const INK = '#0f2f3a', DARK = '#11291f', SOFT = '#4d635a', BAND = '#b9dce6', LINE = '#d6e1dc', GREEN = '#14604a', YELLOW = '#f5b84b';
const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', boxSizing: 'border-box', ...style }, children: children.flat().filter(Boolean) } });
const box = (style, ...children) => h('div', style, ...children);
const pic = (src, width, height, style) => ({ type: 'img', props: { src, width, height, style: { objectFit: 'cover', flexShrink: 0, ...style } } });
const svg = (w, h, inside) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inside}</svg>`).toString('base64')}`;
const plain = s => String(s).replace(/[^\u0020-\u00ff–—‘’“”…€]/gu, ''); // what the font has
const cut = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const fit = (text, most, width, wide = .58) => Math.floor(Math.min(most, width / (plain(text).length * wide))); // a size that fits on one line

// ---------- what has to be read first
let ready;
const start = () => ready ??= (async () => {
  const fonts = await Promise.all([400, 600, 800].map(async weight => ({ name: 'Schibsted', weight, data: await readFile(new URL(`./_fonts/${weight}.woff2`, import.meta.url)) })));
  return { fonts, symbols: Object.fromEntries([...(await read('index.html')).matchAll(/<symbol id="([\w-]+)"[^]*?<\/symbol>/g)].map(m => [m[1], m[0]])) };
})().catch(e => { ready = null; throw e; });
const flags = {};
const flagOf = async c => flags[c] ??= `data:image/svg+xml;base64,${Buffer.from((await read(`flags/${c}.svg`)).replace('viewBox="0 0 36 36"', 'viewBox="0 5 36 26" width="36" height="26"')).toString('base64')}`; // without the empty strips above and below

// A picture from osu!, or null. The type osu! gives is sometimes wrong, so the first bytes decide
async function fetched(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) }), b = Buffer.from(await r.arrayBuffer());
    const type = !r.ok ? null : b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b.toString('latin1', 0, 3) === 'GIF' ? 'gif' : null;
    return type && `data:image/${type};base64,${b.toString('base64')}`;
  } catch { return null; }
}

// ---------- the plants, from site/index.html. of: the country whose plant it is, or a mix
const use = (id, x, y, w, more = '') => `<use href="#${id}" x="${x}" y="${y}" width="${w}" height="${id === 'leaf' ? w * .48 : w}"${more}/>`;
const leaf = (x, y, w, turn) => use('leaf', x, y, w, ` transform="rotate(${turn} ${x + w / 2} ${y + w * .24})"`);
const drawn = (symbols, w, h, leaves, plants, back) => svg(w, h, `<defs>${['leaf', ...new Set(plants.map(p => p[0]))].map(id => symbols[id].replaceAll('var(--band)', back)).join('')}</defs><g fill="#2f7a4f">${leaves.map(l => leaf(...l)).join('')}</g>${plants.map(p => use(...p)).join('')}`);
const SIDE = [[60, 36, 112], [176, 134, 140], [58, 290, 124], [190, 446, 130], [60, 546, 112]], MIX = ['SE', 'NO', 'FI', 'DK', 'IS'];
// narrow: without the ones further in, for a wider list
const side = (symbols, back, of, narrow) => pic(drawn(symbols, 330, 630, [[178, 22, 140, -22], [40, 196, 116, 24], [200, 336, 150, -26], [42, 478, 120, 20]].filter(l => !narrow || l[0] > 170), SIDE.map((at, i) => [of ?? MIX[i], ...at]).filter(p => !narrow || p[1] > 170 || p[2] < 50), back), 330, 630, { position: 'absolute', right: 0, top: 0 });
const corner = (symbols, of) => pic(drawn(symbols, 420, 360, [[80, 30, 190, 20], [230, 190, 220, -24], [20, 215, 150, -20]], [[of, 230, 10, 190], [of, 100, 110, 140], [of, 310, 260, 100]], BAND), 420, 360, { position: 'absolute', right: 0, top: 0 });
const heart = (symbols, size) => pic(svg(20, 20, symbols.heart.replace(/<\/?symbol[^>]*>/g, '')), size, size, { marginLeft: size * .3 });
const star = (symbols, size, colour) => pic(svg(16, 16, symbols.star.replace(/<\/?symbol[^>]*>/g, '').replaceAll('currentColor', colour)), size, size, { marginRight: size * .2 });

export async function draw(card) {
  const { fonts, symbols } = await start(), faces = new Map(), covers = new Map(), flag = new Map();
  // Everything the picture needs, found by looking through the card
  const look = x => {
    if (Array.isArray(x)) return x.forEach(look);
    if (!x || typeof x !== 'object') return;
    for (const id of [x.id, ...x.ids ?? []]) if (id) faces.set(id, null);
    if (x.country) flag.set(x.country, null);
    if (x.set) covers.set(x.set, null);
    Object.values(x).forEach(look);
  };
  look(card);
  await Promise.all([
    ...[...faces.keys()].map(async id => faces.set(id, await fetched(`https://a.ppy.sh/${+id}`))),
    ...[...covers.keys()].map(async set => covers.set(set, await fetched(`https://assets.ppy.sh/beatmaps/${+set}/covers/${card.kind === 'map' ? 'cover' : 'card'}@2x.jpg`))),
    ...[...flag.keys()].map(async c => flag.set(c, await flagOf(c))),
  ]);
  const avatar = (id, size, round = '50%', style) => faces.get(id) ? pic(faces.get(id), size, size, { borderRadius: round, ...style }) : box({ width: size, height: size, borderRadius: round, background: LINE, flexShrink: 0, ...style });
  const flagPic = (c, height, style) => pic(flag.get(c), Math.round(height * 36 / 26), height, style);
  const head = (title, sub, width) => [box({ fontSize: fit(title, 76, width, .5), fontWeight: 800, letterSpacing: '-.02em', height: 88, alignItems: 'center', whiteSpace: 'nowrap' }, plain(title)), box({ fontSize: 36, color: '#23505c', height: 44, alignItems: 'center', whiteSpace: 'nowrap' }, plain(sub ?? ''))];
  const page = { width: 1200, height: 630, position: 'relative', flexDirection: 'column', background: BAND, color: INK, fontFamily: 'Schibsted', lineHeight: 1.15 };

  const KINDS = {
    list: () => box({ ...page, padding: '48px 64px' }, side(symbols, BAND, card.plant, card.wide), head(card.title, card.sub, 830),
      box({ flexDirection: 'column', background: '#fff', borderRadius: 20, marginTop: 22, width: card.wide ? 970 : 820, color: DARK },
        card.rows.map((r, i) => box({ alignItems: 'center', height: r.ids ? 122 : card.more ? 60 : card.rows.length > 5 ? 65 : 78, padding: '0 28px', fontSize: r.ids?.length > 1 ? 34 : card.wide ? 36 : 40, borderTop: i ? `2px solid ${LINE}` : 'none' },
          'set' in r ? covers.get(r.set) ? pic(covers.get(r.set), 104, card.more ? 46 : card.rows.length > 5 ? 49 : 54, { borderRadius: 10, marginRight: 22 }) : box({ width: 104, height: card.more ? 46 : card.rows.length > 5 ? 49 : 54, borderRadius: 10, marginRight: 22, background: LINE, flexShrink: 0 }) : box({ width: 50, fontWeight: 800, color: SOFT }, `${i + 1}`),
          box({ alignItems: 'center', flex: 1, minWidth: 0, opacity: r.faded ? .5 : 1 },
            (r.ids ?? (r.id ? [r.id] : [])).map(id => avatar(id, 58, '50%', { marginRight: r.ids ? 10 : 20 })),
            r.country && flagPic(r.country, 34, { marginRight: 20, borderRadius: 5 }),
            box({ display: 'block', fontWeight: 600, flexShrink: 1, minWidth: 0, ...r.ids ? { marginLeft: 10, lineClamp: 2 } : cut }, plain(r.name)),
            r.asks && box({ fontWeight: 800, marginLeft: 14, flexShrink: 0, whiteSpace: 'nowrap' }, r.asks),
            r.heart && heart(symbols, 32)),
          r.value && box({ alignItems: 'baseline', marginLeft: 20, flexShrink: 0, whiteSpace: 'nowrap', opacity: r.faded ? .5 : 1 }, box({ fontWeight: 800, color: GREEN }, r.value), r.unit && box({ fontSize: 28, color: SOFT, marginLeft: 10 }, r.unit))))),
      card.more && box({ fontSize: 32, color: '#23505c', marginTop: 12, marginLeft: 154 }, card.more)),

    // a long name gets the plants' room
    player: () => { const size = fit(card.name, 104, card.heart ? 350 : 430), long = size < 48; return box(page, !long && corner(symbols, card.country),
      box({ alignItems: 'center', padding: '60px 64px 0' }, avatar(card.id, 250, 28),
        box({ flexDirection: 'column', marginLeft: 44 },
          box({ alignItems: 'center' }, box({ fontSize: long ? fit(card.name, 72, 770) : size, fontWeight: 800, letterSpacing: '-.02em', whiteSpace: 'nowrap' }, plain(card.name)), card.heart && heart(symbols, 60)),
          box({ alignItems: 'center', fontSize: 46, marginTop: 10 }, flagPic(card.country, 44, { borderRadius: 7, marginRight: 20 }), card.place))),
      box({ position: 'absolute', left: 0, bottom: 0, width: 1200, height: 201, background: '#fff', color: DARK, padding: '36px 64px 0', justifyContent: 'space-between' },
        card.facts.map(([value, label]) => box({ flexDirection: 'column' }, box({ fontSize: 68, fontWeight: 800, letterSpacing: '-.02em', whiteSpace: 'nowrap' }, value), box({ fontSize: 34, color: SOFT, whiteSpace: 'nowrap' }, label))))); },

    versus: () => box(page,
      box({ height: 480, alignItems: 'center', justifyContent: 'center' },
        card.sides.flatMap((s, i) => [i && box({ fontSize: 60, fontWeight: 800, width: 120, justifyContent: 'center' }, 'vs'),
          box({ flexDirection: 'column', alignItems: 'center', width: 500 }, avatar(s.id, 220, 28),
            box({ alignItems: 'center', marginTop: 22, height: 70 }, flagPic(s.country, 38, { borderRadius: 6, marginRight: 18 }), box({ fontSize: fit(s.name, 60, 400), fontWeight: 800, letterSpacing: '-.02em', whiteSpace: 'nowrap' }, plain(s.name))),
            box({ fontSize: 42, marginTop: 4 }, s.pp))])),
      box({ position: 'absolute', left: 0, bottom: 0, width: 1200, height: 150, background: '#fff', color: DARK, alignItems: 'center', justifyContent: 'center' },
        card.shared ? [box({ width: 330, justifyContent: 'center', fontSize: 42, fontWeight: 800, color: GREEN }, card.sides[0].won), box({ width: 460, justifyContent: 'center', fontSize: 34, color: SOFT }, card.shared), box({ width: 330, justifyContent: 'center', fontSize: 42, fontWeight: 800, color: GREEN }, card.sides[1].won)] : box({ fontSize: 34, color: SOFT }, 'No maps in common'))),

    week: () => box({ ...page, padding: '48px 64px' }, head(card.title, card.sub, 1070),
      box({ marginTop: 30, justifyContent: 'space-between' }, card.maps.map(m => { const [label, colour] = { easy: ['Easy', '#4f8a3c'], medium: ['Medium', '#b96a08'], hard: ['Hard', '#c8323c'] }[m.level]; return box({ flexDirection: 'column', position: 'relative', width: 341, height: 372, background: '#fff', color: DARK, borderRadius: 20, overflow: 'hidden' },
        covers.get(m.set) ? pic(covers.get(m.set), 341, 170) : box({ width: 341, height: 170, background: '#10201c' }),
        box({ position: 'absolute', left: 16, top: 108, height: 46, padding: '0 16px', borderRadius: 10, background: colour, color: '#fff', alignItems: 'center', fontSize: 30, fontWeight: 800 }, label, box({ width: 12 }), star(symbols, 28, '#fff'), m.stars),
        box({ display: 'block', margin: '18px 20px 0', fontSize: 35, fontWeight: 800, lineClamp: 2 }, plain(m.title)),
        box({ position: 'absolute', left: 20, bottom: 20, alignItems: 'center', fontSize: 32, fontWeight: 600, width: 301 }, m.leader ? [avatar(m.leader.id, 48), box({ display: 'block', marginLeft: 12, maxWidth: 160, ...cut }, plain(m.leader.name)), box({ marginLeft: 9 }, 'leads')] : box({ color: SOFT }, 'No passes yet'))); }))),

    map: () => box({ ...page, background: '#10201c', color: '#fff' }, covers.get(card.set) && pic(covers.get(card.set), 1200, 630, { position: 'absolute', left: 0, top: 0 }),
      box({ position: 'absolute', left: 0, top: 0, width: 1200, height: 630, background: `linear-gradient(90deg, rgba(11,23,20,.94) ${card.bounty ? 50 : 25}%, rgba(11,23,20,.6))` }),
      box({ flexDirection: 'column', padding: '64px 64px 0', position: 'relative' },
        box({ display: 'block', fontSize: 44, maxWidth: 1070, ...cut }, plain(card.artist)),
        box({ display: 'block', fontSize: Math.max(60, fit(card.title, 104, 1070, .52)), fontWeight: 800, letterSpacing: '-.02em', maxWidth: 1070, lineClamp: 2 }, plain(card.title)),
        box({ alignItems: 'center', fontSize: 42, fontWeight: 600, marginTop: 16 }, card.stars && star(symbols, 40, '#fff'), card.stars, box({ display: 'block', marginLeft: card.stars ? 18 : 0, maxWidth: 850, ...cut }, plain(card.diff)))),
      card.bounty && box({ position: 'absolute', left: 64, bottom: 52, flexDirection: 'column' }, box({ display: 'block', fontSize: Math.max(32, fit(card.bounty.goal, 42, 1070)), fontWeight: 600, maxWidth: 1070, lineClamp: 2 }, plain(card.bounty.goal)),
        box({ alignItems: 'baseline', marginTop: 8, fontSize: fit(`${card.bounty.prize} ${card.bounty.also}`, 60, 1070), whiteSpace: 'nowrap' }, box({ color: '#8fd6b4', fontWeight: 800 }, plain(card.bounty.prize)), card.bounty.also && box({ marginLeft: 18 }, plain(card.bounty.also)))),
      card.best && box({ position: 'absolute', left: 64, bottom: 52, flexDirection: 'column' }, box({ fontSize: 32, color: '#cfe0da' }, 'Best Nordic play'),
        box({ alignItems: 'center', fontSize: 48, fontWeight: 600, marginTop: 12 }, avatar(card.best.id, 76), flagPic(card.best.country, 38, { borderRadius: 6, margin: '0 18px' }), plain(card.best.name), box({ color: '#8fd6b4', fontWeight: 800, marginLeft: 28 }, card.best.pp)))),

    vote: () => box({ ...page, background: YELLOW, color: DARK, padding: '0 64px', justifyContent: 'center' }, side(symbols, YELLOW),
      box({ display: 'block', fontSize: 84, fontWeight: 800, letterSpacing: '-.02em', width: 800, lineHeight: 1.05, textWrap: 'balance' }, plain(card.title).replace('top 10', 'top\u00a010').replace('of 2', 'of\u00a02')), box({ fontSize: 42, marginTop: 34 }, card.sub)),
  };
  const png = Buffer.from(await new ImageResponse(KINDS[card.kind](), { width: 1200, height: 630, fonts, rasterizer: getResvgRasterizer }).arrayBuffer());
  if (!png.length) throw new Error('Nothing was drawn');
  return { png, whole: ![...faces.values(), ...covers.values()].includes(null) }; // whole: every picture from osu! came
}
