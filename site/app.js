import { plain, starKey } from './mods.js';
import { ENOUGH, traitsOf } from './traits.js';
import { bounties, bountiesNow, bountyOver, bountyStats, byPp, countries as COUNTRY, cupSlug, cupStatus, firstFc, firstYear, levelName, next, openNow, overAt, overNow, past, payers, remembered, renumbered, specialists, topLists, tournamentsPast, voteRank, winners } from './events.js';
import { cupNames, worldCups } from './world-cups.js';
import { linksNow } from './links.js';
const lands = () => Object.keys(COUNTRY).filter(c => data.counts[c]); // the ones with players, for menus and lists
const inCountry = c => (c === 'FO' ? 'the ' : '') + COUNTRY[c];
// Stays on the leaderboard with profile and scores, but left out of line-ups, "pp to pass" and suggestions
const APART = new Set([7297777]);
const main = document.getElementById('main');
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } },
};

let data, weekly, session = { ready: false, user: null };
let byId, plays, boards; // player by id, scores by player, scores by map
let extra = { plays: new Map() }; // the same from plays.json, see need()
const playsOf = id => plays.get(id) ?? extra.plays.get(id) ?? [];
let live = { ready: false }; // CatchLog's live feed from /api/live, see db/schema.sql
// Maps to try without any filters
const noTry = () => ({ try: { type: 'all', mods: 'all', sr: 'all', len: 'all', ar: 'all' }, own: { sr: [null, null], len: [null, null], ar: [null, null] } });
const view = { country: 'all', find: '', pages: 1, by: 'pp', place: null, left: 1, leftConv: 1, land: '', year: '', conv: '', convYear: '', sort: 'easy', stars: '', maps: 'next', ...noTry(), opened: new Set() };

// ---------- helpers
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n = x => Math.round(x).toLocaleString('en-GB').replaceAll(',', '\u2060\u2009\u2060'); // a thin space, with word joiners so a number never breaks over two lines
const short = x => x >= 1e9 ? `${x < 1e10 ? (x / 1e9).toFixed(1) : n(x / 1e9)} bn` : x >= 1e6 ? `${n(x / 1e6)} m` : n(x); // ranked score on a phone
const groupBy = (list, by) => { const m = new Map(); for (const x of list) { const k = by(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; }; // Map.groupBy is missing on iPhones before iOS 17.4
const plural = (k, one, many = one + 's') => `${n(k)} ${k === 1 ? one : many}`;
const flag = c => `<img class="flag" src="/flags/${c}.svg" alt="">`;
const place = c => `${flag(c)} ${COUNTRY[c]}`;
const quiet = p => p.inactive ? ' <span class="soft small">inactive</span>' : '';
const named = p => esc(p.name) + quiet(p);
// The heart is for the leaderboard and his own profile only; everywhere else the name stands on its own
const marked = p => APART.has(p.id) ? `<span style="white-space:nowrap">${esc(p.name)}<svg class="heart" role="img" aria-label="Heart"><use href="#heart"/></svg></span>${quiet(p)}` : named(p);
// Short notes on profiles. Facts from the osu! profile, the osu!catch World Cup wiki pages and events.js
const cwc = y => `<a href="https://osu.ppy.sh/wiki/en/Tournaments/CWC/${y}">${y}</a>`;
const ABOUT = { 7297777: `Ash reached #29 in the world in March 2024. He captained Iceland at the osu!catch World Cup in ${cwc(2024)} and ${cwc(2025)}, and was a commentator there three years in a row, from ${cwc(2023)} to 2025. In 2023 he also hosted three <a href="/events/tournaments">Nordic cups</a>, and won one of them, the Nordic Duo Catch Cup.` };
const who = (p, name = named(p), under = '') => `<span class="who"><img src="https://a.ppy.sh/${p.id}" alt="" loading="lazy" width="36" height="36"><a href="${p.away ? `https://osu.ppy.sh/users/${+p.id}/fruits` : `/player/${p.id}`}">${name}</a>${under ? `<span class="soft small">${under}</span>` : ''}</span>`;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const stars = m => `<span class="stars"><svg aria-label="Stars"><use href="#star"/></svg>${m.sr.toFixed(2)}</span>`;
const score = ([uid, map, pp, acc, combo, miss, mods, date, grade]) => ({ uid, map, pp, acc, combo, miss, mods, date: new Date(date + 'Z'), grade });
addEventListener('error', e => { if (e.target.matches?.('img.cover')) e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'cover' })); }, true); // some old maps have no cover: an empty box, not a broken picture
const cover = m => `<img class="cover" src="https://assets.ppy.sh/beatmaps/${m.set}/covers/list.jpg" alt="" loading="lazy">`;
// The rating with the play's own mods, or without mods while osu!'s number for them isn't in yet
const starsOf = s => ({ sr: data.stars?.[`${s.map}:${starKey(s.mods)}`]?.[0] ?? data.maps[s.map]?.sr ?? s.m?.sr });
const mapText = (id, m, extra = '', rated = m) => `<div class="map"><a href="/map/${id}">${esc(m.artist)} – ${esc(m.title)}</a><p>${stars(rated)} ${esc(m.diff)}${extra}</p></div>`;
const ORDER = ['EZ', 'NF', 'HT', 'DC', 'HD', 'DT', 'NC', 'HR', 'FL', 'SD', 'PF']; // osu! sends the same mods as both DTEZ and EZDT
const modLine = mods => (mods.match(/../g) ?? []).sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)).join('');
const scoreLine = s => [s.mods && `+${modLine(s.mods)}`, `${s.acc.toFixed(2)}%`, s.miss ? plural(s.miss, 'miss', 'misses') : 'no misses'].filter(Boolean).join(', ');
const date = (d, o) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const osuMap = (set, id) => `https://osu.ppy.sh/beatmapsets/${+set}#fruits/${+id}`;
const longDay = d => date(d, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = d => date(d, { day: 'numeric', month: 'short', year: 'numeric' });
const localDay = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); // for moments; shortDay is for plain dates
const percent = x => `${Math.round(x)}%`;
const TRAITS = [['Stars', x => x.toFixed(2)], ['Map length', x => clock(Math.round(x))], ['No mods', percent], ['No misses', percent]]; // the order in traits.js
// The mods a top play was set with, as one name: PF/SD and other run-enders don't count, NC is DT
const modGroup = mods => plain(mods) ? 'No mods' : modLine((mods.match(/../g) ?? []).filter(m => !['SD', 'PF', 'MU', 'AC'].includes(m)).map(m => ({ NC: 'DT', DC: 'HT' })[m] ?? m).filter((m, i, all) => all.indexOf(m) === i).join(''));
const modShare = list => { const c = new Map(); for (const s of list) { const g = modGroup(s.mods); c.set(g, (c.get(g) ?? 0) + 1); } return new Map([...c].map(([g, k]) => [g, k / list.length * 100])); };
let nordicMods;
const nordicModShare = () => {
  if (nordicMods) return nordicMods;
  const all = data.players.map(p => playsOf(p.id)).filter(l => l.length >= ENOUGH).map(modShare), sum = new Map();
  for (const m of all) for (const [g, x] of m) sum.set(g, (sum.get(g) ?? 0) + x / all.length);
  return loading('best') ? sum : nordicMods = sum;
};
// Each mod has its own colour (--hd and so on in style.css), and a combination is striped in the colours of its mods
const paint = g => { if (g === 'Other') return 'var(--soft)'; if (g === 'No mods') return 'var(--action)'; const c = g.match(/../g).map(m => `var(--${m.toLowerCase()}, var(--soft))`); return c.length < 2 ? c[0] : `repeating-linear-gradient(120deg, ${c.map((x, i) => `${x} ${i * 4}px ${i * 4 + 4}px`).join(', ')})`; };
const modsPart = list => {
  const mine = [...modShare(list)].sort((a, b) => b[1] - a[1]), big = mine.filter(([, x], i) => x >= 5 && i < 5).length, shown = mine.slice(0, mine.length - big === 1 ? mine.length : big), rest = mine.slice(shown.length).reduce((t, [, x]) => t + x, 0);
  const parts = [...shown.map(([g, x]) => ({ g, x })), ...rest ? [{ g: 'Other', x: rest }] : []];
  const avg = g => nordicModShare().get(g), say = ({ g, x }) => `${g} ${percent(x)}${avg(g) != null && g !== 'Other' ? `, Nordic average ${percent(avg(g))}` : ''}`;
  // Three columns of names, or two when long combos wouldn't fit
  const long = [0, 1, 2].reduce((t, c) => t + Math.max(0, ...parts.filter((_, i) => i % 3 === c).map(x => x.g.length)), 0) > 13;
  return `<dl class="mods"><dt>Mods</dt><dd class="split" role="img" aria-label="${parts.map(say).join('; ')}">${parts.map(x => `<b style="flex:${x.x.toFixed(1)};background:${paint(x.g)}" title="${say(x)}"></b>`).join('')}</dd>
    <dd><ul${long ? ' class="pairs"' : ''}>${parts.map(x => `<li title="${say(x)}"><i style="background:${paint(x.g)}"></i>${esc(x.g)} <span>${percent(x.x)}</span></li>`).join('')}</ul></dd></dl>`;
};
const playstyle = (p, list) => {
  const makers = new Map();
  for (const s of list) { const name = data.maps[s.map].mapper; makers.set(name, (makers.get(name) ?? 0) + 1); }
  const [maker, made] = [...makers].sort((a, b) => b[1] - a[1])[0];
  const at = (x, { min, max }) => `${Math.min(100, Math.max(0, (x - min) / (max - min || 1) * 100)).toFixed(1)}%`;
  const mine = traitsOf(list.map(s => ({ mods: s.mods, miss: s.miss, len: data.maps[s.map].len, sr: starsOf(s).sr })));
  return `<section><h2>Playstyle</h2>${list.length < 100 ? `<p>From the top ${list.length}.</p>` : ''}
    <p class="key"><span><i></i>${p.id === myId() ? 'You' : esc(p.name)}</span><span><u></u>Nordic average</span></p>
    <dl class="style">${TRAITS.map(([label, show], i) => label === 'No mods' ? '' : (() => { const x = mine[i], scale = data.traits[i], avg = `Nordic average ${show(scale.avg)}`; return `<div><dt>${label}</dt><dd class="track" role="img" aria-label="${avg}" title="${avg}"><span><u style="left:${at(scale.avg, scale)}"></u><i style="left:${at(x, scale)}"></i></span></dd><dd>${show(x)}</dd></div>`; })()).join('')}</dl>${modsPart(list)}
    ${made > 1 ? `<p>Most played mapper: <b>${esc(maker)}</b>, ${plural(made, 'map')}</p>` : ''}</section>`;
};
const whenSet = list => {
  const years = list.map(s => s.date.getUTCFullYear()), from = Math.min(...years), to = Math.max(new Date().getFullYear(), ...years);
  const counts = Array.from({ length: to - from + 1 }, (_, i) => years.filter(y => y === from + i).length), top = Math.max(...counts);
  return `<section><h2>When the top ${list.length} was set</h2><ol class="when">${counts.map((k, i) => `<li><b>${k || ''}</b><i class="${k ? '' : 'none'}" style="--part:${(k / top).toFixed(3)}"></i><span>${counts.length > 9 ? `’${String(from + i).slice(2)}` : from + i}</span></li>`).join('')}</ol></section>`;
};
// The banner a page's title sits on, with plants from the countries it's about. Pages about no country in particular get a mix, starting at a different plant each
const MIX = ['SE', 'DK', 'AX', 'NO', 'IS', 'FI', 'GL', 'FO'];
const SPOTS = [[374, 6, 60], [286, 46, 80], [232, -12, 58], [142, 30, 86], [76, -16, 58], [8, 58, 48]]; // x, y, size, from the right: phones only have room for the first ones
const plants = (of = 0) => { const all = Array.isArray(of) ? of : [...MIX.slice(of), ...MIX.slice(0, of)];
  return `<svg class="print" viewBox="0 0 440 120" aria-hidden="true"><g class="l"><use href="#leaf" x="352" y="74" width="96" height="46" transform="rotate(-20 400 97)"/><use class="mid" href="#leaf" x="290" y="-4" width="84" height="40" transform="rotate(20 332 16)"/><use class="far" href="#leaf" x="212" y="74" width="80" height="38" transform="rotate(28 252 93)"/><use class="far" href="#leaf" x="62" y="62" width="88" height="42" transform="rotate(-24 106 83)"/></g>${SPOTS.map(([x, y, size], i) => `<use class="${['', 'mid'][i] ?? 'far'}" href="#${all[i % all.length]}" x="${x}" y="${y}" width="${size}" height="${size}"/>`).join('')}</svg>`; };
const banner = (inside, art) => `<div class="band slim">${art}<div class="wrap">${inside}</div></div>`;
const head = (title, text, of) => banner(`<div class="title"><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div>`, plants(of));
// A button that opens a short list of links; it looks chosen when it isn't on its first choice
const pick = (label, now, links, changed) => `<details class="pick"><summary class="chip${changed ? ' on' : ''}" aria-label="${label}: ${now.replace(/<[^>]+>/g, '').replace(`${label}: `, '')}">${now}<span class="caret" aria-hidden="true"></span></summary><div class="menu" role="group" aria-label="${label}">${links.join('')}</div></details>`;
const more = (total, size, label) => total > size ? `<button class="btn more" data-more>${label}</button>` : '';
const missing = (text, back = '<a href="/leaderboard">Back to the leaderboard</a>') => ({ title: 'Not found', html: `${head('Nothing here', text)}<div class="wrap">${back}</div>` });
// You are your osu! account once signed in; before that, nobody
const myId = () => session.user?.id ?? null;

// Under the sign-in buttons: what we see, and what signing in puts on the site (api/members.js)
const signNote = (first = '', more = '') => `<p class="soft small" style="margin-top:.6rem">${first}We save your osu! name, id${more} and country, and show Nordic players’ top plays.</p>`;

// ---------- leaderboard
const PRINT = `<svg class="print" viewBox="0 0 540 192" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
  <g class="l"><use href="#leaf" x="98" y="62" width="78" height="37" transform="rotate(-24 137 80.5)"/><use href="#leaf" x="326" y="62" width="82" height="39" transform="rotate(24 367 81.5)"/><use href="#leaf" x="444" y="70" width="92" height="44" transform="rotate(-20 490 92)"/><use href="#leaf" x="452" y="142" width="100" height="48" transform="rotate(-24 502 166)"/></g>
  <use href="#AX" x="0" y="14" width="60" height="60"/><use href="#SJ" x="90" y="5" width="56" height="56"/><use href="#NO" x="172" y="8" width="88" height="88"/><use href="#GL" x="286" y="3" width="64" height="64"/><use href="#SE" x="384" y="8" width="62" height="62"/><use href="#BV" x="470" y="2" width="54" height="54"/><use href="#FI" x="48" y="98" width="76" height="76"/><use href="#FO" x="148" y="110" width="76" height="76"/><use href="#DK" x="254" y="92" width="88" height="88"/><use href="#IS" x="368" y="98" width="82" height="82"/></svg>`;

const TALL = `<svg class="print" viewBox="0 0 420 384" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <g class="l"><use href="#leaf" x="196" y="118" width="110" height="53" transform="rotate(24 251 144.5)"/><use href="#leaf" x="0" y="118" width="92" height="44" transform="rotate(-30 46 140)"/><use href="#leaf" x="84" y="318" width="130" height="62" transform="rotate(14 149 349)"/><use href="#leaf" x="296" y="306" width="124" height="60" transform="rotate(-26 358 336)"/><use href="#leaf" x="300" y="116" width="104" height="50" transform="rotate(-22 352 141)"/></g>
  <use href="#AX" x="18" y="26" width="78" height="78"/><use href="#NO" x="108" y="12" width="116" height="116"/><use href="#GL" x="236" y="14" width="84" height="84"/><use href="#SE" x="332" y="22" width="78" height="78"/><use href="#SJ" x="22" y="172" width="78" height="78"/><use href="#FI" x="116" y="144" width="90" height="90"/><use href="#IS" x="220" y="182" width="82" height="82"/><use href="#FO" x="320" y="176" width="92" height="92"/><use href="#BV" x="24" y="282" width="68" height="68"/><use href="#DK" x="200" y="272" width="106" height="106"/></svg>`;

// Nobody found: say so, and where they are if it's only the chosen country that hides them
function nobody(all, why) {
  const q = view.find.trim().toLowerCase(), found = view.country === 'all' ? [] : all.filter(p => p.name.toLowerCase().includes(q)), one = found.find(p => p.name.toLowerCase() === q) ?? (found.length === 1 && found[0]);
  if (!found.length) return `<p class="empty">No player called “${esc(view.find)}” here. ${why}</p>`;
  return `<p class="empty">No player called “${esc(view.find)}” in ${inCountry(view.country)}. ${one ? `${esc(one.name)} is in ${inCountry(one.country)}.` : `${plural(found.length, 'player')} in other countries match.`} <a href="/leaderboard${view.by === 'pp' ? '' : `?by=${view.by}`}">Search all countries</a></p>`;
}

// Inactive players keep their place, but darker, like on osu!
const rowClass = (p, me) => [p.id === me && 'me', p.inactive && 'quiet'].filter(Boolean).join(' ');
function rows() {
  const q = view.find.trim().toLowerCase(), size = view.pages * 50, me = myId();
  const list = data.players.filter(p => view.country === 'all' || p.country === view.country)
    .map((p, i) => ({ p, i: i + 1 })).filter(({ p }) => !q || p.name.toLowerCase().includes(q));
  if (!list.length) return nobody(data.players, loading('players') ? 'Still looking…' : files.players === 'failed' ? NOT_LOADED : `The leaderboard covers the top ${n(1000)} in each country.`);
  const moved = data.players.some(p => p.change != null); // needs a week of history
  // only the top 50 per country have that history, so the others get a dash instead of a 0
  const change = p => moved ? `<td class="r opt ${p.change > 0 ? 'up' : 'soft'}">${p.change == null ? '–' : `${p.change > 0 ? '+' : ''}${n(p.change)}`}</td>` : '';
  return `<table><thead><tr><th>#</th><th>Player</th>${view.country === 'all' ? '<th class="opt">Country</th>' : ''}<th class="r">pp</th>${moved ? '<th class="r opt">This week</th>' : ''}<th class="r opt">Accuracy</th><th class="r opt">Plays</th></tr></thead><tbody>
    ${list.slice(0, size).map(({ p, i }) => `<tr class="${rowClass(p, me)}"><td class="pos">${i}</td><td>${who(p, marked(p) + phoneFlag(p))}</td>${view.country === 'all' ? `<td class="opt land">${place(p.country)}</td>` : ''}<td class="r pp">${n(p.pp)}</td>${change(p)}<td class="r pct opt">${p.acc.toFixed(2)}%</td><td class="r opt">${n(p.plays)}</td></tr>`).join('')}
    </tbody></table>${more(list.length, size, 'Show more players')}`;
}

// Ranked score: osu!'s own top 50 per country by ranked score (data.byScore), and those who went inactive while on it
function scoreRows() {
  const q = view.find.trim().toLowerCase(), size = view.pages * 50, me = myId();
  const list = (data.byScore ?? []).filter(p => view.country === 'all' || p.country === view.country)
    .map((p, i) => ({ p: { ...p, inactive: byId.get(p.id)?.inactive }, i: i + 1 })).filter(({ p }) => !q || p.name.toLowerCase().includes(q));
  if (!data.byScore) return '<p class="empty">The ranked score list fills in at the next data refresh.</p>';
  if (!list.length) return nobody(data.byScore, 'This list covers the top 50 in each country.');
  const link = p => byId.has(p.id) ? `/player/${p.id}` : `https://osu.ppy.sh/users/${p.id}/fruits`;
  return `<p class="soft small">Covers the top 50 in each country.</p><table><thead><tr><th>#</th><th>Player</th>${view.country === 'all' ? '<th class="opt">Country</th>' : ''}<th class="r"><span class="opt">Ranked score</span><span class="ph">Score</span></th><th class="r opt">pp</th><th class="r opt">Accuracy</th><th class="r opt">Plays</th></tr></thead><tbody>
    ${list.slice(0, size).map(({ p, i }) => `<tr class="${rowClass(p, me)}"><td class="pos">${i}</td><td><span class="who"><img src="https://a.ppy.sh/${p.id}" alt="" loading="lazy" width="36" height="36"><a href="${link(p)}">${named(p)}${phoneFlag(p)}</a></span></td>${view.country === 'all' ? `<td class="opt land">${place(p.country)}</td>` : ''}<td class="r pp"><span class="opt">${n(p.score)}</span><span class="ph">${short(p.score)}</span></td><td class="r opt">${n(p.pp)}</td><td class="r pct opt">${p.acc.toFixed(2)}%</td><td class="r opt">${n(p.plays)}</td></tr>`).join('')}
    </tbody></table>${more(list.length, size, 'Show more players')}`;
}
const phoneFlag = p => view.country === 'all' ? `<span class="ph">${flag(p.country)}</span>` : '';

// The other ways to sort. Each gives everyone in its list, best first, and who that covers, or what to say while there's nothing to show
const SORTS = { pp: 'pp', gains: 'pp gained', best: 'Best play', firsts: 'Global #1s', score: 'Ranked score', plays: 'Play count' };
const until = (...names) => names.some(loading) ? 'Loading…' : names.some(f => files[f] === 'failed') ? NOT_LOADED : '';
const COLLECTED = 'Covers the top 100 in each country, and players who signed in here.';
const dayMonth = (d, month) => date(new Date(d), { day: 'numeric', month });
// data.gains: worked out by each refresh from the daily stats (tools/snapshot.mjs)
const gained = () => (data.gains ?? []).map(([id, name, country, x, from]) => ({ p: byId.get(id) ?? { id, name, country, away: true }, x, from }));
const gainsSince = () => gained().map(g => g.from).sort()[0];
const gainSpan = since => Math.round((new Date(data.updated) - new Date(since)) / 864e5 - 30.5) === 0 ? 'in the last 30 days' : `since ${dayMonth(since, 'long')}`;
let liveTried = false; // the first answer from the live feed is in, good or bad
const sorts = {
  gains: () => {
    if (!data.gains) return { wait: 'The pp gains fill in at the next data refresh.' };
    const since = gainsSince();
    return { note: `Gains${since ? ` ${gainSpan(since)}` : ''} for the top 50 in each country.`, none: 'has gained a whole pp yet',
      all: gained(),
      value: r => `+${n(r.x)}${r.from > since ? `<br><span class="soft small">since ${dayMonth(r.from, 'short')}</span>` : ''}` };
  },
  best: () => ({ wait: until('players', 'best-plays'), note: COLLECTED, none: 'has a top play here yet',
    all: data.players.map(p => ({ p, s: data.tops?.get(p.id) })).filter(r => r.s).map(r => ({ ...r, x: r.s.pp })), value: r => n(r.x) }),
  firsts: () => ({ wait: until('players'), note: COLLECTED, none: 'has a global #1 yet',
    all: data.players.filter(p => p.firsts).map(p => ({ p, x: p.firsts })), value: r => n(r.x) }),
  plays: () => ({ wait: until('players'), note: `Covers the top ${n(1000)} in each country.`, none: 'is on the list yet', all: data.players.map(p => ({ p, x: p.plays })), value: r => n(r.x) }),
};
function sortedRows() {
  const { wait, all, note, none, value } = sorts[view.by](), q = view.find.trim().toLowerCase(), size = view.pages * 50, me = myId(), every = view.country === 'all', best = view.by === 'best';
  if (wait) return `<p class="empty">${wait}</p>`;
  const here = all.filter(r => every || r.p.country === view.country).sort((a, b) => b.x - a.x).map((r, i) => ({ ...r, i: i + 1 })), list = here.filter(r => !q || r.p.name.toLowerCase().includes(q));
  if (!list.length) return q ? nobody(all.map(r => r.p), note) : `<p class="empty">Nobody ${every ? 'here' : `in ${inCountry(view.country)}`} ${none}.</p>`;
  const map = s => `<a href="/map/${s.map}">${esc(s.title)}</a>${s.mods ? ` <span class="soft">+${modLine(s.mods)}</span>` : ''}`;
  return `<p class="soft small">${note}</p><table><thead><tr><th>#</th><th>Player</th>${every ? '<th class="opt">Country</th>' : ''}${best ? '<th class="opt">Map</th>' : ''}<th class="r">${SORTS[view.by]}</th><th class="r opt">${best ? 'Total pp' : 'pp'}</th>${best ? '' : '<th class="r opt">Accuracy</th>'}${best || view.by === 'plays' ? '' : '<th class="r opt">Plays</th>'}</tr></thead><tbody>
    ${list.slice(0, size).map(r => { const { p } = r; return `<tr class="${rowClass(p, me)}"><td class="pos">${r.i}</td><td>${who(p, marked(p) + phoneFlag(p))}${best ? `<p class="ph small">${map(r.s)}</p>` : ''}</td>${every ? `<td class="opt land">${place(p.country)}</td>` : ''}${best ? `<td class="opt">${map(r.s)}</td>` : ''}<td class="r pp">${value(r)}</td><td class="r opt">${p.pp == null ? '–' : n(p.pp)}</td>${best ? '' : `<td class="r pct opt">${p.acc == null ? '–' : `${p.acc.toFixed(2)}%`}</td>`}${best || view.by === 'plays' ? '' : `<td class="r opt">${p.plays == null ? '–' : n(p.plays)}</td>`}</tr>`; }).join('')}
    </tbody></table>${more(list.length, size, 'Show more players')}`;
}

const board = () => view.by === 'pp' ? rows() : view.by === 'score' ? scoreRows() : sortedRows();

// Signed in from outside the Nordics: they never get a place or a profile here
const guest = () => !!session.user && !COUNTRY[session.user.country] && !byId.has(session.user.id);
const welcome = () => `Hi ${esc(session.user.name)}! The leaderboard is for Nordic players, but you’re welcome to look around and <a href="${OPEN}" rel="noreferrer">join Catch the Beat on Discord</a>.`;
function youBar() {
  const p = byId.get(myId());
  if (guest()) return `<div class="you"><span>${welcome()}</span></div>`;
  if (!p || p.below) return session.user ? `<div class="you">Hi ${esc(session.user.name)}! ${loading('players') ? 'Finding you on the leaderboard…' : files.players === 'failed' ? NOT_LOADED : `You’ll show up here once you’re in the top ${n(1000)} of a Nordic country.`}</div>` : '';
  const next = data.players.slice(0, data.players.indexOf(p)).findLast(p => !APART.has(p.id));
  return `<div class="you"><span><b>${esc(p.name)}</b>, you’re #${n(p.nordic)} in the Nordics and #${n(p.rank)} in ${inCountry(p.country)}. ${next ? `${n(Math.max(1, next.pp - p.pp))} pp to pass ${esc(next.name)}.` : ''}</span><a href="/player/${p.id}">${p.more || p.tracked >= ENOUGH ? 'Maps to try, on your profile' : 'Your profile'}</a></div>`;
}

// The filters on Maps to try. Farm picks count stars, length and AR with their mods, and Next up does when a mod is picked
const split = mods => mods.match(/../g) ?? [];
const TRY = {
  type: ['Maps', { all: ['All maps'], catch: ['Specifics', m => !m.convert], convert: ['Converts', m => m.convert] }],
  mods: ['Mods'], // a row of buttons, see modBar
  sr: ['Stars', { all: ['Any stars'], low: ['Under 4 stars', m => m.sr < 4], mid: ['4 to 6 stars', m => m.sr >= 4 && m.sr <= 6], high: ['6 to 8 stars', m => m.sr >= 6 && m.sr <= 8], top: ['Over 8 stars', m => m.sr > 8] }],
  len: ['Length', { all: ['Any length'], short: ['Under 1:30', m => m.len < 90], mid: ['1:30 to 3:00', m => m.len >= 90 && m.len <= 180], long: ['Over 3:00', m => m.len > 180] }],
  ar: ['AR', { all: ['Any AR'], low: ['Under AR 9', m => m.ar < 9], mid: ['AR 9 to 9.5', m => m.ar >= 9 && m.ar <= 9.5], high: ['Over AR 9.5', m => m.ar > 9.5] }],
};
// "Custom" under stars, length and AR: what people type, 6.5 or 1:30, compared with the numbers the rows show
const decimal = (s, most, places) => { const x = parseFloat(s.replace(',', '.')); return /^\d{1,2}([.,]\d+)?$/.test(s) && x <= most ? +x.toFixed(places) : null; };
const OWN = {
  sr: { hints: ['5.5', '6.5'], read: s => decimal(s, 20, 2), show: String, of: m => +(+m.sr).toFixed(2), unit: '', end: ' stars' },
  len: { hints: ['1:30', '3:00'], read: s => { const m = s.match(/^(\d{1,2})[:.,]([0-5]\d)$/); return m ? m[1] * 60 + +m[2] : /^\d$/.test(s) ? s * 60 : null; }, show: clock, of: m => Math.round(m.len), unit: '', end: '' },
  ar: { hints: ['9', '9.5'], read: s => decimal(s, 11, 1), show: String, of: m => m.ar == null ? NaN : +m.ar.toFixed(1), unit: 'AR ', end: '' },
};
const ownRange = k => { const [from, to] = view.own[k], { show, of, unit, end } = OWN[k];
  return [`${from == null ? `Up to ${unit}${show(to)}` : to == null ? `From ${unit}${show(from)}` : `${unit}${show(from)}${from === to ? '' : ` to ${show(to)}`}`}${end}`, m => of(m) >= (from ?? 0) && of(m) <= (to ?? Infinity)]; };
const tryNow = k => k === 'mods' ? [, view.try.mods === 'all' ? null : m => (plainMods(m.mods) || 'NM') === view.try.mods] : view.try[k] === 'own' ? ownRange(k) : TRY[k][1][view.try[k]];
const ownForm = k => { const on = view.try[k] === 'own', { hints, show } = OWN[k], box = (name, x, hint) => `<label>${name}<input name="${name.toLowerCase()}" value="${on && x != null ? show(x) : ''}" placeholder="${hint}" autocomplete="off"${k === 'len' ? '' : ' inputmode="decimal"'}></label>`;
  return `<button class="chip" type="button" data-own="${k}" aria-pressed="${on}" aria-expanded="${on}">Custom</button><form class="own" data-range="${k}"${on ? '' : ' hidden'}>${box('From', view.own[k][0], hints[0])}${box('To', view.own[k][1], hints[1])}<button class="btn">Use</button></form>`; };
// The mods together are one combo: HD and HR on means HDHR and nothing else. None on means any mods
const MODS = { NM: 'No mods', HD: 'Hidden', HR: 'Hard Rock', DT: 'Double Time', FL: 'Flashlight', EZ: 'Easy', HT: 'Half Time' }, CLASH = { HR: 'EZ', EZ: 'HR', DT: 'HT', HT: 'DT' };
const modsOn = () => view.try.mods === 'all' ? [] : split(view.try.mods);
const flipMod = x => { const on = modsOn(); return (on.includes(x) ? on.filter(y => y !== x) : x === 'NM' ? ['NM'] : [...on.filter(y => y !== 'NM' && y !== CLASH[x]), x]).join(''); };
const modBar = () => `<div class="modbar" role="group" aria-label="Mods"><button class="chip" type="button" data-mod="any" aria-pressed="${view.try.mods === 'all'}" aria-label="Any mods" title="Any mods"><i class="any"></i>Any</button>${Object.entries(MODS).map(([x, name]) => `<button class="chip" type="button" data-mod="${x}" aria-pressed="${modsOn().includes(x)}" aria-label="${name}" title="${name}"><i style="background:${paint(x === 'NM' ? 'No mods' : x)}"></i>${x}</button>`).join('')}</div>`;
const tryPicks = keys => `${modBar()}<div class="picks">${keys.filter(k => k !== 'mods').map(k => { const [label, options] = TRY[k], now = view.try[k]; return pick(label, tryNow(k)[0], [...Object.entries(options).map(([v, [text]]) => `<button class="chip" type="button" data-try="${k}" data-value="${v}" aria-pressed="${v === now}">${text}</button>`), ...OWN[k] ? [ownForm(k)] : []], now !== 'all'); }).join('')}${filtered(keys) ? '<button class="clear" type="button" data-untry>Clear filters</button>' : ''}</div>`;
const fits = (keys, m) => keys.every(k => { const test = tryNow(k)[1]; return !test || test(m); });
const filtered = keys => keys.some(k => view.try[k] !== 'all');
const setTry = (k, value, mod) => {
  if (k) view.try[k] = value; else Object.assign(view, noTry()); // no k: clear them all
  view.opened.delete('next'); view.opened.delete('farm');
  const p = byId.get(+address().split('/')[2]);
  main.querySelector('#m-next').innerHTML = nextUp(p); showNextUp(p); main.querySelector('#farm-picks').innerHTML = tryPicks(Object.keys(TRY)); showFarmPicks(p);
  main.querySelector(!k ? `#m-${view.maps} summary` : k === 'mods' ? `#m-${view.maps} [data-mod="${mod}"]` : `#m-${view.maps} summary[aria-label^="${TRY[k][0]}:"]`)?.focus({ preventScroll: true });
};
const arText = ar => ar == null ? '' : `, AR ${+ar.toFixed(1)}`;
// A map with mods on: the plain ones (NF, SD, PF and so on) change nothing here
const plainMods = mods => modLine(split(mods).map(x => x === 'NC' ? 'DT' : x).filter(x => ['EZ', 'HD', 'HR', 'DT', 'HT', 'FL'].includes(x)).join(''));
const modded = (map, mods) => {
  const m = data.maps[map], has = x => mods.includes(x), speed = has('DT') ? 1.5 : has('HT') ? .75 : 1, ar = has('EZ') ? m.ar / 2 : has('HR') ? Math.min(10, m.ar * 1.4) : m.ar;
  const ms = (ar < 5 ? 1800 - 120 * ar : 1950 - 150 * ar) / speed; // how long a fruit is on screen
  return { ...m, mods, sr: starsOf({ map, mods }).sr, len: Math.round(m.len / speed), ar: m.ar == null ? undefined : ms > 1200 ? (1800 - ms) / 120 : (1950 - ms) / 150 };
};
// The first maps in a list ({ map, set }) that a player hasn't passed. We only have top 100s, so osu! is asked, 50 mapsets at a time
const passes = new Map();
async function unplayed(me, list, want, songs) {
  const known = passes.get(me.id) ?? passes.set(me.id, { sets: new Set(), maps: new Set() }).get(me.id), out = [];
  let asks = 0;
  for (const [i, x] of list.entries()) {
    if (out.length >= want) break;
    if (songs?.has(x.set)) continue;
    if (!known.sets.has(x.set)) {
      if (asks++ === 10) break; // someone who has passed nearly everything
      const sets = [...new Set(list.slice(i).map(y => y.set))].filter(s => !known.sets.has(s)).slice(0, 50);
      const r = await fetch(`/api/live?user=${me.id}&sets=${sets.sort((a, b) => a - b)}`);
      if (!r.ok) throw new Error(`passed ${r.status}`);
      for (const id of (await r.json()).passed) known.maps.add(id);
      for (const s of sets) known.sets.add(s);
    }
    if (known.maps.has(x.map)) continue;
    songs?.add(x.set); // one difficulty per song
    out.push(x);
  }
  return out;
}

const nextKeys = () => ['type', 'mods', 'sr', 'len', ...Object.values(data.maps).some(m => m.ar != null) ? ['ar'] : []]; // maps get their AR at the next refresh
const nextUp = me => `<p>Not all of them give pp.</p>${tryPicks(nextKeys())}<div id="next" role="status"></div>`;
async function showNextUp(me) {
  const el = main.querySelector('#next');
  if (!el) return;
  const mine = playsOf(me.id), have = new Set(mine.map(s => s.map)), keys = nextKeys(), own = me.id === myId();
  const nearest = data.players.filter(p => p !== me && playsOf(p.id).length && !APART.has(p.id)).sort((a, b) => Math.abs(a.pp - me.pp) - Math.abs(b.pp - me.pp));
  const nth = i => mine[Math.min(i, mine.length) - 1]?.pp ?? 0, near = nearest.slice(0, 30), off = x => Math.abs(x.pp - nth(100));
  const byCount = (a, b) => b.count - a.count || b.pp - a.pp;
  const byMods = view.try.mods !== 'all'; // then every map and mod combo stands on its own, else all scores on a map count together
  const from = (players, ok, order) => {
    const found = new Map();
    for (const p of players) for (const s of playsOf(p.id)) if (!have.has(s.map)) {
      const m = byMods ? modded(s.map, plainMods(s.mods)) : data.maps[s.map], key = `${s.map}:${m.mods ?? ''}`;
      if (fits(keys, m)) found.set(key, { map: s.map, m, pps: [...(found.get(key)?.pps ?? []), s.pp] });
    }
    return [...found.values()].map(({ map, m, pps }) => ({ map, m, set: m.set, count: pps.length, pp: pps.sort((a, b) => a - b)[pps.length >> 1], near: players !== nearest })).filter(ok).sort(order);
  };
  const row = x => `<li>${cover(x.m)}${mapText(x.map, x.m, `${x.m.mods ? `, +${x.m.mods}` : ''}, ${clock(x.m.len)}${arText(x.m.ar)}`)}<div class="side"><span class="pp">~${n(x.pp)} pp</span>${plural(x.count, 'player')}${x.near ? ` near ${own ? 'your' : 'their'} pp` : ''}</div></li>`;
  const best = [], songs = new Set(), turn = el.turn = {};
  // Up to 7 that would give pp, one difficulty per song. Already passed is fine here: a better score still counts
  for (const x of [...from(near.slice(0, 12), x => x.pp >= nth(50), byCount), ...from(near, x => x.pp >= nth(100), byCount)]) if (best.length < 7 && !songs.has(x.set)) { songs.add(x.set); best.push(x); }
  const rows = () => best.sort((a, b) => b.pp - a.pp).map(row);
  el.innerHTML = best.length ? `<ul class="list">${rows().slice(0, 5).join('')}</ul>` : '<p class="empty">Looking for maps…</p>';
  // Then others they haven't passed: what players nearby have, or else what's closest to the player's level
  let failed = false;
  try { best.push(...await unplayed(me, [...from(near, x => x.pp < nth(100), byCount), ...from(nearest, () => true, (a, b) => off(a) - off(b))], 10 - best.length, songs)); }
  catch (e) { console.error(e); failed = true; }
  if (el.turn !== turn) return; // another filter was picked meanwhile
  el.innerHTML = best.length ? fiveMore(rows(), 'next') : `<p class="empty">${failed ? `osu! didn’t say which maps ${own ? 'you have' : `${esc(me.name)} has`} passed. Try again in a few minutes.` : filtered(keys) ? 'Nothing fits those filters.' : 'Nothing left to suggest.'}</p>`;
}

// ---------- CyCeph's farm list (track.cyceph.xyz): scores how often a map + mod gets FC'd for its pp
const FARM = 'https://track.cyceph.xyz';
const farmCredit = `<p class="soft small" style="margin-top:.75rem">Farm scores from <a href="${FARM}/list">CyCeph’s farm list</a>.</p>`;
// A list or table that shows its first rows, and a button under it that adds the rest to the same one, like "Show more plays"
const firstFew = (rows, key, size, wrap) => { const open = view.opened.has(key); return `${wrap(rows.map((r, i) => i < size || open ? r : r.replace(/^<(li|tr)/, '<$1 hidden')).join(''))}${rows.length > size && !open ? `<button class="btn more" data-reveal="${key}">Show ${rows.length - size} more</button>` : ''}`; };
const fiveMore = (rows, key) => firstFew(rows, key, 5, l => `<ul class="list">${l}</ul>`);
const noMod = key => !key || key === 'NM'; // the farm list's name for no mods
const farmAsked = new Map();
const farmGet = path => {
  if (!farmAsked.has(path)) farmAsked.set(path, fetch(FARM + path).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { farmAsked.delete(path); throw e; }));
  return farmAsked.get(path);
};

async function showFarmPicks(me) {
  const el = main.querySelector('#farm');
  if (!el || view.maps !== 'farm') return; // it asks the farm list only once someone opens it
  const mine = playsOf(me.id);
  // Aim a little above what already counts most in your top plays
  const top = mine[0]?.pp ?? me.pp / 20, nth = i => mine[Math.min(i, mine.length) - 1]?.pp, low = Math.round(nth(15) ?? top * .85), least = nth(100) ?? low;
  const have = new Set(mine.map(s => s.map));
  const keys = Object.keys(TRY), type = { all: 'all', catch: 'native', convert: 'converts' }[view.try.type], narrow = filtered(keys), high = Math.round(top * 1.05), most = least < 25 ? 10 : 7; // the newest players have nothing below
  // Up to 7 picks that would give pp, then others from just below. Filters look further down until the list is full
  const bands = [[most, low, high, 400], ...narrow ? [[most, least, low, 4000]] : [], [10, least * .85, least, narrow ? 4000 : 400, true], ...narrow ? [[10, least / 2, least * .85, 4000, true], [10, least / 4, least / 2, 4000, true]] : []];
  const turn = el.turn = {}; // so an answer that comes after another filter was picked is left out
  el.innerHTML = '<p class="empty">Loading farm picks…</p>';
  try {
    const picks = [];
    for (const [upTo, a, b, limit, extra] of bands) {
      const from = Math.round(a), to = Math.round(b);
      if (picks.length >= upTo || from >= to) continue;
      const { data } = await farmGet(`/api/farm-picks?minPp=${from}&maxPp=${to}&type=${type}&limit=${limit}`);
      if (el.turn !== turn) return;
      const fit = data.filter(d => !have.has(d.beatmapId) && d.fcPp >= from && (d.fcPp < to || to === high) && fits(keys, { convert: d.isConvert, mods: d.modKey, sr: d.stars, len: d.length, ar: d.ar })).sort((x, y) => y.farmScoreV4 - x.farmScoreV4), want = upTo - picks.length;
      const more = extra ? await unplayed(me, fit.map(d => ({ ...d, map: d.beatmapId, set: d.beatmapsetId })), want).catch(e => (console.error(e), [])) : fit.slice(0, want); // extra: these wouldn't give pp, so only maps not passed yet
      if (el.turn !== turn) return;
      picks.push(...more);
    }
    const row = d => `<li><img class="cover" src="https://assets.ppy.sh/beatmaps/${+d.beatmapsetId}/covers/list.jpg" alt="" loading="lazy"><div class="map"><a href="${osuMap(d.beatmapsetId, d.beatmapId)}">${esc(d.artist)} – ${esc(d.title)}</a><p><span class="stars"><svg aria-label="Stars"><use href="#star"/></svg>${(+d.stars).toFixed(2)}</span> ${esc(d.version)}, ${noMod(d.modKey) ? '' : `+${esc(modLine(d.modKey))}, `}${clock(Math.round(d.length))}${arText(d.ar)}</p></div><div class="side"><span class="pp">${n(d.fcPp)} pp</span>${plural(d.fcCount, 'FC')}</div></li>`;
    el.innerHTML = picks.length ? `${fiveMore(picks.map(row), 'farm')}${farmCredit}` : `<p class="empty">${filtered(keys) ? 'Nothing fits those filters.' : `No farm picks found between ${n(low)} and ${n(top * 1.05)} pp.`}</p>`;
  } catch {
    if (el.turn === turn) el.innerHTML = `<p class="empty">The farm list didn’t answer. <a href="${FARM}/list">Open it directly</a>.</p>`;
  }
}

async function showModStats(id) {
  const el = main.querySelector('#modstats');
  if (!el) return;
  try {
    const rows = ((await farmGet(`/api/mod-stats?beatmapId=${+id}`)).data?.[id] ?? []).filter(r => r.fc_count > 0).sort((a, b) => b.farm_score_v4 - a.farm_score_v4).slice(0, 6);
    el.innerHTML = rows.length ? `<table><thead><tr><th>Mods</th><th class="r">FCs</th><th class="r">Farm score</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${noMod(r.mod_key) ? 'No mods' : esc(modLine(r.mod_key))}</b></td><td class="r">${n(r.fc_count)}</td><td class="r pp">${n(r.farm_score_v4)}</td></tr>`).join('')}</tbody></table>${farmCredit}` : '<p class="empty">Nobody has FC’d this map yet.</p>';
  } catch {
    el.innerHTML = `<p class="empty">The farm list didn’t answer. <a href="${FARM}/list">Open it directly</a>.</p>`;
  }
}

// The server for every osu!catch player. Its invite is public, the Nordic ones aren't
const OPEN = 'https://discord.com/invite/catchthebeat';
// The whole-Nordic server first (INVITES key "NORDIC"), then one per country
const servers = () => [['NORDIC', 'osu!catch nordic'], ...lands().map(c => [c, COUNTRY[c]])];
const serverIcon = c => c === 'NORDIC' ? '<img class="flag" src="/img/nordic-server.webp" alt="" width="40" height="40">' : flag(c);

async function showInvites() {
  const set = (c, html) => { const el = main.querySelector(`[data-invite="${c}"]`); if (el) el.innerHTML = html; };
  try {
    const res = await fetch('/api/invites');
    if (!res.ok) throw new Error(res.status);
    const links = await res.json();
    for (const [c, name] of servers()) set(c, /^https:\/\/discord\.(gg|com)\//.test(links[c] ?? '') ? `<a class="btn main" href="${esc(links[c])}" rel="noreferrer">Join<span class="sr"> the ${name} server</span></a>` : 'No server listed yet');
  } catch { for (const [c] of servers()) set(c, 'Couldn’t load. Refresh the page to try again.'); }
}

const teamsToday = () => lands().map(c => {
  const six = data.players.filter(p => p.country === c && !p.inactive && !APART.has(p.id)).slice(0, 6);
  return { c, six, avg: six.reduce((a, p) => a + p.pp, 0) / six.length };
}).filter(t => t.six.length === 6).sort((a, b) => b.avg - a.avg);

// ---------- the Nordic map on the home page (outlines: tools/make-map.py, Natural Earth)
let atlas; // site/data/nordic-map.json, loaded the first time the home page opens
// Top plays from the last 7 days: the site's own data plus CatchLog's live feed, once each
function recentPlays() {
  const since = Date.now() - 7 * 864e5, seen = new Map();
  for (const [uid, map, pp, day, title] of data.recent) { const p = byId.get(uid), date = new Date(day + 'Z'); if (date >= since) seen.set(`${uid}:${map}`, { c: p.country, uid, name: p.name, pp, date, title, map }); }
  let id = 0;
  const ours = new Set(data.known.map(step => id += step)); // the maps that have a page here
  for (const s of live.plays ?? []) { const d = new Date(s.set_at); if (d >= since) seen.set(`${s.user_id}:${s.beatmap_id}`, { away: !ours.has(s.beatmap_id) && !data.maps[s.beatmap_id], c: s.country, uid: s.user_id, name: s.username, pp: s.pp, date: d, title: s.title, map: s.beatmap_id, set: s.beatmapset_id }); }
  return [...seen.values()];
}

// One country, or all of them when c is null
function placeCard(c, recent) {
  if (c && !data.counts[c]) return `<article class="card"><h3>${place(c)}</h3><p>Nobody from ${COUNTRY[c]} plays osu!catch yet. The first one who does shows up here.</p></article>`;
  const here = x => !c || x.country === c, people = data.players.filter(here), fair = p => !APART.has(p.id);
  // Who gained most pp lately; before the first saved days, the highest total instead
  const since = gainsSince();
  const top = (since ? gained().map(g => ({ ...g.p, pp: g.x, from: g.from })).filter(here) : people).filter(fair).slice(0, 3);
  const mine = recent.filter(s => !c || s.c === c), newest = mine.reduce((a, s) => !a || s.date > a.date ? s : a, null);
  const player = (id, name) => byId.has(id) ? `<a href="/player/${id}">${esc(name)}</a>` : `<a href="https://osu.ppy.sh/users/${id}/fruits">${esc(name)}</a>`;
  const map = s => `<a href="${s.away ? osuMap(s.set, s.map) : `/map/${s.map}`}">${esc(s.title)}</a>`;
  return `<article class="card"><h3>${c ? place(c) : 'All Nordics'}</h3>
    <p class="soft small">${plural(c ? data.counts[c] : Object.values(data.counts).reduce((a, x) => a + x, 0), 'player')} on the site<span${live.plays || liveTried ? '' : ' style="visibility:hidden"'}> · ${plural(mine.length, 'top play')} this week</span></p>
    ${top.length || since ? `<h4>${since ? `<a href="/leaderboard?by=gains${c ? `&country=${c}` : ''}">Most pp gained ${gainSpan(since)}</a>` : 'Highest pp'}</h4>` : ''}
    ${top.length ? `<ol class="podium">${top.map((p, i) => `<li><span class="pos">${i + 1}</span>${who(p, c ? undefined : `${flag(p.country)} ${named(p)}`)}<span class="pp">${since ? '+' : ''}${n(p.pp)} pp${p.from > since ? `<small>since ${dayMonth(p.from, 'short')}</small>` : ''}</span></li>`).join('')}</ol>` : since ? '<p class="soft small">Nobody here has gained a whole pp yet.</p>' : ''}
    <p class="small${c ? '' : ' phone'}">${newest ? `Newest top play: ${player(newest.uid, newest.name)} got <b>${n(newest.pp)} pp</b> on ${map(newest)}, ${localDay(newest.date)}.` : 'No new top plays this week.'}</p>
    <p class="links"><a class="btn" href="/leaderboard${c ? `?country=${c}` : ''}">Full leaderboard</a><a class="btn" href="/discords">Discords</a></p></article>`;
}

function showAtlas() {
  const box = document.getElementById('atlas');
  if (!box) return;
  if (!atlas) { json('/data/nordic-map.json').then(m => { atlas = m; showAtlas(); }, () => { box.innerHTML = '<p class="empty">The map didn’t load. Refresh the page to try again.</p>'; }); return; }
  const recent = recentPlays(), count = c => recent.filter(s => s.c === c).length;
  const pick = COUNTRY[view.place] ? view.place : null, top = Math.max(...lands().map(count), 1);
  // Unseen and wider than the land, for clicks that just miss. They lie under every country, so land always wins; the small ones come last
  const hit = (c, shape) => `<${shape} class="hit" data-place="${c}"/>`;
  const land = (c, d) => `<a href="/" data-place="${c}" aria-label="${COUNTRY[c]}"${c === pick ? ' aria-current="true"' : ''}><path d="${d}" style="fill-opacity:${(0.18 + 0.82 * count(c) / top).toFixed(2)}"><title>${COUNTRY[c]}: ${plural(count(c), 'top play')} this week</title></path></a>`;
  box.innerHTML = `<div class="atlas"><div><svg viewBox="${atlas.viewBox}" role="group" aria-label="Map of the Nordic countries">
      ${Object.entries(atlas.shapes).map(([c, d]) => hit(c, `path d="${d}"`)).join('')}${Object.entries(atlas.spots).map(([c, [x, y]]) => hit(c, `circle cx="${x}" cy="${y}" r="8"`)).join('')}
      ${Object.entries(atlas.shapes).map(([c, d]) => land(c, d)).join('')}
      ${Object.entries(atlas.spots).map(([, [x, y]]) => `<circle class="spot" cx="${x}" cy="${y}" r="4"/>`).join('')}
      ${Object.entries(atlas.insets).map(([c, { box: [x, y, w, h], d }]) => `<rect class="inset${c === pick ? ' on' : ''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>${hit(c, `rect x="${x}" y="${y}" width="${w}" height="${h}"`)}${land(c, d)}<text x="${x + w / 2}" y="${y + h - 12}" aria-hidden="true">${COUNTRY[c]}</text>`).join('')}
    </svg>
    <div class="chips" role="group" aria-label="Pick a country"><button class="chip" data-place="all" aria-pressed="${!pick}">All</button>${lands().map(c => `<button class="chip" data-place="${c}" aria-pressed="${c === pick}">${place(c)}</button>`).join('')}</div></div>
    ${placeCard(pick, recent)}</div>`;
}

// The card beside the map is drawn anew, so screen readers hear what changed from here
const sayPlace = () => { document.getElementById('atlas-said').textContent = [...document.querySelectorAll('#atlas .card > :is(h3, p.soft)')].slice(0, 2).map(x => x.textContent.trim()).join('. '); };

// Beside the map on a computer: the newest top play of each of the last five players to set one. Phones get one line under All Nordics instead
const ago = d => { const h = Math.floor((Date.now() - d) / 36e5); return h < 1 ? 'just now' : h < 24 ? `${h} h ago` : `${plural(Math.floor(h / 24), 'day')} ago`; };
function showNewest() {
  const box = document.getElementById('newest'), seen = new Set();
  if (!box) return;
  const list = recentPlays().sort((a, b) => b.date - a.date).filter(s => !seen.has(s.uid) && seen.add(s.uid)).slice(0, 5);
  box.innerHTML = list.length ? `<ul class="list">${list.map(s => `<li><img src="https://a.ppy.sh/${+s.uid}" alt="" loading="lazy" width="32" height="32"><div class="map">${userLink(s.uid, s.name)}<p>${esc(s.title)}</p></div><div class="side"><span class="pp">${n(s.pp)} pp</span>${ago(s.date)}</div></li>`).join('')}</ul>` : '<p class="empty">No new top plays this week.</p>';
}
// This week's maps with who leads: cards on a computer, pictures with the text on top on a phone (style.css)
const passesOn = (week, map) => week.scores.filter(s => s[1] === map && byId.has(s[0])).sort(byPp).map(score);
// The weeks before this one, newest first: who won each map, and who else passed it. Weeks without a pass are left out
function pastWeeks(now) {
  const list = Object.keys(weekly.weeks).filter(k => k < now).sort().reverse().map(k => [k, weekly.weeks[k].picks.map(p => ({ ...p, m: weekly.weeks[k].maps[p.map], passed: passesOn(weekly.weeks[k], p.map) }))]).filter(([, maps]) => maps.some(p => p.passed.length)), size = view.pages * 8;
  const side = s => ` <span class="soft small">${n(s.pp)} pp${s.mods ? `, +${modLine(s.mods)}` : ''}, ${s.acc.toFixed(2)}%</span>`;
  return list.length ? `<section><h2>Past weeks</h2><ul class="log">${list.slice(0, size).map(([k, maps]) => openRow(k.slice(0, 4), `Week ${+k.slice(6)} <span class="soft">${weekSpan(k)}</span>`,
    `<span class="mark gold">1st</span> ${[...new Set(maps.flatMap(p => p.passed.slice(0, 1).map(s => s.uid)))].map(id => named(byId.get(id))).join(', ')}`,
    `<ul class="past">${maps.map(p => `<li><h3>${levelName(k, p.level)}</h3>${mapText(p.map, p.m)}${p.passed.length ? `<ol>${p.passed.slice(0, 5).map((s, i) => `<li><span class="nth">${nth(i + 1)}</span><span>${userLink(s.uid, byId.get(s.uid).name)}${side(s)}</span></li>`).join('')}</ol>${p.passed.length > 5 ? `<p class="soft small">${plural(p.passed.length - 5, 'more player', 'more players')} passed it.</p>` : ''}` : '<p class="soft small">Nobody passed it.</p>'}</li>`).join('')}</ul>`)).join('')}</ul>${more(list.length, size, 'Show older')}</section>` : '';
}
// A bounty's timer: how long it has been up, or how long is left until its deadline. It stands still once someone has won it or it has ended
const minutes = (from, to) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 6e4));
const lasted = min => min < 60 ? plural(min, 'minute') : min < 1440 ? plural(Math.floor(min / 60), 'hour') : plural(Math.floor(min / 1440), 'day');
const ticking = ({ since, ends }) => ends ? minutes(Date.now(), ends) : minutes(since, Date.now());
const parts = min => { const d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24, two = x => String(x).padStart(2, '0'); return [[n(d), d === 1 ? 'day' : 'days'], [two(h), h === 1 ? 'hour' : 'hours'], [two(min % 60), 'min']]; };
function clockFor(b) {
  const over = bountyOver(b), min = over ? minutes(b.since, b.won?.[3] ?? b.ends) : ticking(b), now = parts(min);
  const say = b.won ? `${b.won[2] ? `<a href="https://osu.ppy.sh/scores/${+b.won[2]}" title="See the score">Won</a>` : 'Won'} by ${andList(winners(b).map(x => userLink(...x)))} after` : over ? 'Ended after' : b.ends ? 'Ends in' : 'Been up for';
  return `<div class="up"><p>${say}</p><div class="boxes" role="img" aria-label="${lasted(min)}"${over ? '' : b.ends ? ` data-ends="${b.ends}"` : ` data-since="${b.since}"`}>${now.map(([x, k]) => `<span><b>${x}</b>${k}</span>`).join('')}</div></div>`;
}
function bountyRow(b, tools) {
  const age = firstFc(b) && [['Ranked', b.ranked], ['Loved', b.loved]].filter(([, d]) => d).map(([how, d]) => `${how} ${plural(Math.floor((Date.now() - new Date(d)) / 864e5), 'day')} ago`)[0];
  const what = b.map ? `<a href="${osuMap(b.set, b.map)}">${esc(b.artist)} – ${esc(b.title)}</a><p>${stars(b)} ${esc(b.diff)}, ${clock(b.len)}</p>` : `${b.url ? `<a href="${esc(b.url)}">${esc(b.title)}</a>` : `<b>${esc(b.title)}</b>`}<p>${esc(b.about)}</p>`;
  return `<li>${b.map ? cover(b) : '<span class="cover"><svg aria-hidden="true"><use href="#star"/></svg></span>'}<div class="map">${what}${age ? `<p>${age}</p>` : ''}</div><p class="goal">${lastPath === `bounties/${b.id}` ? esc(b.goal) : `<a href="/bounties/${b.id}" aria-label="${esc(`${b.goal}, ${b.title}`)}">${esc(b.goal)}</a>`}</p><div class="side"><span class="pp">${esc(b.prize)}</span>${b.also ? ` <span class="piece">${esc(b.also)}</span>` : ''}<p>By ${andList(payers(b).map(x => userLink(...x)))}</p></div>${clockFor(b)}<div class="does"><button class="icon" data-copy="/bounties/${b.id}" title="Copy link"><svg aria-hidden="true"><use href="#link"/></svg><span class="sr">Copy link to ${esc(`${b.goal}, ${b.title}`)}</span></button><span class="sr" role="status"></span>${tools ? bountyCog(b) : ''}</div>${tools && bountyForm?.id === b.id ? bountyEdit(b) : ''}</li>`;
}
// Admins and bounty managers change them on /bounties. The server checks everything again (api/_bounties.js)
let bountyForm = null, bountySaid = ''; // the row being changed: { id, won: true for who won it }
const runsBounties = () => manages() || staff?.role === 'bounty manager';
const bountyCog = b => cog(b.id, `${b.goal}, ${b.title}`, [['edit', 'Edit'], b.won ? ['open', 'Open again'] : ['won', 'Mark as done'], ['remove', 'Remove']].map(([k, label]) => `<button class="chip" data-bounty="${k}" data-id="${b.id}">${label}</button>`).join(''));
function bountyEdit(b) {
  const buttons = label => `<div><button class="btn main">${label}</button>${b ? ` <button type="button" class="btn" data-bounty="cancel" data-id="${b.id}">Cancel</button>` : ''}</div><p class="miss" role="alert"></p></form>`;
  if (b && bountyForm.won) return `<form class="bounty-form fields wide" data-id="${b.id}" data-won="1">${field('Link to the score, or the winner’s osu! name', `name="who" required maxlength="200" placeholder="https://osu.ppy.sh/scores/…"`)}${buttons('Mark as done')}`;
  const event = `${field('Name', `name="title" maxlength="60" value="${esc(b?.title ?? '')}" placeholder="Christmas event"`)}${field('Which maps', `name="about" maxlength="80" value="${esc(b?.about ?? '')}" placeholder="Any ranked specific, 6 stars and up"`)}`;
  return `<form class="bounty-form fields" data-id="${b?.id ?? 0}">${b ? b.map ? '' : event : `${choice('For', 'for', [['map', 'One map'], ['maps', 'Several maps']], 'map')}<div class="fields one">${field('Link to the difficulty', 'name="map" type="url" maxlength="300" placeholder="https://osu.ppy.sh/beatmapsets/…"')}</div><div class="fields several">${event}</div>`}
    ${field('What to do', `name="goal" required maxlength="80" value="${esc(b?.goal ?? '')}" placeholder="First FC with HR"`)}${field('Bounty by', `name="by" required maxlength="200" data-list="players" data-several value="${esc(b ? andList(payers(b).map(x => x[1])) : '')}" placeholder="Player"`)}
    ${field('Reward', `name="prize" required maxlength="60" value="${esc(b?.prize ?? '')}" placeholder="12 months supporter or $26"`)}${field('More about the reward (optional)', `name="also" maxlength="40" value="${esc(b?.also ?? '')}" placeholder="$5 extra for an SS"`)}
    ${field('Deadline, in your own time zone (optional)', `name="ends" type="datetime-local" value="${b?.ends ? localTime(b.ends) : ''}"`)}
    <label>More details, only shown on the bounty’s own page (optional)<textarea name="more" maxlength="1000">${esc(b?.more ?? '')}</textarea></label>${buttons(b ? 'Save' : 'Add bounty')}`;
}
function bountyBar() {
  if (!runsBounties()) return '';
  return `<div class="bounty-bar">${fold('Add a bounty', bountyEdit())}<p class="soft" id="bounty-said" role="status">${esc(bountySaid)}</p></div>`;
}
async function changeBounty(body, form) {
  const buttons = [...main.querySelectorAll('.bounties button, .bounty-bar button')];
  for (const b of buttons) b.disabled = true;
  const error = await askStaff(body);
  if (error) {
    for (const b of buttons) b.disabled = false;
    (form?.querySelector('.miss') ?? document.getElementById('bounty-said')).textContent = error;
    return;
  }
  bountyForm = null; bountySaid = staff.did; again();
  main.querySelector('.bounty-bar summary')?.focus({ preventScroll: true });
  document.getElementById('bounty-said')?.scrollIntoView({ block: 'nearest' });
}
function pressBounty({ bounty: what, id }) {
  const b = bountiesNow(site.bounties).find(x => x.id === +id), menu = main.querySelector('.cog[open]');
  if (menu) menu.open = false;
  if (what === 'remove') { if (confirm(`Remove “${b.goal}” on ${b.title}? It can’t be undone.`)) changeBounty({ do: 'unbounty', id: b.id }); return; }
  if (what === 'open') { if (confirm(`Open “${b.goal}” on ${b.title} again?`)) changeBounty({ do: 'openbounty', id: b.id }); return; }
  bountySaid = ''; bountyForm = what === 'cancel' ? null : { id: b.id, won: what === 'won' };
  again();
  main.querySelector(bountyForm ? '.bounties .bounty-form input' : `[data-cog="${id}"]`)?.focus();
}
// ---------- the Links page. Admins change it right there, and the server checks everything again (api/_links.js)
let linkForm = null, linkSaid = ''; // the id of the link being changed
function linkEdit(l) {
  return `<form class="link-form fields" data-id="${l?.id ?? 0}">${field('Name', `name="name" required maxlength="60" value="${esc(l?.name ?? '')}"`)}${field('Heading', `name="group" required maxlength="40" data-list="headings" value="${esc(l?.group ?? '')}" placeholder="Maps, or a new one"`)}
    ${field('Link', `name="url" type="url" maxlength="300" value="${esc(l?.url ?? '')}" placeholder="https://"`)}${field('Description (optional)', `name="about" maxlength="120" value="${esc(l?.about ?? '')}"`)}
    <label>More links, one per line (optional)<textarea name="more" maxlength="1400" placeholder="Sheet https://">${esc((l?.more ?? []).map(x => x.join(' ')).join('\n'))}</textarea></label>
    <div><button class="btn main">${l ? 'Save' : 'Add link'}</button>${l ? ` <button type="button" class="btn" data-link="cancel" data-id="${l.id}">Cancel</button>` : ''}</div><p class="miss" role="alert"></p></form>`;
}
function linkRow(l, i, list) {
  if (manages() && linkForm === l.id) return `<li>${linkEdit(l)}</li>`;
  const to = (url, label, how = '') => `<a${how} href="${esc(url)}" rel="noopener">${esc(label)}</a>`, extra = l.more.map(([label, url]) => to(url, label)).join(', ');
  return `<li><div>${l.url ? to(l.url, l.name, ' class="go"') : `<b>${esc(l.name)}</b>`}${l.about || extra ? `<p>${esc(l.about)}${l.about && extra ? l.about.endsWith(':') ? ' ' : ' · ' : ''}${extra}</p>` : ''}</div>${manages()
    ? cog(l.id, l.name, [['edit', 'Edit'], i && ['up', 'Move up'], i < list.length - 1 && ['down', 'Move down'], ['remove', 'Remove']].filter(Boolean).map(([k, label]) => `<button class="chip" data-link="${k}" data-id="${l.id}">${label}</button>`).join('')) : ''}</li>`;
}
// The headings in two columns that end as close to each other as they can. On a phone the second goes below the first
function linkShelves() {
  const groups = [...groupBy(linksNow(site.links), l => l.group)], size = list => list.reduce((s, [, l]) => s + l.length + 1.5, 0), apart = i => Math.abs(size(groups.slice(0, i)) - size(groups.slice(i)));
  const half = groups.map((_, i) => i).reduce((a, i) => apart(i) < apart(a) ? i : a, groups.length);
  return `<div class="shelves">${[groups.slice(0, half), groups.slice(half)].map(col => `<div>${col.map(([name, list]) => `<section><h2>${esc(name)}</h2><ul class="list">${list.map(linkRow).join('')}</ul></section>`).join('')}</div>`).join('')}</div>`;
}
async function changeLink(body, form) {
  const buttons = [...main.querySelectorAll('.shelves button, .bounty-bar button')];
  for (const b of buttons) b.disabled = true;
  const error = await askStaff(body);
  if (error) {
    for (const b of buttons) b.disabled = false;
    (form?.querySelector('.miss') ?? document.getElementById('link-said')).textContent = error;
    return;
  }
  linkForm = null; linkSaid = staff.did; again();
  const at = main.querySelector(`[data-cog="${body.id}"]`) ?? main.querySelector('.bounty-bar summary');
  at?.focus({ preventScroll: true }); at?.scrollIntoView({ block: 'nearest' });
}
function pressLink({ link: what, id }) {
  const l = linksNow(site.links).find(x => x.id === +id), menu = main.querySelector('.cog[open]');
  if (menu) menu.open = false;
  if (what === 'remove') { if (confirm(`Remove ${l.name}? It can’t be undone.`)) changeLink({ do: 'unlink', id: l.id }); return; }
  if (what === 'up' || what === 'down') { changeLink({ do: 'movelink', id: l.id, by: what === 'up' ? -1 : 1 }); return; }
  linkSaid = ''; linkForm = what === 'cancel' ? null : l.id;
  again();
  main.querySelector(linkForm ? '.shelves .link-form input' : `[data-cog="${id}"]`)?.focus();
}
// Copies the link to a bounty. Where a browser won't, like some inside other apps, its page opens instead
async function copyLink(b) {
  try { await navigator.clipboard.writeText(location.origin + b.dataset.copy); } catch { return go(b.dataset.copy); }
  const icon = b.querySelector('use'), said = b.nextElementSibling;
  icon.setAttribute('href', '#check'); b.title = said.textContent = 'Link copied';
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { icon.setAttribute('href', '#link'); b.title = 'Copy link'; said.textContent = ''; }, 2000);
}
const bountyRows = (list, tools) => `<ul class="list bounties${bountyOver(list[0]) ? ' done' : ''}${tools ? ' managed' : ''}">${list.map(b => bountyRow(b, tools)).join('')}</ul>`; // all open, or all done
const openBounties = (most, tools) => { const open = openNow(site.bounties); return open.length ? bountyRows(open.slice(0, most), tools) : '<p class="empty">No open bounties right now.</p>'; };
// Three tabs: Current, Completed and Stats. The sorting of the completed ones is in the address: /bounties/completed?sort=hard
const upFor = b => overAt(b) - new Date(b.since);
const DONE_SORTS = { new: ['Newest', (a, b) => overAt(b) - overAt(a)], hard: ['Highest stars', (a, b) => (b.sr ?? 0) - (a.sr ?? 0)], fast: ['Shortest time up', (a, b) => upFor(a) - upFor(b)], slow: ['Longest time up', (a, b) => upFor(b) - upFor(a)] };
const bountyTabs = on => `<div class="board"><div class="tabs" role="group" aria-label="Show">${[['/bounties', 'Current'], ['/bounties/completed', 'Completed'], ['/bounties/stats', 'Stats']].map(([to, label], i) => `<a href="${to}" aria-current="${i === on ? 'page' : 'false'}">${label}</a>`).join('')}</div></div>`;
function doneBounties(q, tools) {
  const done = overNow(site.bounties), by = Object.hasOwn(DONE_SORTS, q.get('sort')) ? q.get('sort') : 'new';
  return `${done.length > 1 ? `<div class="tools"><div class="chips" role="group" aria-label="Sort by">${Object.entries(DONE_SORTS).map(([k, [label]]) => `<a class="chip" href="/bounties/completed${k === 'new' ? '' : `?sort=${k}`}" aria-current="${k === by ? 'page' : 'false'}">${label}</a>`).join('')}</div></div>` : ''}${bountyBar()}${done.length ? bountyRows(done.sort(DONE_SORTS[by][1]), tools) : '<p class="empty">No completed bounties yet.</p>'}`;
}
function bountyCharts() {
  const { won, dollars, byTime, winners: best, earners, payers: gave } = bountyStats(site.bounties), by = x => byId.get(x.id) ?? { id: x.id, name: x.name, away: true };
  if (!won) return '<p class="empty">No completed bounties yet.</p>';
  const time = b => { const min = Math.floor(upFor(b) / 6e4); return `<a href="/bounties/${b.id}">${min < 60 ? plural(min, 'minute') : min < 1440 ? plural(Math.floor(min / 60), 'hour') : plural(Math.floor(min / 1440), 'day')}</a>`; };
  const usd = x => x ? `$${n(x)}` : '', bountiesOf = x => plural(x.count, 'bounty', 'bounties');
  const row = (x, side, under) => `<li class="${rowClass(by(x), myId())}"><span class="soft">#${x.place}</span>${who(by(x), named(by(x)), under)}<span class="pp">${side}</span></li>`;
  const card = (title, rows) => rows.length ? `<section><h2>${title}</h2><ol>${rows.join('')}</ol></section>` : '';
  return `<section><h2>Most bounties won</h2><ol class="stand">${best.slice(0, 3).map(x => `<li class="p${x.place}">${who(by(x))}<b>${bountiesOf(x)}</b><span class="soft small">${usd(x.dollars)}</span><span class="step"><span class="sr">Place </span>${x.place}</span></li>`).join('')}</ol></section>
    <dl class="facts totals">${Object.entries({ 'Bounties won': n(won), 'Total earned': usd(dollars) || '$0', 'Fastest win': time(byTime[0]), 'Slowest win': time(byTime.at(-1)) }).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>
    <div class="race">${card('Earnings', earners.map(x => row(x, usd(x.dollars), bountiesOf(x))))}${card('Most bounties put up', gave.map(x => row(x, n(x.count))))}</div>`;
}
// Who to message about bounties: the owner and the bounty managers. Always to osu!, since that's where you can message them
const hosts = () => andList([...new Map([bounties.by, ...site.bountyManagers])].map(([id, name]) => `<a href="https://osu.ppy.sh/users/${+id}">${esc(byId.get(+id)?.name ?? name)}</a>`), 'or');
const linked = s => s.split(/(https:\/\/[^\s<>"]*[^\s<>"'.,:;!?)])/).map((x, i) => i % 2 ? `<a href="${esc(x)}" rel="noopener">${esc(x.slice(8))}</a>` : esc(x)).join(''); // text with its links
const howToClaim = (open = '') => `<details class="rest" ${open}><summary>How to claim one</summary><ul class="soft small"><li>Message ${hosts()} as soon as you’ve done it.</li><li>A stream or a recording of your screen and keyboard helps, but you don’t need one.</li></ul></details>`;
// Who has come closest to an FC nobody has yet, on that bounty's own page (api/_closest.js)
const hunted = b => b.map && firstFc(b) && !bountyOver(b), closestTo = {};
async function showClosest(b) {
  if (!hunted(b)) return;
  const list = await (closestTo[b.id] ??= json(`/api/live?bounty=${b.id}`).then(x => x.closest)).catch(() => { delete closestTo[b.id]; }), el = main.querySelector('#closest');
  if (!el || lastPath !== `bounties/${b.id}`) return;
  const line = s => [s.mods && `+${modLine(s.mods)}`, `${s.acc.toFixed(2)}%`, `${n(s.combo)}x`].filter(Boolean).join(', ');
  el.innerHTML = list?.length ? `<table class="played"><thead><tr><th>#</th><th>Player</th><th class="opt">Score</th><th class="r">Misses</th></tr></thead><tbody>${list.map((s, i) => { const p = byId.get(s.id); return `<tr${s.id === myId() ? ' class="me"' : ''}><td class="pos">${i + 1}</td><td>${p ? who(p) : who({ id: s.id, away: true }, esc(s.name))}<p class="ph soft small">${line(s)}</p></td><td class="opt">${line(s)}</td><td class="r pp">${n(s.miss)}</td></tr>`; }).join('')}</tbody></table>` : `<p class="empty">${list ? 'Nobody yet.' : 'osu! didn’t say. Refresh the page to try again.'}</p>`;
}
const addYours = () => `<p class="yours"><b>Want to put up your own bounty?</b> Message ${hosts()} with the map, what to do and the reward.</p>`;
function weeklyCards() {
  const week = latestWeek(), over = weekOver(week.key);
  return `<section class="weekly"><div class="heading"><h2>${over ? 'Last' : 'This'} week’s maps</h2><a href="/challenges">Challenges</a></div><ul>${week.picks.map(({ map }) => {
    const m = week.maps[map], [s] = passesOn(week, map);
    return `<li><img src="https://assets.ppy.sh/beatmaps/${m.set}/covers/card.jpg" alt=""><div class="map"><a href="/map/${map}">${esc(m.title)}</a><p>${stars(m)} ${s ? `<img src="https://a.ppy.sh/${s.uid}" alt="" width="20" height="20"><b>${esc(byId.get(s.uid).name)}</b> leads, ${n(s.pp)} pp` : over ? 'No passes yet' : 'No passes yet, be the first'}</p></div></li>`;
  }).join('')}</ul></section>`;
}

// The newest bounties, small and without pictures, so the map stays the main thing. Drawn again when the ones from /api/site are in (applySite)
function bountyCards() {
  const list = openNow(site.bounties).filter(b => b.map).slice(0, 3);
  return `<section class="weekly brief" id="new-bounties"${list.length ? '' : ' hidden'}><div class="heading"><h2>Newest bounties</h2><a href="/bounties">All bounties</a></div><ul>${list.map(b => `<li><div class="map"><a href="/bounties/${b.id}" aria-label="${esc(`${b.goal}, ${b.title}`)}">${esc(b.title)}</a><p><b>${esc(b.prize)}</b>${b.also ? ` ${esc(b.also)}` : ''} · ${esc(b.goal)}</p></div></li>`).join('')}</ul></section>`;
}

// ---------- every ranked map, together (data/completion.json: tools/completion.mjs)
let done; // loaded the first time Challenges opens
const pct = (x, of) => x && x * 1000 < of ? 'under 0.1%' : `${(Math.floor(x * 1000 / of) / 10).toFixed(1)}%`; // rounded down, so it never says 100% early
// A map counts as cleared before the next dump if the site has a Nordic top play on it without NoFail,
// or the update found a Nordic pass on its osu! leaderboard
const clearedBy = m => new Set([...(boards.get(m.map) ?? []).filter(s => !s.mods.includes('NF')).map(s => byId.get(s.uid)?.country).filter(Boolean), ...data.cleared?.[m.map] ?? [], ...done.board?.[m.map] ?? []]);
// How many each country has cleared, with those since the dump. Countries gets only them, without all the top plays (newClears in api/_about.js)
function clearedNow() {
  const fresh = done.left.filter(m => clearedBy(m).size), countries = { ...done.countries };
  for (const m of fresh) for (const c of clearedBy(m)) countries[c] = (countries[c] ?? 0) + 1;
  return { fresh, countries };
}
function jumpToLeft() {
  const list = toLeft && document.getElementById(toLeft);
  if (!list || (toLeft === 'help' ? view.land && !clears : toLeft === 'conv-left' && !convertMaps[view.convYear])) return; // that list is still loading
  list.scrollIntoView(); list.focus({ preventScroll: true });
  if (!missingFiles('challenges', []).length) toLeft = false; // the page is drawn once more when those are in
}
function showCompletion() {
  const box = document.getElementById('done');
  if (!box) return;
  if (!done) { json('/data/completion.json').then(d => { done = d; showCompletion(); jumpToLeft(); }, () => { box.innerHTML = '<p class="empty">The numbers didn’t load. Refresh the page to try again.</p>'; }); return; }
  if (view.land && !clears) clearsComing ??= json('/data/clears.json').then(d => { clears = unpackClears(d); showCompletion(); jumpToLeft(); }, () => { clearsComing = null; const list = document.getElementById('land-load'); if (list) { list.textContent = 'The maps didn’t load. Refresh the page to try again.'; list.id = ''; } });
  const y = view.convYear;
  if (y && done.converts?.lists?.includes(y) && !convertMaps[y]) json(`/data/converts/${y}.json`).then(d => { convertMaps[y] = unpackClears(d); showCompletion(); jumpToLeft(); }, () => { const list = document.getElementById('conv-load'); if (list) list.textContent = 'The maps didn’t load. Refresh the page to try again.'; });
  if (loading('best')) return; // it counts the maps in there too, and the page is drawn again when it's in
  const refocus = holdFocus();
  box.innerHTML = completion();
  refocus();
}
// data/clears.json: every ranked map and which countries cleared it, loaded the first time someone picks a country. Its format is in tools/completion.mjs
let clears, clearsComing; // clearsComing: while it's on its way, so it isn't fetched twice
// The star filter, as it's written in the address
const LEFT_STARS = { '0-4': TRY.sr[1].low, '4-6': TRY.sr[1].mid, '6-8': TRY.sr[1].high, '8-up': TRY.sr[1].top };
const starFit = m => !view.stars || LEFT_STARS[view.stars][1](m);
const convertMaps = {}; // the same for converts, by year: data/converts/2024.json
const unpackClears = ({ countries, sets }) => sets.flatMap(([set, artist, title, ranked, diffs]) => diffs.map(([map, diff, sr, len, mask, plays]) => ({ map, set, artist, title, diff, sr, len, ranked, plays, year: ranked.slice(0, 4), by: countries.filter((_, i) => mask & 1 << i) })));
const LEFT_SORTS = {
  easy: ['Lowest stars', (a, b) => a.sr - b.sr], hard: ['Highest stars', (a, b) => b.sr - a.sr], popular: ['Most played on osu!', (a, b) => (b.plays ?? 0) - (a.plays ?? 0)],
  new: ['Newest ranked', (a, b) => (b.ranked ?? b.year).localeCompare(a.ranked ?? a.year)], short: ['Shortest first', (a, b) => a.len - b.len], long: ['Longest first', (a, b) => b.len - a.len],
};
// All in the address, so a list can be shared: /challenges?country=NO&year=2026&sort=hard, and for converts converts=NO-2024 or converts=all-2024
const leftLink = ({ land = view.land, year = view.year, sort = view.sort, stars = view.stars, conv = view.conv, convYear = view.convYear }) => `/challenges${new URLSearchParams({ ...land && { country: land }, ...year && { year }, ...(conv || convYear) && { converts: [conv || 'all', convYear].filter(Boolean).join('-') }, ...stars && { stars }, ...sort !== 'easy' && { sort } }).toString().replace(/^./, '?$&')}`;
function completion() {
  const { fresh, countries } = clearedNow(), nordicLeft = done.left.filter(m => !fresh.includes(m)), { total } = done, cleared = done.cleared + fresh.length;
  // With a country picked, the years and the list are about what that country has left
  const land = view.land, waiting = land && !clears, left = !land ? nordicLeft : waiting ? [] : clears.filter(m => !m.by.includes(land) && !fresh.some(f => f.map === m.map && clearedBy(f).has(land)));
  const perYear = groupBy(left, m => m.year);
  const years = Object.entries(done.years).map(([y, [, t]]) => [y, [t - (perYear.get(y)?.length ?? 0), t]]).sort(([a], [b]) => a - b);
  const year = Object.hasOwn(done.years, view.year) ? view.year : '';
  const meter = (what, x, of, back) => { const text = `${n(x)} of ${n(of)} ${what} cleared`; return `<div class="meter-text"><b>${back ? `<a href="${back}" title="Show all Nordics">${text}</a>` : text}</b><span>${pct(x, of)}</span></div>
    <div class="meter" role="progressbar" aria-label="${what[0].toUpperCase() + what.slice(1)} cleared in the Nordics" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${x}" aria-valuetext="${text}, ${pct(x, of)}"><i style="width:${Math.floor(x * 1000 / of) / 10}%"></i></div>`; };
  const bar = (x, of) => `<span class="bar" aria-hidden="true"><i style="width:${Math.floor(x * 1000 / of) / 10}%"></i></span>`;
  const chosen = (to, on, inside, label, jump) => `<a href="${leftLink(to)}"${jump ? ` data-jump="${jump}"` : ''} aria-label="${label}"${on ? ' aria-current="true"' : ''}>${inside}</a>`;
  // pickLand and pickYear make a row a link that lists its maps. Picking it again undoes it.
  const byCountry = (list, of, pickLand) => `<ul class="rows">${Object.entries(list).sort((a, b) => b[1] - a[1]).map(([c, x]) => `<li><span class="name">${pickLand && x < of ? pickLand(c) : place(c)}</span>${bar(x, of)}<span class="num">${n(x)} · ${pct(x, of)}</span></li>`).join('')}</ul>`;
  const byYear = (list, pickYear) => `<ul class="rows years">${list.map(([y, [c, t]]) => `<li${c === t ? ' class="full"' : ''}><span class="name">${pickYear && c < t ? pickYear(y) : esc(y)}</span>${bar(c, t)}<span class="num">${c === t ? `<span aria-hidden="true">✓ </span><span class="sr">All done, </span>${n(c)} of ${n(t)}` : `${n(c)} of ${n(t)} · <b>${n(t - c)} left</b>`}</span></li>`).join('')}</ul>`;
  // The finished years say the same thing, so they fold away behind the ones still open
  const folded = (list, pickYear) => { const last = list.filter(([, [c, t]]) => c < t)[0]?.[0], doneYears = last ? list.filter(([y]) => y < last) : []; return doneYears.length > 1 ? `${byYear(list.filter(([y]) => y >= last), pickYear)}<details class="rest"><summary>Show ${esc(doneYears[0][0])}–${esc(doneYears.at(-1)[0])}</summary>${byYear(doneYears)}</details>` : byYear(list, pickYear); };
  const per = matchMedia('(max-width: 620px)').matches ? 5 : 10;
  const tools = (sorts, back) => { const now = sorts.includes(view.sort) ? view.sort : 'easy'; return `<div class="tools"><div class="picks">${pick('Sort by', `Sort by: ${LEFT_SORTS[now][0]}`, sorts.map(sort => `<a class="chip" href="${leftLink({ sort })}" aria-current="${sort === now ? 'page' : 'false'}">${LEFT_SORTS[sort][0]}</a>`), now !== 'easy')}${pick('Stars', view.stars ? LEFT_STARS[view.stars][0] : 'Any stars', [['', 'Any stars'], ...Object.entries(LEFT_STARS).map(([k, [label]]) => [k, label])].map(([k, label]) => `<a class="chip" href="${leftLink({ stars: k })}" aria-current="${k === view.stars ? 'page' : 'false'}">${label}</a>`), !!view.stars)}${back.map(([to, label, jump]) => `<a class="chip"${jump ? ` data-jump="${jump}"` : ''} href="${leftLink(to)}">${label}</a>`).join('')}</div></div>`; };
  const row = m => `<li>${cover(m)}<div class="map"><a href="${osuMap(m.set, m.map)}">${esc(m.artist)} – ${esc(m.title)}</a><p>${stars(m)} <b class="diff">${esc(m.diff)}</b>, ${clock(m.len)}</p><p>Ranked ${m.ranked ? shortDay(new Date(m.ranked)) : m.year}${m.plays == null ? '' : ` · ${plural(m.plays, 'play')} on osu!`}</p></div></li>`;
  const rows = (id, maps, pages) => `<ul class="list" id="${id}">${maps.slice(0, pages * per).map(row).join('')}</ul>${maps.length > pages * per ? `<button class="btn more" data-left="${id}">Show more maps</button>` : ''}`;
  const inYear = left.filter(m => !year || m.year === year), list = inYear.filter(starFit).sort(LEFT_SORTS[view.sort][1]);
  const c = done.converts;
  return `<section><h2>Clearing every ranked map</h2><div class="whole">${meter('ranked maps', cleared, total, (land || year) && leftLink({ land: '', year: '' }))}</div>
    <div class="done-grid"><div><h3>By country</h3>${byCountry(countries, total, c => chosen({ land: c === land ? '' : c }, c === land, place(c), `Maps left for ${COUNTRY[c]}`, 'help'))}</div>
    <div><h3>By year ranked${land ? `: ${COUNTRY[land]}` : ''}</h3>${waiting ? '' : `${folded(years, y => chosen({ year: y === year ? '' : y }, y === year, y, `Maps left from ${y}`, 'help'))}`}</div></div>
    <h3 id="help" tabindex="-1">${land ? `Maps left for ${COUNTRY[land]}${year ? `, ${year}` : ''}` : `Help us finish${year ? ` ${year}` : ''}`}</h3>${waiting ? '<p class="soft small" id="land-load">Loading…</p>' : left.length ? `${list.length ? `<p class="soft small">${land ? '' : 'Nobody in the Nordics has cleared these yet. '}${year || view.stars ? `${n(list.length)} of the ${n(left.length)} left` : `${n(left.length)} left`}.${land ? ` New clears can take up to a month to count.` : ''}</p>` : ''}${tools(Object.keys(LEFT_SORTS), [...year ? [[{ year: '' }, 'Show every year', 'help']] : [], ...land ? [[{ land: '' }, 'Show all Nordics', 'help']] : []])}
    ${list.length ? rows('left', list, view.left) : `<p class="empty">${inYear.length ? `None of the ${plural(inYear.length, 'map')} left has those stars.` : `Every map ranked in ${year} has been cleared.`}</p>`}` : '<p class="empty">Every ranked map has been cleared. Well done!</p>'}</section>
    ${c ? convertsPart(c, { meter, byCountry, folded, chosen, tools, rows }) : ''}
    <details class="rest note"><summary>How this is counted</summary><p class="soft small">Counts come from osu!’s monthly data dump of ${shortDay(new Date(done.day))}, plus Nordic top plays on this site and the osu! leaderboards of the maps still left, checked a few times a day. Passes with NoFail don’t count. The dump covers the top ${n(10000)} players and not scores set in lazer, so the real number may be higher.</p></details>`;
}

function convertsPart(c, { meter, byCountry, folded, chosen, tools, rows }) {
  const land = c.lands?.[view.conv] ? view.conv : '', lists = c.lists ?? [], year = lists.includes(view.convYear) ? view.convYear : '';
  const years = Object.entries(c.years).sort(([a], [b]) => a - b).map(([y, [k, t]]) => [y, [land ? c.lands[land][y] ?? 0 : k, t]]);
  const all = convertMaps[year]?.filter(m => land ? !m.by.includes(land) : !m.by.length), maps = all?.filter(starFit), sorts = Object.keys(LEFT_SORTS).filter(s => s !== 'popular');
  maps?.sort(LEFT_SORTS[sorts.includes(view.sort) ? view.sort : 'easy'][1]);
  const pickYear = y => lists.includes(y) ? chosen({ convYear: y === year ? '' : y }, y === year, y, `Converts left from ${y}`, 'conv-left') : y;
  const open = land || year || document.querySelector('#converts details')?.open;
  return `<section id="converts"><h2>Converts</h2><div class="whole">${meter('converts', c.cleared, c.total, (land || year) && leftLink({ conv: '', convYear: '' }))}</div>
    <details${open ? ' open' : ''}><summary>By country and year</summary><div class="done-grid"><div><h3>By country</h3>${byCountry(c.countries, c.total, c.lands && (x => chosen({ conv: x === land ? '' : x }, x === land, place(x), `Converts by year for ${COUNTRY[x]}`)))}</div>
    <div><h3>By year ranked${land ? `: ${COUNTRY[land]}` : ''}</h3>${folded(years, pickYear)}</div></div></details>
    ${year ? `<h3 id="conv-left" tabindex="-1">Converts left${land ? ` for ${COUNTRY[land]}` : ''}, ${year}</h3>${!maps ? '<p class="soft small" id="conv-load">Loading…</p>' : `<p class="soft small">${view.stars ? `${n(maps.length)} of the ${n(all.length)}` : n(maps.length)} left.</p>${tools(sorts, [[{ convYear: '' }, 'Close the list'], ...land ? [[{ conv: '' }, 'Show all Nordics', 'conv-left']] : []])}${maps.length || !all.length ? rows('converts-list', maps, view.leftConv) : `<p class="empty">None of the ${plural(all.length, 'map')} left has those stars.</p>`}`}` : ''}</section>`;
}

// ---------- speedmapping: the round, songs, votes and newly finished rounds from /api/event, older rounds in events.js
const LOGIN = { off: 'Sign-in isn’t switched on yet.', cancelled: 'You cancelled the sign-in. Nothing was shared.', expired: 'That sign-in took too long. Try again.', failed: 'osu! didn’t answer. Try again in a minute.' };
const andList = (all, and = 'and') => [all.slice(0, -1).join(', '), all.at(-1)].filter(Boolean).join(` ${and} `); // A, B and C
const userLink = (id, name) => byId.has(id) ? `<a href="/player/${id}">${named(byId.get(id))}</a>` : `<a href="https://osu.ppy.sh/users/${+id}/fruits">${esc(name)}</a>`;
const roundRow = r => `<li><img src="https://assets.ppy.sh/beatmaps/${r.set}/covers/card.jpg" alt="" loading="lazy"><div><h4>Round ${r.round}: <a href="https://osu.ppy.sh/beatmapsets/${r.set}#fruits">${esc(r.artist)} – ${esc(r.title)}</a></h4>
    <p class="soft small">${shortDay(new Date(r.date))}, ${plural(new Set(r.maps.map(m => m[1])).size, 'mapper')}</p>
    <details><summary>See the ${plural(r.maps.length, 'difficulty', 'difficulties')}</summary><ul>${r.maps.map(([id, uid, name, diff, sr]) => `<li><a href="${osuMap(r.set, id)}">${esc(diff)}</a><span class="small">${stars({ sr })} by ${userLink(uid, name)}</span></li>`).join('')}</ul></details></div></li>`;
const roundRows = () => [...vote?.finished ?? [], ...past].map(roundRow).join('');
const roundNo = () => vote?.round ?? next.round;
function speedmapping() {
  return `<section><h2>Speedmapping</h2><p>Everyone maps the same song for 90 minutes in a Discord voice chat. Afterwards we play all the difficulties together in multiplayer.</p>
    <div class="next"><h3 id="round-title" tabindex="-1">${vote && !noRound() ? `Round ${roundNo()}` : 'Next round'}</h3><p id="round-now">&nbsp;</p>
    <ul class="soft small" id="round-rules" hidden><li>Map the part you think is the peak, or more if you have time. Any difficulty, any AR and CS, any gimmick.</li><li>Put your name in the difficulty name, like a guest difficulty.</li><li>You must be willing to have your map submitted to osu!.</li></ul>
    <div id="songs"></div></div>
    <h3 class="gap">Earlier rounds</h3><ul class="rounds">${roundRows()}</ul></section>`;
}

// tournament history and top lists: one line each, tap to open the rest
const nth = i => i + (['th', 'st', 'nd', 'rd'][i] ?? 'th');
const called = (id, name) => byId.has(id) ? named(byId.get(id)) : esc(name);
const openRow = (year, title, won, inside) => `<li><details><summary><span class="yr">${year}</span><b>${title}</b><span class="won">${won}</span></summary><div class="inside">${inside}</div></details></li>`;
const logRow = (year, name, note, winner, places, foot, extra = '') => openRow(year, esc(name) + (note ? ` <span class="soft">${esc(note)}</span>` : ''), `<span class="mark gold">1st</span> ${winner}`,
  `<ol>${places.map(([i, who]) => `<li><span class="nth">${nth(i)}</span><span>${who}</span></li>`).join('')}</ol>${extra}<p class="soft small">${foot.filter(Boolean).join(' ')}</p>`);
const and = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
const world = () => {
  const people = ids => ids.map(id => userLink(id, cupNames[id])).join(', '), placed = f => /^\d/.test(f) ? `${f} place` : f;
  const best = worldCups.flatMap(w => w.teams.filter(t => /^\d/.test(t[1])).map(([c, f]) => [parseInt(f), c, w.year])).sort((x, y) => x[0] - y[0] || x[2] - y[2]);
  return `<section><h2>Nordics at the World Cup</h2><p>Best finish at the osu!catch World Cup: <b>${nth(best[0][0])} place</b>, by ${and(best.filter(x => x[0] === best[0][0]).map(([, c, y]) => `${COUNTRY[c]} in ${y}`))}.</p>
    <ul class="log cwc">${worldCups.map(w => openRow(w.year, w.teams.filter(t => t[1] === w.teams[0][1]).map(t => `<span>${place(t[0])}</span>`).join(' '), placed(w.teams[0][1]),
      `<ul>${w.teams.map(([c, f, ids]) => `<li><b>${place(c)}</b> <span class="soft">${placed(f)}</span><p>${people(ids)}</p></li>`).join('')}</ul><p class="soft small">${w.casters ? `Commentary by ${people(w.casters)}. ` : ''}<a href="https://osu.ppy.sh/wiki/en/Tournaments/CWC/${w.year}">World Cup page</a></p>`)).join('')}</ul></section>`;
};
const cups = () => `<section><h2>Tournament history</h2><ul class="log">${tournamentsPast.map(t => {
  const people = x => x.players ?? [x], list = (x, f) => people(x).map(u => f(u[0], u[1])).join(', ');
  return logRow(t.year, t.name, t.note, list(t.top[0], called),
    t.top.map((x, i) => [i + 1, list(x, userLink) + (x.team || x[2] ? ` <span class="soft small">${x.team ? `as ${esc(x.team)}` : `then ${esc(x[2])}`}</span>` : '')]),
    [t.hosts.length && `Hosted by ${t.hosts.map(u => esc(u[1])).join(', ')}.`, cupSlug(t) && `<a href="/cup/${cupSlug(t)}">Mappools and results</a>`, `<a href="${t.url}">Tournament page</a>`, t.bracket && `<a href="${t.bracket}">Bracket</a>`]);
}).join('')}</ul></section>`;
// Other osu!catch tournaments on wyBin that Nordic players were in, newest first. From data/entries.json, looked up once on 25 December 2026.
// place: 1 to 3, from the podium or the last matches on wyBin, only where that was certain. signedUpOnly: on the player list of a team tournament, but never on a team, so left out here
const podiumOf = t => [1, 2, 3].map(i => [i, t.nordic.filter(p => p.place === i)]).filter(([, l]) => l.length);
const elsewhere = () => {
  if (loading('entries')) return '<section><h2>Nordics in other tournaments</h2><p class="empty">Loading…</p></section>';
  if (!data.entries) return `<section><h2>Nordics in other tournaments</h2><p class="empty">${NOT_LOADED}</p></section>`;
  const list = data.entries.list.map(t => ({ ...t, nordic: t.nordic.filter(p => !p.signedUpOnly) })).filter(t => t.nordic.length && !t.cancelled), size = view.pages * 10;
  return `<section><h2>Nordics in other tournaments</h2><p>${plural(list.length, 'osu!catch tournament')} on wyBin, as of ${shortDay(new Date(data.entries.checked))}. Some podiums are missing.</p>
    <ul class="log">${list.slice(0, size).map(t => openRow(t.start.slice(0, 4), esc(t.name), plural(t.nordic.length, 'Nordic player') + (podiumOf(t).length ? `<br><span class="mark${podiumOf(t)[0][0] === 1 ? ' gold' : ''}">${and(podiumOf(t).map(([i]) => nth(i)))} place</span>` : ''),
    `${podiumOf(t).length ? `<ol>${podiumOf(t).map(([i, l]) => `<li><span class="nth">${nth(i)}</span><span>${l.map(p => userLink(p.id, p.name)).join(', ')}${l[0].team ? ` <span class="soft small">team ${esc(l[0].team.replace(/^team /i, ''))}</span>` : ''}</span></li>`).join('')}</ol>` : ''}<ul>${Object.keys(COUNTRY).map(c => [c, t.nordic.filter(p => p.flag === c)]).filter(([, l]) => l.length).map(([c, l]) => `<li><b>${place(c)}</b><p>${l.map(p => userLink(p.id, p.name)).join(', ')}</p></li>`).join('')}</ul>
      <p class="soft small">${t.players} players in total. Started ${shortDay(new Date(t.start))}. <a href="https://wybin.xyz/${encodeURIComponent(t.slug)}/home">Tournament page</a></p>`)).join('')}</ul>${more(list.length, size, 'Show older')}</section>`;
};
// One of our cups on wyBin, a stage at a time: who won each match, and the maps. From data/cups.json, saved by tools/cups.mjs
function cupStage(c, g, last) {
  const name = s => s.team ? `${esc(s.team)}<small>${s.players.map(p => userLink(...p)).join(', ')}</small>` : userLink(...s.players[0]);
  const sideOf = (m, i) => `<span class="foe${m.won === i ? ' won' : ''}">${name(c.sides[i === 1 ? m.a : m.b])}${m.won === i ? '<span class="sr"> won</span>' : ''}</span>`;
  const list = l => `<ul class="list matches">${l.map(m => `<li>${sideOf(m, 1)}<span class="num${m.score ? '' : ' soft small'}">${m.score ? m.score.join('–') : 'walkover'}</span>${sideOf(m, 2)}${m.lobby ? `<a class="small" href="${m.lobby}">Lobby</a>` : ''}</li>`).join('')}</ul>`;
  const upper = g.matches.filter(m => !m.lower), lower = g.matches.filter(m => m.lower);
  const results = lower.length && upper.length ? `<h3>${last ? 'Grand final' : 'Winners bracket'}</h3>${list(upper)}<h3 class="gap">Losers bracket</h3>${list(lower)}` : list(g.matches);
  return `${g.matches.length ? `<section><h2>Results</h2>${results}</section>` : g.lobbies ? `<section><h2>Lobbies</h2><p class="lobbies">${g.lobbies.map(([x, url], i) => `<a href="${url}">Lobby ${esc(x || i + 1)}</a>`).join(' ')}</p></section>` : ''}
    <section><h2>Mappool</h2><ul class="list pool">${g.pool.map(m => `<li><b class="slot">${esc(m.slot)}</b>${cover(m)}<div class="map"><a href="${osuMap(m.set, m.map)}">${esc(m.name.replace(' - ', ' – '))}</a><p>${stars(m)} ${esc(m.diff)}, ${clock(m.len)}, by ${esc(m.by)}${m.custom ? ', custom map' : ''}</p></div></li>`).join('')}</ul>
    <p class="soft small">Star ratings and lengths include the mods of the slot.</p></section>`;
}
// ---------- the tabs of the leaderboard, and next to them a flag for each country to pick
// Players keeps the way it's sorted, and Players, Stats and the year keep the country
const boardTabs = (at, flags = '') => {
  const by = at === 0 && view.by !== 'pp' ? { by: view.by } : {}, country = [0, 2, 3, -1].includes(at) && view.country !== 'all' ? { country: view.country } : {};
  const to = (path, q) => `${path}${`${new URLSearchParams(q)}`.replace(/^./, '?$&')}`;
  return `<div class="board"><div class="tabs" role="group" aria-label="Show">${[[to('/leaderboard', { ...by, ...country }), 'Players'], ['/countries', 'Countries'], [to('/stats', country), 'Stats'], ...thisYear() >= firstYear ? [[to(`/year/${thisYear()}`, country), thisYear()]] : []].map(([to, label], i) => `<a href="${to}" aria-current="${i === at ? 'page' : 'false'}">${label}</a>`).join('')}</div>${flags}</div>`;
};
const flagRow = to => `<div class="flags" role="group" aria-label="Country">${['all', ...lands()].map(c => `<a href="${to(c)}" aria-current="${view.country === c ? 'page' : 'false'}"${c === 'all' ? '>All' : ` title="${COUNTRY[c]}">${flag(c)}<span class="sr">${COUNTRY[c]}</span>`}</a>`).join('')}</div>`;

// ---------- the countries against each other (/countries)
const total = (list, x) => list.reduce((a, p) => a + (x(p) || 0), 0);
// A small chart each: its name, who or what it covers, and what a country has, from its players
const LANDS = {
  pp: { head: 'Total pp', note: () => `The top ${n(1000)} in each country`, of: list => total(list, p => p.pp) },
  gains: { head: 'pp gained', note: () => `The top 50, ${gainSpan(gainsSince() ?? data.updated)}`, of: (list, c) => total(gained().filter(g => g.p.country === c), g => g.x), say: x => `+${n(x)}` },
  firsts: { head: 'Global #1s', note: () => 'The top 100, and players who signed in', of: list => total(list, p => p.firsts) },
  cleared: { head: 'Ranked maps cleared', note: () => done ? `The global top ${n(10000)}, out of ${n(done.total)} maps` : '', of: (list, c) => done ? clearedNow().countries[c] ?? 0 : 0 },
};
const landLink = c => `<a class="land" href="/leaderboard?country=${c}">${flag(c)}<span>${COUNTRY[c]}</span></a>`;
// A flag stood up as a column, as tall as its share of the best one. Too low for the flag, it's only its colour
const FLAG_COLOUR = { NO: '#ef2b2d', SE: '#006aa7', FI: '#003580', DK: '#c60c30', IS: '#003897', FO: '#ed2939', GL: '#d00c33', AX: '#0053a5', SJ: '#ef2b2d', BV: '#ef2b2d' };
function landCharts() {
  const teams = [...groupBy(data.players.filter(p => !p.below), p => p.country)].map(([c, all]) => ({ c, list: [...all].sort((a, b) => b.pp - a.pp) })).map(t => ({ ...t, ten: total(t.list.slice(0, 10), p => p.pp) })).sort((a, b) => b.ten - a.ten);
  const column = ({ c, ten }) => {
    const share = ten / teams[0].ten;
    return `<li><a href="/leaderboard?country=${c}" aria-label="${COUNTRY[c]}, ${n(ten)} pp"><b class="num"><span class="opt">${n(ten)}</span><span class="ph">${ten < 1000 ? n(ten) : `${(ten / 1000).toFixed(ten < 10000 ? 1 : 0)}k`}</span></b><span class="pole" style="--share:${share.toFixed(4)};background:${FLAG_COLOUR[c]}">${share < .12 ? '' : `<svg viewBox="0 0 23.4 33.4" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><image href="/flags/${c}.svg" width="36" height="36" transform="matrix(0 1 -1 0 29.7 -1.3)"/></svg>`}</span><span class="foot">${flag(c)}<span class="opt">${COUNTRY[c]}</span></span></a></li>`;
  };
  const card = s => {
    const rows = teams.map(({ c, list }) => ({ c, x: s.of(list, c) })).filter(r => r.x > 0).sort((a, b) => b.x - a.x);
    return `<section><h3>${s.head}</h3><p class="soft small">${s.note()}</p>${rows.length ? `<ul>${rows.map(({ c, x }) => `<li>${landLink(c)}<span class="bar" aria-hidden="true"><i style="width:${Math.floor(x * 1000 / rows[0].x) / 10}%"></i></span><b class="num">${(s.say ?? n)(x)}</b></li>`).join('')}</ul>` : '<p class="soft small">Nothing yet.</p>'}</section>`;
  };
  return `<section class="poles"><h2>Top 10 players, combined pp</h2><ol>${teams.map(column).join('')}</ol></section>
    <div class="lands">${Object.entries(LANDS).filter(([k]) => k !== 'firsts' || !site.feedOff.includes('global')).map(([, s]) => card(s)).join('')}</div>`;
}

// ---------- what everyone plays, and since when (/stats), from data/stats.json (tools/stats.mjs)
const STYLE = ['Converts', 'No mods', 'HD', 'HR', 'DT', 'EZ']; // the order in tools/stats.mjs
function statCharts(asked) {
  const c = view.country, { totals, players, style, years, maps } = data.stats, mine = years[c] ?? [], from = years.all[0]?.[0], to = new Date(data.updated).getUTCFullYear();
  const link = q => `/stats${`${new URLSearchParams({ ...c !== 'all' && { country: c }, ...q })}`.replace(/^./, '?$&')}`;
  const sums = () => { const [fruit, seconds, plays] = totals[c]; return `<dl class="facts totals">${Object.entries({ 'Fruit caught': fruit, 'Hours played': seconds / 3600, Plays: plays, 'Fruit a minute': seconds ? fruit / (seconds / 60) : 0 }).map(([k, x]) => `<div><dt>${k}</dt><dd>${x > 0 && x < 10 ? x.toFixed(1) : n(x)}</dd></div>`).join('')}</dl>`; };
  const card = (name, i) => {
    const rows = lands().map(land => [land, style[land]?.[i] ?? -1]).sort((a, b) => b[1] - a[1]), most = rows[0][1]; // -1: too few top plays to say
    return `<section><h3>${name}</h3><ul>${rows.map(([land, x]) => `<li${c === 'all' || c === land ? '' : ' class="off"'}><a class="land" href="/stats?country=${land}">${flag(land)}<span>${COUNTRY[land]}</span></a><span class="bar" aria-hidden="true">${x > 0 ? `<i style="width:${Math.floor(x / most * 1000) / 10}%"></i>` : ''}</span><b class="num">${x < 0 ? '–' : `${Math.round(x)}%`}</b></li>`).join('')}</ul></section>`;
  };
  const row = ([uid, name, land, id, pp, mods]) => { const [set, title, diff] = maps[id]; return `<li>${cover({ set })}<div class="map"><a href="/map/${id}">${esc(title)}</a><p>${esc(diff)}</p></div><span class="by">${c === 'all' ? `${flag(land)} ` : ''}<a href="/player/${uid}">${esc(name)}</a></span><span class="side"><span class="pp">${n(pp)} pp</span>${mods ? `+${modLine(mods)}` : 'No mods'}</span></li>`; };
  const at = new Map(mine.map(([year, count, best]) => [year, { count, best }])), year = at.has(+asked) ? +asked : mine.at(-1)?.[0], most = Math.max(...mine.map(y => y[1]));
  const bar = y => {
    const count = at.get(y)?.count ?? 0, inside = `<b>${count ? n(count) : ''}</b><i${count ? '' : ' class="none"'} style="--part:${(count / most).toFixed(3)}"></i><span><span class="opt">${y}</span><span class="ph">’${String(y).slice(2)}</span></span>`;
    return `<li>${count ? `<a href="${link({ year: y })}" aria-label="${y}, ${plural(count, 'play')}" aria-current="${y === year}">${inside}</a>` : inside}</li>`;
  };
  if (!totals?.[c] && !mine.length) return `<p class="empty">Nobody in ${inCountry(c)} is on the leaderboard yet.</p>`;
  return `${totals?.[c] ? sums() : ''}
    <section><h2>What each country plays</h2><div class="lands">${STYLE.map(card).join('')}</div></section>
    ${mine.length ? `<section><h2>When our top plays were set</h2><ol class="when years">${Array.from({ length: to - from + 1 }, (_, i) => bar(from + i)).join('')}</ol><h3>Still in our top plays from ${year}</h3><ol class="plays">${at.get(year).best.map(row).join('')}</ol></section>` : ''}
    <p class="soft small">The charts count the top plays of ${plural(players.all, 'player')}.</p>`;
}

// ---------- a whole year (/year/2027), from data/years/2027.json (tools/year.mjs)
const thisYear = () => new Date().getUTCFullYear();
const yearFile = y => `years/${y}`;
// The year in an address, or the newest one with a page. Nothing for a year without one
const yearIn = (y = '') => { const last = Math.max(firstYear, thisYear()); return !y ? last : /^\d{4}$/.test(y) && y >= firstYear && y <= last ? +y : null; };
const signed = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${n(Math.abs(x))}`;
// How to sort: its name over the column and on the button, what it shows, who it covers, and what nobody has done yet. Those with a "none" leave out everyone without any
const YEAR_SORTS = {
  pp: { head: 'pp gained', say: signed },
  climb: { head: 'Climbed', say: signed, note: 'On the global ranking.' },
  hours: { head: 'Hours', say: n },
  plays: { head: 'Plays', say: n },
  tops: { head: 'Top plays', say: n, note: COLLECTED, none: 'has a new top play yet' },
  weekly: { head: 'Weekly', say: n, note: 'Covers the top 25 in each country, and players who signed in here.', none: 'has passed a weekly map yet' },
  cups: { head: 'Podiums', say: n, note: 'Top 3 in a tournament.', none: 'has been on a podium yet' },
  best: { head: 'Best play', say: n, note: COLLECTED, none: 'has a new top play yet' },
  firsts: { head: '#1s', say: n, note: COLLECTED, none: 'has a new global #1 yet' },
};
const yearSorts = () => Object.entries(YEAR_SORTS).filter(([k]) => k !== 'firsts' || !site.feedOff.includes('global'));
// Everyone's podiums that year, the World Cup too: osu! id -> [[place, tournament], …]
function yearCups(y) {
  const out = new Map(), add = (id, i, name) => out.set(id, [...(out.get(id) ?? []), [i, name]]);
  for (const c of worldCups.filter(c => c.year === y)) for (const [, finish, ids] of c.teams) if (/^[123]/.test(finish)) for (const id of ids) add(id, parseInt(finish), 'World Cup');
  for (const t of tournamentsPast.filter(t => t.year === y)) t.top.forEach((x, i) => { for (const [id] of x.players ?? [x]) add(id, i + 1, t.name); });
  for (const t of data.entries?.list ?? []) if (!t.cancelled && t.start.startsWith(`${y}-`)) for (const p of t.nordic) if (p.place) add(p.id, p.place, t.name);
  return out;
}
const yearPlayers = y => {
  const cups = files.entries === 'ready' ? yearCups(y) : null;
  return data.years[y].players.map(([id, name, country, pp, was, rank, hours, plays, tops, best, firsts, weekly, since]) => ({ p: byId.get(id) ?? { id, name, country, away: true }, pp, climb: was && rank ? was - rank : null, was, rank, hours, plays, tops, best: best ? best[1] : tops == null ? null : 0, play: best, firsts, weekly, since, cups: cups && (cups.get(id)?.length ?? 0), won: cups?.get(id) }));
};
// A map in the year's file. A year that is over links to osu!: by then the map can have left the top plays here
const yearMap = (f, [id, , mods]) => `<a href="${f.final ? osuMap(f.maps[id][1], id) : `/map/${id}`}">${esc(f.maps[id][0])}</a>${mods ? ` <span class="soft">+${modLine(mods)}</span>` : ''}`;
// A column to sort by: its name is the link where every column fits, else there is a button for it above the table
const sortHead = (k, head, on, to) => `<th class="r${on ? '' : ` opt y-${k}`}"${on ? ' aria-sort="descending"' : ''}><a href="${to}" aria-label="Sort by ${head}"${on ? ' aria-current="true"' : ''}>${on ? '<span class="caret" aria-hidden="true"></span>' : ''}${head}</a><span>${head}</span></th>`;
// The page sorted another way, or for another country
const yearTo = (y, { by = view.by, country = view.country }) => `/year/${y}${new URLSearchParams({ ...by !== 'pp' && { by }, ...country !== 'all' && { country } }).toString().replace(/^./, '?$&')}`;
function yearRows(y) {
  const by = view.by, { say, note, none } = YEAR_SORTS[by], every = view.country === 'all', size = view.pages * 20, f = data.years[y];
  const list = yearPlayers(y).filter(r => (every || r.p.country === view.country) && (none ? r[by] > 0 : r[by] != null)).sort((a, b) => b[by] - a[by]);
  const nobody = by === 'cups' && files.entries === 'failed' ? NOT_LOADED : `Nobody ${every ? 'here' : `in ${inCountry(view.country)}`} ${none ?? 'is on the list yet'}.`; // under the column names, so you can pick another one
  const under = r => by === 'best' ? yearMap(f, r.play) : by === 'cups' ? r.won.map(([i, name]) => `${nth(i)} in ${esc(name)}`).join(', ') : by === 'climb' ? `#${n(r.was)} to #${n(r.rank)}` : by === 'pp' && r.since ? `since ${dayMonth(r.since, 'short')}` : '';
  const cell = (r, k) => `<td class="r ${k === by ? 'pp' : `opt y-${k}`}">${r[k] == null || k === 'best' && !r[k] ? '–' : YEAR_SORTS[k].say(r[k])}</td>`;
  return `<table class="year"><thead><tr><th>#</th><th>Player</th>${yearSorts().map(([k, s]) => sortHead(k, s.head, k === by, yearTo(y, { by: k }))).join('')}</tr></thead><tbody>
    ${!list.length ? `<tr><td class="soft" colspan="${2 + yearSorts().length}">${nobody}</td></tr>` : ''}${list.slice(0, size).map((r, i) => `<tr class="${rowClass(r.p, myId())}"><td class="pos">${i + 1}</td><td>${who(r.p, `${every ? `<span class="opt">${flag(r.p.country)} </span>` : ''}${named(r.p)}${phoneFlag(r.p)}`, under(r))}</td>${yearSorts().map(([k]) => cell(r, k)).join('')}</tr>`).join('')}
    </tbody></table>${note ? `<p class="soft small covers">${note}</p>` : ''}${more(list.length, size, 'Show more players')}`;
}
// The best ones per specialty of the vote, and who came furthest. No verdict: that is up to the voters
function yearBest(y) {
  const f = data.years[y], all = yearPlayers(y), by = new Map(all.map(r => [r.p.id, r]));
  const card = (title, rows) => `<section><h3>${title}</h3>${rows.length ? `<ol>${rows.join('')}</ol>` : '<p class="soft small none">Nobody yet.</p>'}</section>`;
  const row = (p, i, under, side) => `<li class="${rowClass(p, myId())}"><span class="soft">#${i + 1}</span>${who(p, named(p), under)}<span class="pp">${side}</span></li>`;
  const top = k => all.filter(r => r[k] > 0 && f.top.includes(r.p.id)).sort((a, b) => b[k] - a[k]).slice(0, 5);
  const places = r => `#${n(r.was)} to #${n(r.rank)}`;
  return `<section><h2>Best plays</h2><div class="race">${Object.entries({ nm: 'No mods', hd: 'HD', hr: 'HR', dt: 'DT', fl: 'FL', convert: 'Converts' }).map(([k, title]) => card(title, (f.kinds[k] ?? []).filter(s => by.has(s[0])).map((s, i) => row(by.get(s[0]).p, i, yearMap(f, s.slice(1)), `${n(s[2])} pp`)))).join('')}</div></section>
    <section><h2>Most improved</h2><p>In the Nordic top 100.</p><div class="race">${card('Most pp gained', top('pp').map((r, i) => row(r.p, i, r.since ? `since ${dayMonth(r.since, 'short')}` : r.climb == null ? '' : places(r), `+${n(r.pp)} pp`)))}${card('Biggest climb', top('climb').map((r, i) => row(r.p, i, places(r), `+${n(r.climb)}`)))}${card('Most new top plays', top('tops').map((r, i) => row(r.p, i, r.play ? yearMap(f, r.play) : '', n(r.tops))))}</div></section>`;
}
// One player's year in a line, for the vote
function yearLine(id, y) {
  const f = data.years?.[y], r = f?.players.find(p => p[0] === id), firsts = !site.feedOff.includes('global') && r?.[10];
  if (!f) return loading(yearFile(y)) ? 'Loading…' : '';
  return r ? [r[3] != null && `${signed(r[3])} pp`, r[6] != null && plural(Math.round(r[6]), 'hour'), firsts && plural(firsts, 'global #1')].filter(Boolean).join(', ') || `No numbers for ${y}` : `No numbers for ${y}`;
}
const yearLink = (y, away) => y >= firstYear ? `<a href="/year/${y}"${away ? ' target="_blank" rel="noopener"' : ''}>See everyone’s ${y}</a>` : '';

// ---------- the yearly vote (api/ballot.js)
let idle; // data/idle.json: who hasn't played osu!catch in a year, since 2027
let editing = false; // someone who has voted opened their list again
let poll, picks, best; // its last answer, the list being made: [[osu! id, name], …], best first, and what's typed for each specialty: { hr: 'name' }
const PICKS = 10, sameAs = (a, b) => String(a.map(x => x[0])) === String(b.map(x => x[0]));
// The list the site has, without what was changed since
function asSent() { picks = poll.now?.mine ?? []; best = Object.fromEntries(Object.entries(poll.now?.best ?? {}).map(([k, x]) => [k, x[1]])); editing = false; }
async function askPoll(body) {
  try {
    const r = await fetch('/api/ballot', body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
    if (r.ok) { const fresh = !picks || body?.do === 'vote' || d.now?.year !== poll?.now?.year || d.now && sent(poll.now); poll = d; if (fresh) asSent(); watchClosing(); }
    return d.error ?? '';
  } catch { return 'That didn’t go through. Check your connection and try again.'; }
}
// A ballot that isn't sent yet is kept in this tab, so a refresh doesn't empty it
let restored;
function restoreDraft(now) {
  if (restored) return;
  restored = true;
  try { const d = JSON.parse(sessionStorage.getItem('ballot')); if (d?.user === myId() && d.year === now.year) ({ picks, best } = d); } catch { /* no storage, or nothing readable in it */ }
}
function keepDraft(now) {
  try { sent(now) ? sessionStorage.removeItem('ballot') : sessionStorage.setItem('ballot', JSON.stringify({ user: myId(), year: now.year, picks, best })); } catch { /* then it lasts until the page is closed */ }
}
// Whether the list on screen is the one the site has
const sent = now => sameAs(picks, now.mine) && Object.keys(specialists).every(k => (best[k] ?? '').trim() === (now.best[k]?.[1] ?? ''));
let polling;
const firstPoll = () => polling ??= askPoll().finally(() => { polling = null; });
// "12 days, 5 hours", and on the last day "5 hours, 12 minutes". Kept going by the timer at the end of this file
const countdown = iso => {
  const m = Math.max(0, Math.floor((new Date(iso) - Date.now()) / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return d ? `${plural(d, 'day')}, ${plural(h, 'hour')}` : h ? `${plural(h, 'hour')}, ${plural(m % 60, 'minute')}` : m ? plural(m, 'minute') : 'less than a minute';
};
const untilWhen = iso => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
const pickRow = ([id, name], i) => `<li><span class="nth">${nth(i + 1)}</span>${who(byId.get(id) ?? { id, name, away: true }, APART.has(id) && byId.has(id) ? marked(byId.get(id)) : called(id, name), poll.now.year >= firstYear ? yearLine(id, poll.now.year) : '')}<span class="soft small worth">${plural(PICKS - i, 'point')}</span><span class="moves">${[[-1, 'up', 'Move up', !i], [1, 'down', 'Move down', i === picks.length - 1]].map(([by, way, label, off]) => `<button class="fold ${way}" type="button" data-move="${i}" data-by="${by}" aria-label="${label}: ${esc(name)}"${off ? ' disabled' : ''}><span class="caret" aria-hidden="true"></span></button>`).join('')}<button class="plain" type="button" data-unpick="${i}"><span class="word">Remove</span><span class="sr"> ${esc(name)}</span></button></span></li>`;
// How many specialists have a name so far
const filled = () => { const some = Object.values(best).filter(x => x.trim()).length; return some ? `${some} of ${Object.keys(specialists).length} filled in` : ''; };
function pollForm(now, miss) {
  if (!session.user) return session.ready ? `<p>Open to all Nordic players, and the top ${n(voteRank)} from global rankings.</p><a class="btn main" href="/api/login" style="margin-top:.75rem">Sign in with osu! to vote</a>${signNote('', ', rank')}` : '';
  if (now.barred) return `<p>From outside the Nordic countries, only the top ${n(voteRank)} of osu!catch can vote.</p>`;
  const empty = PICKS - now.mine.length; // a short list gets a nudge to fill it up
  if (now.mine.length && !editing) return empty
    ? `<h3 id="voted" class="room" tabindex="-1">You voted for ${plural(now.mine.length, 'player')}. <span>There’s room for ${empty} more.</span></h3><p class="soft"><b>Your vote already counts.</b> You can add or change picks until voting closes.</p><button class="btn main" type="button" data-edit>${empty === 1 ? 'Add one more player' : 'Add more players'}</button>`
    : '<h3 id="voted" tabindex="-1">You’ve voted</h3><p>Changed your mind? You can edit your picks until voting closes.</p><button class="btn" type="button" data-edit>Edit my picks</button>';
  const left = PICKS - picks.length;
  return `<p class="soft small" id="how" tabindex="-1">Pick up to ${PICKS} players, best first. Your picks are secret.${poll.now.year >= firstYear ? '' : ' <a href="/leaderboard" target="_blank" rel="noopener">See the leaderboard</a>'}</p>
    ${picks.length ? `<ol class="ballot">${picks.map(pickRow).join('')}</ol>` : ''}
    ${left ? `<form id="pick-form"><label for="pick">${picks.length ? `Your ${nth(picks.length + 1)} place` : 'Your 1st place'}</label><div><input id="pick" data-list="voted" autocomplete="off" placeholder="Search all players"${miss ? ' aria-describedby="pick-miss"' : ''}><button class="btn">Add</button></div>${miss ? `<p id="pick-miss" class="miss" role="alert">${miss.html ?? esc(miss)}</p>` : ''}</form>` : ''}
    <details id="specialists"><summary>Specialists (optional) <span class="soft small" id="filled">${filled()}</span></summary><div class="fields">${Object.entries(specialists).map(([k, label]) => `<label>${label}<input data-best="${k}" data-list="others" autocomplete="off" maxlength="40" placeholder="Search all players" value="${esc(best[k] ?? '')}"></label>`).join('')}</div></details>
    <div class="cast">${castRow(now)}</div>`;
}
const castRow = now => {
  const voted = now.mine.length, saved = sent(now);
  return `<button class="btn main" type="button" data-cast${saved ? ' disabled' : ''}>${!picks.length && voted ? 'Take back my vote' : voted ? 'Save changes' : 'Send my vote'}</button>${voted ? '<button class="btn" type="button" data-keep>Cancel</button>' : ''}<span class="soft small" id="cast-said" tabindex="-1">${!saved ? !picks.length && voted ? 'This takes back your specialists too.' : voted ? 'You have changes that aren’t saved.' : 'Not sent yet.' : ''}</span>`;
};
// Someone who isn't part of the vote any more: a few kind words instead of an error
const missed = id => remembered[id]?.last < poll?.now?.year;
const still = id => !!idle?.[poll?.now?.year]?.includes(id);
// Why someone can't be picked, or nothing
const whyNot = p => missed(p.id) ? kindWords(p.id) : still(p.id) ? { html: `${esc(p.value)} hasn’t played osu!catch in ${poll.now.year}, so they can’t be picked.` } : null;
const kindWords = id => ({ html: remembered[id].text.replace('his profile', `<a href="/player/${id}">his profile</a>`) });
function castVote() {
  const now = poll.now, ids = {}, back = !picks.length && now.mine.length, waiting = document.getElementById('pick')?.value.trim();
  if (waiting) return missPick(`“${waiting}” isn’t on your list yet. Press Add first, or empty the box.`); // or they'd think that name counted
  if (!picks.length && !back) return drawPoll('Pick at least one player for the top 10 first.', '', '#pick');
  if (!back) for (const [k, typed] of Object.entries(best)) {
    const name = typed.trim(), same = x => x.toLowerCase() === name.toLowerCase();
    if (!name) continue;
    const no = LISTS.players().filter(o => same(o.value)).map(whyNot).find(Boolean);
    if (no) return drawPoll('', no, `[data-best="${k}"]`);
    const id = now.best[k]?.[1] === name ? now.best[k][0] : LISTS.others().find(o => same(o.value))?.id;
    if (!id) return drawPoll(`${specialists[k]}: ${same(session.user.name) ? 'you can’t vote for yourself.' : loading('players') ? 'still loading the players. Try again in a moment.' : `“${name}” isn’t in the top ${n(1000)} of a Nordic country. Check the spelling.`}`, '', `[data-best="${k}"]`);
    ids[k] = id;
  }
  changePoll({ do: 'vote', year: now.year, picks: picks.map(x => x[0]), best: ids }, back ? 'Your vote is taken back.' : '', back ? '#poll-said' : '#voted');
}
// Opening and closing it, on the Admin page under Events
function voteAdmin(error = '', said = '') {
  if (!poll?.admin) return `<p class="empty" role="status">${error ? 'The vote didn’t load. Refresh the page to try again.' : 'Loading…'}</p>`;
  const { now, years, waiting: [waits] } = poll, last = now ?? waits;
  return `${adder(now ? 'Change<span class="sr"> when it closes</span>' : 'New vote', `<form id="poll-form" class="fields">${now ? '' : `<label>Year<select name="year">${years.map(y => `<option${y === (new Date().getMonth() < 6 ? years[1] : years[0]) ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`}
      <label>Closes, in your own time zone<input name="closes" type="datetime-local" required value="${now ? localTime(now.closes) : ''}"></label>
      ${now ? '' : '<p class="soft small">Opening a year that has results hides them again, and keeps its votes.</p>'}<button class="btn main">${now ? 'Save' : 'Open the vote'}</button></form>`, !!error)}
    <p class="${error ? 'miss' : 'soft'}" role="status" id="poll-said" tabindex="-1">${esc(error || said)}</p>
    ${last ? facts([
      ['Year', `<a href="/events/votes">${last.year}</a>`],
      now ? ['Closes', `In <time id="closes-in" datetime="${esc(now.closes)}" title="${untilWhen(now.closes)}">${countdown(now.closes)}</time>`, `<button class="plain" type="button" data-close="${now.year}">Close it now</button>`] : ['Closed', 'Only admins see the results', `<button class="plain" type="button" data-show="${waits.year}">Show them to everyone</button>`],
      ['Votes', n(last.votes)],
    ]) : '<p class="empty">No vote is open right now.</p>'}`;
}
function drawVoteAdmin(error, said, focus) {
  const box = document.getElementById('vote-admin'), typed = document.querySelector('#poll-form [name=closes]')?.value;
  if (!box) return;
  box.innerHTML = voteAdmin(error, said);
  if (error && typed) document.querySelector('#poll-form [name=closes]').value = typed;
  if (focus) focusOn(box.querySelector(focus));
}
// miss: what's wrong with the name in the box, said right under it
const missPick = miss => drawPoll('', '', '#pick', miss);
function drawPoll(error = '', said = '', focus, miss = '') {
  const box = document.getElementById('poll');
  if (!box) return drawVoteAdmin(error, said, focus);
  closeOptions(); // they belong to a text box that is about to be replaced
  const typed = document.getElementById('pick')?.value ?? '', special = document.getElementById('specialists')?.open, { now, admin, waiting: [waits] = [] } = poll ?? {}, voting = now && session.user && !now.barred;
  if (voting) { restoreDraft(now); keepDraft(now); if (!sent(now)) editing = true; }
  box.innerHTML = `${now ? `<section><h2>Top 10 Nordic players of ${now.year}</h2><p>Closes in <b><time id="closes-in" datetime="${esc(now.closes)}" title="${untilWhen(now.closes)}">${countdown(now.closes)}</time></b> (${new Date(now.closes).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}). ${now.votes ? plural(now.votes, 'vote') : 'No votes yet'}. ${yearLink(now.year, true)}</p><div class="next">${pollForm(now, miss)}<p class="${error ? 'miss' : 'soft small'}" role="status" id="poll-said" tabindex="-1">${said.html ?? esc(error || said)}</p></div></section>`
    : waits ? `<section><h2>The yearly vote</h2><p id="poll-closed" tabindex="-1">Voting for ${waits.year} has closed. ${plural(waits.votes, 'person', 'people')} voted. ${admin ? 'Only admins can see the results, in the list below.' : 'The results come out in a video first, and show here after that.'} ${yearLink(waits.year)} ${esc(said)}</p>${error ? `<p class="miss" role="status" id="poll-said" tabindex="-1">${esc(error)}</p>` : ''}</section>` : error ? '<section><h2>The yearly vote</h2><p class="empty" role="alert">The vote didn’t load. Refresh the page to try again.</p></section>' : said ? `<section><h2>The yearly vote</h2><p role="status" id="poll-said" tabindex="-1">${esc(said)}</p></section>` : ''}`;
  if (special && document.getElementById('specialists')) document.getElementById('specialists').open = true;
  if (document.getElementById('pick')) document.getElementById('pick').value = typed;
  const list = document.getElementById('tops');
  if (list && list.dataset.done !== JSON.stringify(poll?.done ?? [])) { list.dataset.done = JSON.stringify(poll?.done ?? []); list.innerHTML = topRows(); }
  const to = focus && box.querySelector(focus);
  if (to?.dataset.best) document.getElementById('specialists').open = true; // a field in a closed section can't get the focus
  to?.focus({ preventScroll: true });
  if (miss) document.getElementById('pick-miss')?.scrollIntoView({ block: 'nearest' });
}
async function showPoll() {
  const error = await askPoll();
  if (poll?.now?.year >= firstYear) [idle] = await Promise.all([idle ?? json('/data/idle.json').catch(() => undefined), need(yearFile(poll.now.year))]);
  const at = document.activeElement; // someone may have started typing while the files loaded
  drawPoll(error, '', at?.id === 'pick' ? '#pick' : at?.dataset.best && `[data-best="${at.dataset.best}"]`);
}
// A page left open: when the vote closes, say so instead of keeping a form that no longer works, and take down the notice about it (api/_events.js does that for new pages)
let closing;
function watchClosing() {
  clearTimeout(closing);
  const left = poll?.now && new Date(poll.now.closes) - Date.now();
  if (poll?.now) closing = setTimeout(voteClosed, left > 0 ? Math.min(left + 1000, 864e5) : 3e4); // past it, but still open: this clock is ahead
}
async function voteClosed(pressed = false) {
  const { now } = poll, unsent = session.user && !sent(now), error = await askPoll();
  if (error) watchClosing(); // no answer: ask again later
  else if (!pressed && poll.now?.closes === now.closes) return;
  if (!poll.now && /\/events\/votes\b/.test(site.notice?.url)) drawNotice(site = { ...site, notice: null });
  const focus = pressed || document.getElementById('poll')?.contains(document.activeElement) ? poll.waiting?.length ? '#poll-closed' : '#poll-said' : null;
  drawPoll(error, error || poll.now ? '' : [!poll.waiting?.length && `Voting for ${now.year} has closed.`, unsent && 'What you hadn’t sent doesn’t count.'].filter(Boolean).join(' '), focus);
}
async function changePoll(body, said, focus) {
  for (const b of main.querySelectorAll(':is(#poll, #tops, #vote-admin) button')) b.disabled = true;
  const error = await askPoll(body);
  if (error === 'Voting has closed.') return voteClosed(true); // from api/ballot.js
  drawPoll(error, error ? '' : said, error && body.do === 'vote' ? '[data-cast]' : focus);
  if (body.do !== 'vote') showVoters();
}
function addPick(name) {
  const same = x => x.toLowerCase() === name.trim().toLowerCase();
  if (session.user && same(session.user.name)) return missPick('You can’t vote for yourself.');
  if (picks.some(x => same(x[1]))) return missPick(`${name.trim()} is on your list already.`);
  const meant = name.trim() && (LISTS.players().find(o => same(o.value)) ?? closest(LISTS.players(), name)[0]);
  if (meant && whyNot(meant)) return missPick(whyNot(meant));
  const all = LISTS.voted(), p = all.find(o => o.value.toLowerCase() === name.trim().toLowerCase()) ?? (name.trim() && closest(all, name)[0]);
  if (!p) return missPick(loading('players') ? 'Still loading the players. Try again in a moment.' : name.trim() ? `“${name.trim()}” isn’t in the top ${n(1000)} of a Nordic country. Check the spelling.` : 'Write a player’s name first.');
  picks = [...picks, [p.id, p.value]];
  document.getElementById('pick').value = '';
  drawPoll('', '', picks.length < PICKS ? '#pick' : '[data-cast]');
}
const tops = () => `<div id="poll"></div><section><h2>Results through the years</h2><ul class="log" id="tops">${topRows()}</ul></section>`;
const votedFor = (id, name) => APART.has(id) && byId.has(id) ? `<a href="/player/${id}">${marked(byId.get(id))}</a>` : userLink(id, name);
const topRows = () => [...(poll?.done ?? []).map(d => ({ name: 'Top 10 Nordic players', note: d.hidden && 'only admins see this', ...d })), ...topLists].sort((a, b) => b.year - a.year).map(t => logRow(t.year, t.name, t.note,
  t.top.filter(x => x[0] === 1).map(([, id, name]) => called(id, name)).join(', '),
  t.top.map(([i, id, name, points]) => [i, (id ? votedFor(id, name) : esc(name)) + (points ? ` <span class="soft small">${plural(points, 'point')}</span>` : '')]),
  [t.votes && `Counted by this site from ${plural(t.votes, 'vote')}.`, t.votes && yearLink(t.year), t.url && `<a href="${t.url}">Forum thread</a>`, t.video && `<a href="${t.video}">Results video</a>`, t.hidden && `<button class="plain" type="button" data-show="${t.year}">Show the results to everyone</button>`],
  t.best?.length ? `<h4>Specialists</h4><ul class="special">${t.best.map(([k, votes, won]) => `<li><span class="soft">${specialists[k]}</span><span>${won.map(([id, name]) => votedFor(id, name)).join(', ')} <span class="soft small">${plural(votes, 'vote')}${won.length > 1 ? ' each' : ''}</span></span></li>`).join('')}</ul>` : '')).join('');

const cupRow = (t, end = '', [kind, words] = []) => `<li><div class="map">${/^https:\/\//.test(t.url) ? `<a href="${esc(t.url)}" rel="noopener">${esc(t.name)}</a>` : `<b>${esc(t.name)}</b>`}${kind ? ` <span class="mark ${kind}">${words}</span>` : ''}<p>${esc(t.note)}</p></div><div class="side">${kind ? `${/ongoing|ended/.test(kind) ? 'Started' : 'Starts'} <b>${shortDay(new Date(t.date))}</b>` : shortDay(new Date(t.date))}</div>${end}</li>`;
// Tournaments on wyBin that Nordic players can join, from data/signups.json (tools/signups.mjs). Admins can show or hide each one
const signupsNow = () => (data.signups?.list ?? []).filter(s => cupStatus(s) && (new Date(s.until) > Date.now() || decided(s))); // no use deciding on one that's too late to join
const joinable = s => ['open', 'soon'].includes(cupStatus(s)?.[0]);
const isShown = s => site.signups[s.slug] ? site.signups[s.slug] === 'show' : s.nordic;
const decided = s => site.signups[s.slug] || s.nordic; // by an admin, or by itself when it's for a Nordic country
const onWybin = s => `https://wybin.xyz/${encodeURIComponent(s.slug)}/${joinable(s) ? 'register' : 'home'}`;
const signupNote = s => {
  const [lo, hi] = s.rank, [min, max] = s.team ?? [], later = s.open && new Date(s.open) > Date.now();
  return [s.team ? `Teams${max ? ` of ${min && min !== max ? `${min} to ` : ''}${max}` : ''}` : 'Solo', lo && hi ? `rank #${n(lo)} to #${n(hi)}` : lo ? `rank #${n(lo)} and below` : hi ? `rank #${n(hi)} and above` : ''].filter(Boolean).join(', ')
    + (!s.signup ? '. See wyBin for how to sign up.' : new Date(s.until) <= Date.now() ? '.' : `. Sign-ups ${later ? 'open' : 'close'} ${stamp(later ? s.open : s.until)}.`);
};
const comingUp = () => {
  const added = vote?.tournaments ?? [], listed = s => added.some(t => cupSlug(t) === s.slug); // one an admin added by hand is not shown twice
  const row = (t, status, end) => [(status[0] === 'ended' ? 1 : 0) + t.date, cupRow(t, end, status)]; // ended ones go last
  const rows = [...added.map(t => row(t, cupStatus({ start: t.date }) ?? ['ended', 'Ended'])), ...signupsNow().filter(s => isShown(s) && !listed(s)).map(s => row({ name: s.name, url: onWybin(s), date: s.start, note: signupNote(s) }, cupStatus(s), `<a class="btn${joinable(s) ? ' main' : ''}" href="${onWybin(s)}" rel="noopener">${joinable(s) ? 'Sign up' : 'See'} on wyBin<span class="sr">: ${esc(s.name)}</span></a>`))];
  return rows.length ? `<ul class="list coming">${rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(r => r[1]).join('')}</ul>` : `<p class="empty">Nothing listed yet. If you know of one, ${session.feedback ? '<a href="/feedback">tell an admin</a>' : 'tell an admin'}.</p>`;
};
const teamsNow = () => {
  const teams = teamsToday(), most = teams[0].avg;
  return `<section><h2>If teams were picked today</h2><p>Average pp of each country’s top six.</p>
      <ul class="lineups">${teams.map(t => `<li><h3>${place(t.c)}</h3><div class="strength"><span class="heap" aria-hidden="true" style="width:${t.avg / most * 72}%"></span><span class="pp">${n(t.avg)} pp</span></div><p class="names">${t.six.map(p => `<a href="/player/${p.id}">${esc(p.name)}</a>`).join(', ')}</p></li>`).join('')}</ul></section>`;
};
// The tabs of the Events page: address -> its name, what's in it, and what to do once it's drawn
const EVENTS = {
  tournaments: ['Tournaments', () => `<section><h2>Now and coming up</h2><div id="coming">${comingUp()}</div></section>${cups()}${elsewhere()}`, async () => { await askSongs(); const box = document.getElementById('coming'); if (box) box.innerHTML = comingUp(); }],
  worldcup: ['World Cup', () => teamsNow() + world()],
  votes: ['Top players by vote', () => tops(), () => { editing = false; if (poll) drawPoll(); showPoll(); }],
  speedmapping: ['Speedmapping', () => speedmapping(), () => showSongs()],
};
// Events opens on the first one: the yearly vote while it's open, otherwise the World Cup
const voteOpen = () => !!poll?.now && new Date(poll.now.closes) > new Date();
const eventTabs = () => ['worldcup', 'tournaments', 'votes', 'speedmapping'].sort((a, b) => voteOpen() * ((b === 'votes') - (a === 'votes')));

let vote; // the last answer from /api/event
let starting = false; // an organizer is setting up a new round, which nobody else sees until it's saved
const noRound = () => !!vote?.ready && !vote.people.length && !Object.values(vote.now).some(Boolean); // nothing planned: no date, nobody in it and everything closed
let found; // the set an organizer looked up to finish the round, until it's finished
async function askSongs(body) {
  try {
    const r = await fetch('/api/event', body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
    if (r.ok) { if (d.found || d.round !== vote?.round) found = d.found; vote = d; }
    return d.error ?? '';
  } catch { return 'That didn’t go through. Check your connection and try again.'; }
}
async function showSongs() {
  starting = false;
  const error = await askSongs();
  if (/\?manage$/.test(address())) starting = noRound();
  drawSongs(error);
  const manage = /\?manage$/.test(address()) && document.getElementById('manage'); // from the Admin page
  if (manage) { manage.open = true; manage.scrollIntoView(); }
}
const localTime = iso => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }; // for <input type="datetime-local">
// only admins and event organizers get this; the server checks it again
const askingNow = () => vote.people.filter(p => p.removed === 2);
const roundSettings = (now, said, miss, setup) => `<form id="round-form">${setup ? '' : '<p class="soft small">Only admins and event organizers see this.</p>'}
    <label>Start, in your own time zone<input name="date" type="datetime-local" value="${now.date ? localTime(now.date) : ''}"></label>
    <label class="check"><input name="signups" type="checkbox" ${now.signups || setup ? 'checked' : ''}> Sign-ups are open</label>
    <label class="check"><input name="suggestions" type="checkbox" ${now.suggestions || setup ? 'checked' : ''}> Song suggestions are open</label>
    ${setup ? `<p class="soft small">Everyone who joins can suggest one song. Open voting, and fill in the winning song and the starter file, under “Manage round ${roundNo()}” later.</p>` : `<label class="check"><input name="voting" type="checkbox" ${now.voting ? 'checked' : ''}> Voting is open</label>
    <label>Winning song<input name="song" maxlength="200" data-list="songs" autocomplete="off" value="${esc(now.song ?? '')}"></label>
    <p class="soft small">Leave empty until it’s decided. Filling it in closes suggestions and voting.</p>
    <label>Link to the starter file<input name="file" type="url" maxlength="500" autocomplete="off" placeholder="https://" value="${esc(now.file ?? '')}"></label>
    <p class="soft small">The .osz everyone starts from. It shows on this page as soon as you save. Links to files on Discord stop working after a day, so link to the message instead.</p>`}
    <div class="cast"><button class="btn main">${setup ? `Start round ${roundNo()}` : 'Save round'}</button>${setup ? '<button class="btn" type="button" data-start="">Cancel</button>' : ''}</div>${miss.round ?? `<p role="status">${esc(said)}</p>`}</form>`;
const reopenLine = () => vote.reopen ? `<p class="soft small">Something wrong with round ${vote.reopen}? <button class="plain" data-reopen="${vote.reopen}">Reopen round ${vote.reopen}</button></p>` : '';
const roundForm = (now, songs, people, said, runs, miss) => `<details id="manage"><summary>Manage round ${roundNo()}${askingNow().length ? ` · ${askingNow().length} asking to join` : ''}</summary>${askingNow().length ? `<h4>Asking to join</h4><p class="soft small">Not Nordic, and no earlier round. Letting them in counts for this round.</p><ul class="people">${askingNow().map(p => `<li>${userLink(p.id, p.name)}<button class="plain" data-let="${p.id}" data-on="1">Let in<span class="sr"> ${esc(p.name)}</span></button><button class="plain" data-let="${p.id}" data-on="">Say no<span class="sr"> to ${esc(p.name)}</span></button></li>`).join('')}</ul>` : ''}${runs ? `${roundSettings(now, said, miss)}` : ''}
    ${people.length ? `<h4>Who takes part</h4><ul class="people">${people.map(p => `<li>${userLink(p.id, p.name)}${p.removed ? ' <span class="soft small">off the list</span>' : ''}<button class="plain" data-let="${p.id}" data-on="${p.removed ? 1 : ''}">${p.removed ? 'Let back in' : 'Take off'}<span class="sr"> ${esc(p.name)}</span></button></li>`).join('')}</ul>` : runs ? '' : '<p class="soft small">Nobody has joined yet.</p>'}${runs ? finishForms(miss) : ''}</details>`;
const finishForms = miss => `<h4>Finish the round</h4>
    <form id="look-form"><label>Link to the finished set on osu!<input name="set" type="url" required maxlength="300" autocomplete="off" placeholder="https://osu.ppy.sh/beatmapsets/…" value="${found ? `https://osu.ppy.sh/beatmapsets/${found.set}` : ''}"></label><button class="btn${found ? '' : ' main'}">Look it up</button>${miss.look ?? ''}</form>
    ${found ? `<form id="finish-form"><p><b>${esc(found.artist)} – ${esc(found.title)}</b></p><p class="soft small">Check who mapped what. osu! often names the uploader for every difficulty, so some are a guess from the difficulty name.</p>
      <ul>${found.maps.map(m => `<li><label><span>${esc(m.diff)} <span class="soft">${stars(m)}</span></span><select name="${m.id}" required><option value="">Pick a mapper</option>${found.names.map(p => `<option value="${p.id}"${p.id === m.mapper ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></li>`).join('')}</ul>
      <p class="soft small">Someone missing? Set them as the difficulty’s mapper on osu!, then look it up again.</p><button class="btn main">Finish round ${roundNo()}</button>${miss.finish ?? ''}</form>`
    : reopenLine()}`;
const songForm = (title, button) => `<form id="song-form">${title}<label>Artist<input name="artist" required maxlength="100" autocomplete="off"></label><label>Title<input name="title" required maxlength="100" autocomplete="off"></label><label>Link to listen (optional)<input name="url" type="url" maxlength="300" placeholder="https://youtu.be/…" autocomplete="off"></label><button class="btn main">${button}</button></form>`;
function drawSongs(error = '', said = '', from = '') {
  const box = document.getElementById('songs');
  if (!box) return;
  const adding = !!box.querySelector('.rest[open] #song-form'); // stays open, to add several
  const now = vote?.now ?? next;
  const idle = noRound(), setup = idle && starting && vote.admin;
  document.getElementById('round-title').textContent = !idle || setup ? `Round ${roundNo()}` : vote.admin ? 'Start a new round?' : 'Next round';
  const rows = main.querySelector('.rounds'), fresh = JSON.stringify(vote?.finished ?? []);
  if ((rows.dataset.finished ?? '[]') !== fresh) { rows.dataset.finished = fresh; rows.innerHTML = roundRows(); } // only when it changed, so opened rounds stay open
  const when = now.date && new Date(now.date).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
  document.getElementById('round-now').innerHTML = setup ? 'Nobody else sees this until you start it.' : idle ? `No round is planned right now.${vote.admin && vote.songs.length ? ` ${plural(vote.songs.length, 'song')} saved for the next one.` : ''}` : `${when ? `${new Date(now.date) < new Date() ? 'Started' : 'Starts'} ${when}.` : 'The date isn’t set yet.'} ${now.song ? `The song is <b>${esc(now.song)}</b>.` : vote?.ready && now.signups ? 'Sign-ups are open.' : ''}`;
  document.getElementById('round-rules').hidden = idle;
  if (!vote?.ready) { box.innerHTML = error ? `<p class="soft" role="alert">${esc(error)}</p>` : '<p class="soft">Sign-ups open soon.</p>'; return; }
  if (idle && !setup) { box.innerHTML = `${error ? `<p class="miss" role="alert">${esc(error)}</p>` : said ? `<p role="status">${esc(said)}</p>` : ''}${vote.admin ? `<button class="btn main" type="button" data-start="1">Set up round ${roundNo()}</button>${reopenLine()}` : ''}`; return; }
  const { songs, joins, removes, admin, taking, off, asking, people } = vote, me = session.user, can = now.voting && taking, listed = now.voting || now.suggestions, counts = now.voting || now.song || songs.some(s => s.votes), top = Math.max(1, ...songs.map(s => s.votes));
  const mine = songs.some(s => s.user_id === me?.id && !s.by_admin), here = people.filter(p => !p.removed);
  const list = `${songs.length ? `<ul class="songs">${songs.map(s => `<li><div class="map"><b>${esc(s.artist)} – ${esc(s.title)}</b><p>${s.by_admin ? 'Added' : 'Suggested'} by ${userLink(s.user_id, s.username)}${s.url ? `. <a href="${esc(s.url)}" rel="nofollow noopener">Listen</a>` : ''}${me && (removes || listed && s.user_id === me.id) ? ` <button class="plain" data-drop="${s.id}">Remove<span class="sr"> ${esc(s.title)}</span></button>` : ''}</p>${counts ? `<span class="bar" aria-hidden="true"><i style="width:${s.votes / top * 100}%"></i></span>` : ''}</div>
      ${can ? `<button class="chip" data-vote="${s.id}" aria-pressed="${!!s.voted}" aria-label="${s.voted ? 'Take back your vote for' : 'Vote for'} ${esc(s.title)}, ${plural(s.votes, 'vote')}">${s.voted ? '✓ ' : ''}${plural(s.votes, 'vote')}</button>` : counts ? `<span class="num">${plural(s.votes, 'vote')}</span>` : ''}</li>`).join('')}</ul>` : '<p class="soft">No songs yet.</p>'}`;
  const round = `${now.file ? `<p class="starter"><a class="btn main" href="${esc(now.file)}" rel="noopener">Get the starter file</a></p>` : ''}<h4>Taking part${here.length ? ` (${here.length})` : ''}</h4><p>${here.length ? here.map(p => userLink(p.id, p.name)).join(', ') : `<span class="soft">Nobody yet.${now.signups ? ' Be the first!' : ''}</span>`}</p>
    ${!now.signups && !taking && !off && !asking ? '<p class="soft small">Sign-ups aren’t open right now.</p>' : !me ? '<a class="btn main" href="/api/login?to=events/speedmapping">Sign in with osu! to join</a>' + signNote() : off ? `<p class="soft small">${joins ? 'An admin has taken you off the list for this round.' : 'You can’t take part in this round.'}</p>` : asking ? '<p class="soft small">You’ve asked to join. You’re in once an organizer says yes. <button class="plain" data-join="" data-asking>Stop asking</button></p>' : taking ? '<p class="soft small">You’re in. <button class="plain" data-join="">Leave the round</button></p>' : joins ? `<button class="btn main" data-join="1">Join round ${roundNo()}</button>` : `<p class="soft small">Nordic players and people who mapped in an earlier round can join right away. Everyone else is welcome to ask, and an organizer decides.</p><button class="btn main" data-join="1">Ask to join round ${roundNo()}</button>`}
    <h4 class="gap">${now.voting ? 'Vote for the song' : now.song ? 'How the vote ended' : 'Songs'}</h4><p class="soft small">${now.voting ? `Only people taking part can vote, and votes are anonymous. Vote for as many as you like${now.suggestions ? ', and suggest one of your own' : ''}.` : now.suggestions ? 'Everyone taking part can suggest one song. Voting opens afterwards.' : now.song ? '' : 'Voting is closed.'}</p>
    ${list}`;
  // What went wrong shows by the button they pressed: these forms are far down the page
  const near = error && admin && ['round', 'look', 'finish'].includes(from), miss = `<p class="miss" role="alert">${esc(error)}</p>`;
  box.innerHTML = `${setup ? `${roundSettings(now, said, near ? { [from]: miss } : {}, true)}<h4 class="gap">Songs</h4>${list}` : round}${near ? '' : miss}
    ${admin ? fold('Add a song', songForm('', 'Add song'), adding) : now.suggestions && taking && !mine ? songForm('<h4>Suggest a song</h4>', 'Suggest song') : ''}
    ${removes && !setup ? roundForm(now, songs, people.filter(p => p.removed !== 2), said, admin, near ? { [from]: miss } : {}) : ''}`.trim();
}
async function changeSongs(body, focus) {
  const buttons = main.querySelectorAll('#songs button');
  for (const b of buttons) b.disabled = true;
  const sent = { suggest: 'song-form', round: 'round-form', look: 'finish-form' }[body.do], managing = document.getElementById('manage')?.open, was = roundNo(), setup = noRound() && starting;
  const typed = [...main.querySelectorAll('#songs form :is(input, select)')].map(i => [i.form.id, i.name, i.value, i.checked]);
  const error = await askSongs(body);
  const moved = roundNo() !== was; // finished or reopened: what was typed belongs to the other round
  if (!error && body.do !== 'suggest' && body.do !== 'remove') starting = false;
  drawSongs(error, error ? '' : body.do === 'round' ? noRound() ? 'Saved.' : 'Saved. Everyone sees it now.' : body.do === 'finish' && moved ? `Round ${was} is under Earlier rounds now.` : '', body.do);
  if (setup && !starting && !noRound()) { const title = document.getElementById('round-title'); title.focus({ preventScroll: true }); title.scrollIntoView({ block: 'nearest' }); return; } // it's on: show it as everyone sees it
  if ((managing || body.do === 'reopen') && document.getElementById('manage')) document.getElementById('manage').open = true;
  if (!moved) for (const [form, k, v, on] of typed) { const i = (form !== sent || error) && main.querySelector(`#${form} [name="${k}"]`); if (i) { i.value = v; i.checked = on; } } // keep what was being typed
  (main.querySelector(focus) ?? main.querySelector('#songs [data-start]'))?.focus({ preventScroll: true });
  if (error) main.querySelector(':is(#manage, #round-form) .miss')?.scrollIntoView({ block: 'nearest' }); // the button may be at the very bottom of the screen
}

// ---------- the Admin page. The server checks every change again (api/admin.js)
let staff; // the last answer from /api/admin
const manages = () => staff?.role === 'owner' || staff?.role === 'admin';
const looksAfter = () => manages() || staff?.role === 'moderator';
const staffTabs = () => Object.entries(STAFF).filter(([k]) => manages() || !['roles', 'discords'].includes(k));
const ROLE = { admin: 'Admin', organizer: 'Event organizer', moderator: 'Moderator', 'bounty manager': 'Bounty manager' };
// What only some people need stays out of the way: a form behind a line that opens it, and what can be done with a row behind a cogwheel
const fold = (label, form, open) => `<details class="rest"${open ? ' open' : ''}><summary>${label}</summary>${form}</details>`;
const cog = (id, name, buttons) => `<details class="pick cog"><summary class="icon" data-cog="${id}" title="Change"><svg aria-hidden="true"><use href="#cog"/></svg><span class="sr">Change ${esc(name)}</span></summary><div class="menu">${buttons}</div></details>`;
// On the Admin page: a button at the end of the heading's line, with its form under the heading
const adder = (label, form, open) => `<details class="add"${open ? ' open' : ''}><summary class="btn"><span>${label}</span><span>Cancel</span></summary>${form}</details>`;
const facts = rows => `<dl class="can">${rows.map(([what, is, end = '']) => `<div><dt>${what}</dt><dd><span>${is}</span>${end}</dd></div>`).join('')}</dl>`;
const focusOn = el => (el?.closest('details:not([open])')?.querySelector('summary') ?? el)?.focus({ preventScroll: true });
const field = (label, attrs) => `<label>${label}<input ${attrs} autocomplete="off"></label>`;
const choice = (label, name, options, now) => `<fieldset class="choice"><legend>${label}</legend>${options.map(([v, text]) => `<label><input type="radio" name="${name}" value="${v}" ${v === now ? 'checked' : ''}><span class="chip">${text}</span></label>`).join('')}</fieldset>`;
async function askStaff(body) {
  try {
    const r = await fetch('/api/admin', body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
    if (r.ok) { staff = d; if (d.site) applySite(d.site); }
    return d.error ?? '';
  } catch { return 'That didn’t go through. Check your connection and try again.'; }
}
// Who has voted in the yearly vote, for admins. Never for whom: the server doesn't send that
let voters;
async function showVoters() {
  if (view.staff !== 'events' || !manages()) return;
  drawVoters();
  try { voters = await json('/api/ballot?voters'); } catch { voters ??= { failed: true }; }
  drawVoters();
}
// Flags outside the Nordics come from osu!, which draws them in the same style (Twemoji) and names each file after its emoji
const farFlag = c => /^[A-Z]{2}$/.test(c) ? `<img class="flag" src="https://osu.ppy.sh/assets/images/flags/${[...c].map(x => (x.charCodeAt() + 0x1f1a5).toString(16)).join('-')}.svg" alt="" loading="lazy"> ` : '';
const homeOf = c => COUNTRY[c] ? place(c) : c ? farFlag(c) + esc(new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' }).of(c)) : '';
function drawVoters() {
  const box = document.getElementById('voters');
  if (!box) return;
  if (!voters || voters.failed) { box.innerHTML = `<p class="soft small">${voters ? 'The list of voters didn’t load. Refresh the page to try again.' : 'Loading who has voted…'}</p>`; return; }
  const { year, voters: list } = voters, open = box.querySelector('details')?.open;
  box.innerHTML = !year || !list.length ? ''
    : `<details${open ? ' open' : ''}><summary>Who has voted for ${year}</summary><p class="soft small">Who they picked is secret, also for admins.</p><ul class="list staff">${list.map(v => `<li><span class="who"><img src="https://a.ppy.sh/${+v.id}" alt="" loading="lazy" width="36" height="36"><span>${userLink(v.id, v.name ?? `osu! player ${v.id}`)}<br><span class="soft small">${homeOf(v.country)}</span></span></span><span class="soft small" style="text-align:right">${v.rank ? `#${n(v.rank)}<br>` : ''}${stamp(v.at)}</span></li>`).join('')}</ul></details>`;
}
// A pie of { country, n } where every slice is that country's flag. One without a country is everyone else, in grey
function flagPie(slices) {
  const total = slices.reduce((s, x) => s + x.n, 0);
  const at = t => [50 + 48 * Math.sin(2 * Math.PI * t), 50 - 48 * Math.cos(2 * Math.PI * t)];
  let from = 0;
  return `<svg viewBox="2.5 2.5 95 95" aria-hidden="true">${slices.map(({ country: c, n: k }) => {
    const a = from / total, b = (from += k) / total;
    const path = k === total ? 'M50 2a48 48 0 1 1 0 96a48 48 0 1 1 0-96' : `M50 50L${at(a)}A48 48 0 ${+(b - a > .5)} 1 ${at(b)}Z`;
    const edge = [[50, 50], at(a), at(b), ...[0, .25, .5, .75].filter(t => t > a && t < b).map(at)], xs = edge.map(p => p[0]), ys = edge.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), box = `x="${x}" y="${y}" width="${Math.max(...xs) - x}" height="${Math.max(...ys) - y}"`;
    return `<g><title>${c ? COUNTRY[c] : 'Other countries'}: ${n(k)}</title>${c ? `<clipPath id="slice-${c}"><path d="${path}"/></clipPath><g clip-path="url(#slice-${c})"><svg ${box} viewBox="1.3 6.3 33.4 23.4" preserveAspectRatio="xMidYMid slice"><image href="/flags/${c}.svg" width="36" height="36"/></svg></g>` : ''}<path d="${path}"/></g>`;
  }).join('')}</svg>`;
}
// Who has signed in, per country
function signIns(all) {
  const sum = list => list.reduce((s, x) => s + x.n, 0), home = all.filter(x => COUNTRY[x.country]), away = all.filter(x => !COUNTRY[x.country]);
  const others = sum(away), rows = (title, list, name) => list.length ? `<div><h3>${title}<b>${n(sum(list))}</b></h3><ul>${list.map(x => `<li><span>${name(x.country)}</span><b>${n(x.n)}</b></li>`).join('')}</ul></div>` : '';
  return `<section class="part"><h2>Players signed in</h2>
    ${all.length ? `<div class="pie">${flagPie([...home, ...others ? [{ n: others }] : []])}${rows('Nordic', home, place)}${rows('<span><i></i>Other</span>', away, homeOf)}</div>` : '<p class="empty">Nobody yet.</p>'}</section>`;
}
const liveState = () => live.plays ? live.plays.length ? `Working. The newest was set ${stamp(live.plays[0].set_at)}.` : 'Working, but nothing in the last 30 days.' : liveTried ? 'Not answering right now. The Feed shows the leaderboard’s own data.' : 'Checking…';
// What waits for an admin to decide, as a number on the tab
const waiting = () => signupsNow().filter(s => !decided(s)).length + (vote?.ready && vote.people ? askingNow().length : 0);
function drawStaff(where = '', error = '') {
  const box = document.getElementById('staff');
  if (!box) return;
  const tabs = document.getElementById('staff-tabs'), todo = looksAfter() && waiting();
  tabs.innerHTML = looksAfter() ? staffTabs().map(([k, label]) => `<a class="chip" href="/admin${k && `/${k}`}"${k === view.staff ? ' aria-current="page"' : ''}>${label}${k === 'events' && todo ? ` <b class="todo">${todo}<span class="sr"> waiting for you</span></b>` : ''}</a>`).join('') : '';
  if (!looksAfter() || !staffTabs().some(([k]) => k === view.staff)) { box.innerHTML = `<p class="empty">${error ? esc(error) : !session.user ? '<a href="/api/login">Sign in with osu!</a> to open this page.' : looksAfter() ? 'Only admins can open this part.' : 'Only admins and moderators can open this page.'}</p>`; return; }
  const owner = staff.role === 'owner', over = t => !cupStatus({ start: t.date });
  const roles = Object.keys(ROLE).filter(r => owner || r !== 'admin');
  const face = (id, name) => `<span class="who"><img src="https://a.ppy.sh/${+id}" alt="" loading="lazy" width="36" height="36">${userLink(id, name)}</span>`;
  const said = part => `<p class="${where === part && error ? 'miss' : 'soft'}" role="status">${where === part ? esc(error || staff.did || '') : ''}</p>`;
  const person = p => `<li>${face(p.id, p.name)}${!p.role || p.role === 'admin' && !owner ? '' : cog(p.id, p.name, `${roles.map(r => `<button class="chip" data-give="${r}" data-user="${p.id}" aria-pressed="${r === p.role}">${ROLE[r]}</button>`).join('')}<button class="chip" data-unrole="${p.id}" data-name="${esc(p.name)}">Remove</button>`)}</li>`;
  const group = (name, can, people) => `<li><div><h3>${name}</h3><p class="soft small">${can}</p></div>${people.length ? `<ul>${people.map(person).join('')}</ul>` : '<p class="soft">Nobody</p>'}</li>`;
  const tab = STAFF[view.staff] ? view.staff : '';
  const week = latestWeek();
  box.innerHTML = {
    '': () => `<section class="part"><h2>Notice on every page</h2>${said('notice')}
        <form id="notice-form" class="fields">${field('Text', `name="text" maxlength="200" value="${esc(site.notice?.text ?? '')}" placeholder="Speedmapping round 5 is on Saturday!"`)}${field('Link (optional)', `name="url" type="url" maxlength="300" value="${esc(site.notice?.url ?? '')}"`)}<div><button class="btn main">${site.notice ? 'Save' : 'Show it'}</button>${site.notice ? '<button type="button" class="btn" data-unnotice>Take it down</button>' : ''}</div></form></section>
      ${manages() ? `<section class="part"><h2>What the Feed shows</h2>${said('feed')}
        <ul class="list">${Object.entries(FEED_PARTS).map(([k, label]) => `<li><button class="switch" type="button" role="switch" aria-checked="${!site.feedOff.includes(k)}" data-feed="${k}">${label}</button></li>`).join('')}</ul></section>
      <section class="part"><h2>Blocked from Feedback</h2>${adder('Add<span class="sr"> someone</span>', `<form id="block-form" class="fields">${field('osu! name or profile link', 'name="who" required maxlength="100" data-list="players"')}<button class="btn main">Block</button></form>`)}${said('block')}
        ${staff.blocked.length ? `<ul class="list staff">${staff.blocked.map(p => `<li>${face(p.id, p.name)}<button class="plain" data-unblock="${p.id}">Unblock<span class="sr"> ${esc(p.name)}</span></button></li>`).join('')}</ul>` : '<p class="empty">Nobody</p>'}</section>` : ''}
      <section class="part"><h2>How the site is doing</h2>${facts([
        ['Leaderboard', `${n(data.listed)} players, updated ${stamp(data.updated)}.${Date.now() - new Date(data.updated) > 864e5 ? ' That’s over a day old: new data is waiting for the next push.' : ''}`],
        ['Live scores', `<span id="live-said">${liveState()}</span>`]])}</section>
      ${signIns(staff.members)}`,
    roles: () => `<section class="part"><h2>Roles</h2>${adder('Add<span class="sr"> someone</span>', `<form id="role-form" class="fields">${field('osu! name or profile link', 'name="who" required maxlength="100" data-list="players"')}${choice('Role', 'role', roles.map(r => [r, ROLE[r]]), 'moderator')}<button class="btn main">Give role</button></form>`)}${said('role')}
      <ul class="list roles">${group('Owner', 'Everything, also adding and removing admins.', staff.owners.map(id => ({ id, name: byId.get(id)?.name ?? 'Owner' })))}${Object.entries(ROLE).map(([r, name]) => group(name, CAN[r], staff.people.filter(p => p.role === r))).join('')}</ul></section>`,
    challenges: () => `<section class="part"><h2>Maps of week ${+week.key.slice(6)}</h2><p class="soft">When you swap a map, passes on the old one stop counting.</p>
      <ul class="list swaps">${week.picks.map(p => { const m = week.maps[p.map], l = p.level; return `<li>${cover(m)}${mapText(p.map, m, `. ${levelName(week.key, l)}`)}${p.map !== p.auto ? `<button class="plain" data-unmap="${l}">Undo<span class="sr"> the swap of ${esc(m.title)}</span></button>` : ''}${adder(`Swap<span class="sr"> ${esc(m.title)}</span>`, `<form id="map-${l}" data-level="${l}">${field('Link to the new map', 'name="map" type="url" required placeholder="https://osu.ppy.sh/beatmapsets/…"')}<button class="btn main">Swap map</button></form>`)}${said(`map-${l}`)}</li>`; }).join('')}</ul></section>`,
    events: () => `<section class="part"><h2>Speedmapping round ${roundNo()}</h2>${!vote?.ready || noRound() && !vote.admin ? '' : `<a class="btn go" href="/events/speedmapping?manage">${noRound() ? 'Start<span class="sr"> a new round</span>' : 'Manage<span class="sr"> the round</span>'}</a>`}${roundFacts()}</section>
    ${manages() ? `<section class="part"><h2>Top players by vote</h2><div id="vote-admin">${voteAdmin()}</div><div id="voters"></div></section>` : ''}
    <section class="part"><h2>Tournaments coming up</h2>${adder('Add<span class="sr"> a tournament</span>', `<form id="cup-form" class="fields">${field('Name', 'name="name" required maxlength="100"')}${field('First day', 'name="date" type="date" required')}${field('Link (optional)', 'name="url" type="url" maxlength="300"')}${field('Note (optional)', 'name="note" maxlength="200" placeholder="2v2, sign-ups close 10 January"')}<button class="btn main">Add</button></form>`)}${said('tournament')}
      ${staff.tournaments.length ? `<ul class="list">${[...staff.tournaments].sort((a, b) => over(a) - over(b)).map(t => cupRow(over(t) ? { ...t, note: `${t.note ? `${t.note} · ` : ''}Over, no longer shown` } : t, `<button class="plain" data-uncup="${t.id}" data-name="${esc(t.name)}">Remove<span class="sr"> ${esc(t.name)}</span></button>`)).join('')}</ul>` : '<p class="empty">None added yet.</p>'}</section>
    <section class="part"><h2>Tournaments on wyBin</h2><p class="soft">The ones for Nordic countries are shown by themselves. Look up who can join the others before you show them.${data.signups?.checked ? ` Last checked ${stamp(data.signups.checked)}.` : ''}</p>${said('signup')}
      ${loading('signups') ? '<p class="empty">Loading…</p>' : files.signups === 'failed' ? `<p class="empty">${NOT_LOADED}</p>` : signupsNow().length ? `<ul class="list staff">${signupsNow().map(s => `<li><div class="map"><a href="${onWybin(s)}" rel="noopener">${esc(s.name)}</a>${decided(s) ? '' : ' <span class="mark soon">Waiting for you</span>'}<p>Starts ${shortDay(new Date(s.start))}. ${signupNote(s)}</p>${s.about ? `<p>${esc(s.about)}</p>` : ''}</div><span class="chips" role="group" aria-label="${esc(s.name)}">${decided(s) ? `<button class="switch" type="button" role="switch" aria-checked="${isShown(s)}" data-signup="${esc(s.slug)}" data-show="${!isShown(s)}">On the site<span class="sr">: ${esc(s.name)}</span></button>` : [['Show', true], ['Hide', false]].map(([label, on]) => `<button class="chip" data-signup="${esc(s.slug)}" data-show="${on}">${label}</button>`).join('')}</span></li>`).join('')}</ul>` : '<p class="empty">Nothing to join right now.</p>'}</section>`,
    discords: () => `<section class="part"><h2>Discord invites</h2><p class="soft">Only signed-in Nordic players see these. Use invites that never expire.</p>
      <ul class="list invites">${servers().map(([c, name]) => `<li><form data-server="${c}"><label><b>${serverIcon(c)}${name}</b><input name="url" type="url" maxlength="100" value="${esc(staff.servers[c] ?? '')}" placeholder="No server listed" autocomplete="off"></label><button class="btn">Save<span class="sr"> ${name}</span></button></form>${said(`server-${c}`)}</li>`).join('')}</ul></section>`,
  }[tab]();
  freshInvites();
}
// An invite can only be saved once it's changed
const freshInvites = () => { for (const f of main.querySelectorAll('form[data-server]')) f.querySelector('button').disabled = f.elements.url.value === f.elements.url.defaultValue; };
const CAN = { admin: 'Everything else, also roles and Discord invites.', organizer: 'Runs the speedmapping round.', moderator: 'The notice, weekly maps, tournaments, song suggestions and who takes part in the round.', 'bounty manager': 'Runs the <a href="/bounties">bounties</a>.' };
const STAFF = { '': 'Site', roles: 'Roles', challenges: 'Challenges', events: 'Events', discords: 'Discords' };
const FEED_PARTS = { global: 'Global #1s, also on profiles', converts: 'Converts among the global #1s', nordic: 'Nordic #1s', milestones: 'Milestones', ranked: 'Newly ranked maps' };
const stamp = d => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const stampToday = d => `${new Date(d).toDateString() === new Date().toDateString() ? 'today' : new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}`;
// "2026-W52" -> its Monday, in UTC (ISO weeks start on the Monday of the week with 4 January in it)
const weekMonday = key => { const [y, w] = key.split('-W').map(Number), jan4 = Date.UTC(y, 0, 4), day = (new Date(jan4).getUTCDay() + 6) % 7; return new Date(jan4 + ((w - 1) * 7 - day) * 864e5); };
const weekSpan = key => {
  const from = weekMonday(key), to = new Date(+from + 6 * 864e5), month = d => d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return from.getUTCMonth() === to.getUTCMonth() ? `${from.getUTCDate()}–${to.getUTCDate()} ${month(to)}` : `${from.getUTCDate()} ${month(from)} – ${to.getUTCDate()} ${month(to)}`;
};
const nextMonday = key => new Date(+weekMonday(key) + 7 * 864e5), weekOver = key => Date.now() >= nextMonday(key); // the new maps come with the first refresh of the week, hours into Monday
const latestWeek = () => { const key = Object.keys(weekly.weeks).sort().pop(); return { key, ...weekly.weeks[key] }; };
// the notice and swapped weekly maps, from /api/site
let site = { notice: null, weeks: {}, feedOff: [], signups: {}, bounties: {}, bountyManagers: [], late: true }; // late: not here yet
function applySite(s) {
  const redraw = lastPath !== undefined && (onFeed() && String(site.feedOff) !== String(s.feedOff ?? []) || lastPath === 'discords' && String(site.servers) !== String(s.servers) || lastPath === 'links' && JSON.stringify(linksNow(site.links)) !== JSON.stringify(linksNow(s.links)) || site.late && /^bounties\/./.test(lastPath) || /^(challenges|bounties)\b/.test(lastPath) && JSON.stringify([site.bounties, site.bountyManagers]) !== JSON.stringify([s.bounties ?? {}, s.bountyManagers ?? []]));
  site = { feedOff: [], signups: {}, bounties: {}, bountyManagers: [], ...s };
  const coming = document.getElementById('coming');
  if (coming) coming.innerHTML = comingUp();
  const cards = document.getElementById('new-bounties');
  if (cards) { const refocus = holdFocus(); cards.outerHTML = bountyCards(); refocus(); }
  for (const [key, w] of Object.entries(weekly.weeks)) for (const p of w.picks) {
    const swap = s.weeks[key]?.[p.level];
    p.auto ??= p.map;
    p.map = swap?.map ?? p.auto;
    if (swap) w.maps[swap.map] = swap.info;
  }
  drawNotice(s);
  if (redraw) again();
}
const noticeRoom = () => document.documentElement.style.setProperty('--notice', `${document.getElementById('notice').firstChild.offsetHeight}px`), noticeSize = new ResizeObserver(noticeRoom); // above the title on a phone
function drawNotice(s) {
  noticeSize.disconnect();
  const box = document.getElementById('notice'), said = s.notice && esc(s.notice.text);
  box.hidden = !said;
  box.innerHTML = said ? `<p class="wrap">${/^https:\/\//.test(s.notice.url) ? `<a href="${esc(s.notice.url)}" rel="noopener">${said}<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="14"/><path d="M8 14h12M15 9l5 5-5 5"/></svg></a>` : `<span>${said}</span>`}</p>` : '';
  if (said) { noticeRoom(); noticeSize.observe(box.firstChild); }
}
function roundFacts() {
  if (!vote?.ready) return `<p class="empty">${vote || staffAsked ? 'The round didn’t load. Refresh the page to try again.' : 'Loading…'}</p>`;
  if (noRound()) return '<p class="empty">No round is planned right now.</p>';
  const { now } = vote, open = on => on ? 'Open' : 'Closed', asking = askingNow().length;
  return facts([['Starts', now.date ? new Date(now.date).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }) : 'No date yet'], ['Sign-ups', open(now.signups)], ['Suggestions', open(now.suggestions)], ['Voting', open(now.voting)], ['Taking part', `${n(vote.people.filter(p => !p.removed).length)}${asking ? ` <span class="mark soon">${n(asking)} asking to join</span>` : ''}`]]);
}
let staffAsked = false; // the first answers are in, so what is missing didn't load
async function showStaff() {
  if (staff) drawStaff(); // what we know already, so the tabs don't blink
  const [error, , noVote] = await Promise.all([askStaff(), askSongs(), view.staff === 'events' && askPoll()]);
  staffAsked = true;
  drawStaff('', error);
  drawVoteAdmin(noVote);
  showVoters();
}
const sureAdmin = name => confirm(`Make ${name} an admin? Admins can give others roles and change the Discord invites.`);
async function changeStaff(body, focus) {
  const where = body.do === 'map' ? `map-${body.level}` : body.do === 'server' ? `server-${body.place}` : body.do.replace(/^un/, ''), sent = { role: '#role-form', tournament: '#cup-form', map: `#map-${body.level}`, notice: '#notice-form', block: '#block-form', server: `[data-server="${body.place}"]` }[body.do];
  for (const b of main.querySelectorAll('#staff button')) b.disabled = true;
  const typed = [...main.querySelectorAll('#staff form input:not([type=radio]:not(:checked))')].map(i => [i.form.id ? `#${i.form.id}` : `[data-server="${i.form.dataset.server}"]`, i.name, i.value]);
  const opened = [...main.querySelectorAll('#staff .add[open] form')].map(f => `#${f.id}`);
  const error = await askStaff(body);
  drawStaff(where, error);
  drawVoters();
  for (const f of opened) if (f !== sent || error) { const box = main.querySelector(f)?.closest('details'); if (box) box.open = true; }
  for (const [form, k, v] of typed) if (form !== sent || error) { const all = [...main.querySelectorAll(`${form} [name="${k}"]`)], radio = all.find(i => i.type === 'radio' && i.value === v); if (radio) radio.checked = true; else if (all[0]) all[0].value = v; } // keep what was being typed
  freshInvites();
  focusOn(main.querySelector(focus));
}

const pages = {
  admin: (q, tab = '') => !Object.hasOwn(STAFF, tab) ? missing('That page doesn’t exist.') : (view.staff = tab, { title: 'Admin', html: `${head('Admin')}<div class="wrap"><div class="desk"><div role="navigation" aria-label="Admin" id="staff-tabs"></div><div id="staff"><p class="empty">Loading…</p></div></div></div>`, after: showStaff }),
  '': () => {
    return {
      title: 'Home',
      html: `<div class="band tall">${TALL.replace('"print"', '"print tall-art"')}${PRINT.replace('"print"', '"print wide-art"')}<div class="wrap"><div class="pitch"><h1>Nordic osu!catch</h1>
        ${guest() ? `<p>${welcome()}</p>` : session.user ? '' : '<p class="why">See where you rank in the Nordics, and which maps to play next.</p>'}<form id="me-form"><label class="sr" for="me-name">Find a player</label><input id="me-name" data-list="players" placeholder="Find a player" autocomplete="off" required><button class="btn">Find</button></form><p id="me-miss" class="small" role="status"></p>${session.ready && !session.user ? '<p class="sign"><a class="btn main" href="/api/login">Sign in with osu!</a></p><p><span class="small">If you’re Nordic, signing in also puts your top plays on your profile.</span></p>' : ''}
        </div></div></div>
        <div class="wrap home"><section><h2>The Nordics on a map</h2><div id="atlas"><p class="soft">Loading the map…</p></div><p class="sr" id="atlas-said" role="status"></p></section>
        <section class="newest"><div class="heading"><h2>Newest top plays</h2><a href="/feed">Feed</a></div><div id="newest"></div></section>
        ${weeklyCards()}${bountyCards()}</div>`,
      after: () => { showAtlas(); showNewest(); },
    };
  },

  leaderboard: q => {
    view.by = Object.hasOwn(SORTS, q.get('by') ?? '') ? q.get('by') : 'pp';
    view.country = Object.hasOwn(COUNTRY, q.get('country') ?? '') ? q.get('country') : 'all'; // in the address, so it can be shared
    const to = ({ by = view.by, country = view.country }) => `/leaderboard${new URLSearchParams({ ...by !== 'pp' && { by }, ...country !== 'all' && { country } }).toString().replace(/^./, '?$&')}`;
    const tab = (by, label) => `<a class="chip" href="${to({ by })}" aria-current="${view.by === by ? 'page' : 'false'}">${label}</a>`;
    return {
    title: (view.by === 'pp' ? 'Leaderboard' : SORTS[view.by]) + (view.country === 'all' ? '' : `, ${COUNTRY[view.country]}`),
    html: `${head(view.country === 'all' ? 'Nordic leaderboard' : COUNTRY[view.country], '', view.country === 'all' ? 0 : [view.country])}<div class="wrap">${boardTabs(0, flagRow(c => to({ country: c })))}<div class="tools"><div class="chips" role="group" aria-label="Sort by">${Object.entries(SORTS).filter(([by]) => by !== 'firsts' || !site.feedOff.includes('global')).map(([by, label]) => tab(by, label)).join('')}</div><label class="sr" for="find">Find a player</label><input id="find" type="search" placeholder="Find a player" value="${esc(view.find)}"></div>${view.by === 'pp' ? youBar() : ''}<div id="rows">${board()}</div></div>`,
    };
  },

  countries: () => {
    const page = html => ({ title: 'Countries', html: `${head('Nordic leaderboard', '', 0)}<div class="wrap">${boardTabs(1)}${html}</div>` });
    if (['players', 'completion', 'cleared'].some(loading)) return page('<p class="empty">Loading…</p>');
    return page(files.players === 'failed' ? `<p class="empty">${NOT_LOADED}</p>` : landCharts());
  },

  stats: q => {
    view.country = Object.hasOwn(COUNTRY, q.get('country') ?? '') ? q.get('country') : 'all';
    const all = view.country === 'all';
    return {
      title: all ? 'Stats' : `Stats, ${COUNTRY[view.country]}`,
      html: `${head(all ? 'Nordic leaderboard' : COUNTRY[view.country], '', all ? 0 : [view.country])}<div class="wrap stats">${boardTabs(2, flagRow(c => `/stats${`${new URLSearchParams({ ...c !== 'all' && { country: c }, ...q.get('year') && { year: q.get('year') } })}`.replace(/^./, '?$&')}`))}${data.stats ? statCharts(q.get('year')) : `<p class="empty">${files.stats === 'failed' ? NOT_LOADED : 'Loading…'}</p>`}</div>`,
    };
  },

  year: (q, asked) => {
    const y = yearIn(asked), f = data.years?.[y];
    if (!y) return missing('There’s no page for that year.');
    view.country = Object.hasOwn(COUNTRY, q.get('country') ?? '') ? q.get('country') : 'all';
    const title = `The year ${y}`, top = text => head(view.country === 'all' ? title : `${COUNTRY[view.country]} in ${y}`, text, 5);
    if (thisYear() < y) return { title, html: `${top('Starts on 1 January.')}<div class="wrap"></div>` };
    if (!f) return loading(yearFile(y)) ? wait : missing('The numbers didn’t load. Refresh the page to try again.');
    view.by = yearSorts().some(([k]) => k === q.get('by')) ? q.get('by') : 'pp';
    const link = (to, label, on) => `<a class="chip" href="${to}" aria-current="${on ? 'page' : 'false'}">${label}</a>`;
    const last = yearIn(), here = f.players.filter(p => view.country === 'all' || p[2] === view.country), sum = i => here.reduce((a, p) => a + (p[i] ?? 0), 0);
    const totals = { Players: here.filter(p => p[3] != null).length, 'Hours played': sum(6), Plays: sum(7), ...!site.feedOff.includes('global') && { 'New global #1s': sum(10) } };
    return {
      title,
      html: `${top([!f.final && f.to && !f.to.endsWith('-01-01') && `1 January to ${dayMonth(f.to, 'long')}.`, y > firstYear && `<a href="/year/${y - 1}">See ${y - 1}</a>`].filter(Boolean).join(' '))}<div class="wrap">
        ${boardTabs(y === last ? 3 : -1, f.players.length ? flagRow(c => yearTo(y, { country: c })) : '')}
        ${!f.players.length ? '<p class="empty">The first numbers come with the next data refresh.</p>' : `<dl class="facts totals">${Object.entries(totals).map(([k, v]) => `<div><dt>${k}</dt><dd>${n(v)}</dd></div>`).join('')}</dl>
        <div class="chips sorts" role="group" aria-label="Sort by">${yearSorts().map(([k, s]) => link(yearTo(y, { by: k }), s.head, k === view.by)).join('')}</div>
        <div id="rows">${yearRows(y)}</div>
        ${view.country === 'all' ? yearBest(y) : ''}`}</div>`,
    };
  },

  challenges: q => {
    view.land = Object.hasOwn(COUNTRY, q.get('country') ?? '') ? q.get('country') : '';
    view.year = q.get('year') ?? '';
    [, view.conv, view.convYear = ''] = /^(all|[A-Z]{2})(?:-(\d{4}))?$/.exec(q.get('converts') ?? '') ?? ['', ''];
    if (view.conv === 'all') view.conv = '';
    view.sort = Object.hasOwn(LEFT_SORTS, q.get('sort') ?? '') ? q.get('sort') : 'easy';
    view.stars = Object.hasOwn(LEFT_STARS, q.get('stars') ?? '') ? q.get('stars') : '';
    const key = Object.keys(weekly.weeks).sort().pop(), week = weekly.weeks[key];
    const card = ({ level, map }) => {
      const m = week.maps[map], s = passesOn(week, map);
      return `<article><a href="/map/${map}" tabindex="-1" aria-hidden="true"><img src="https://assets.ppy.sh/beatmaps/${m.set}/covers/card.jpg" alt=""></a><h3>${levelName(key, level)}</h3>${mapText(map, m, `, ${clock(m.len)}`)}
        ${s.length ? `<ol>${s.slice(0, 5).map(s => `<li>${who(byId.get(s.uid))}<span class="side"><span class="pp">${n(s.pp)} pp</span>${s.mods ? `+${modLine(s.mods)}, ` : ''}${s.acc.toFixed(2)}%</span></li>`).join('')}</ol>` : '<p class="soft small">No passes yet.</p>'}</article>`;
    };
    return {
      title: 'Challenges',
      html: `${head('Challenges', '', 2)}<div class="wrap"><div class="jump always" role="group" aria-label="Go to"><button class="btn" type="button" data-go="bounties">Bounties</button><button class="btn" type="button" data-go="done">Clearing every map</button></div>
        <section><h2>Maps of week ${+key.slice(6)} <span class="soft">· ${weekSpan(key)}</span></h2><p>${weekOver(key) ? 'This week is over. New maps come with the next update.' : `Most pp wins. New maps on ${longDay(nextMonday(key))}.`}</p><div class="week">${week.picks.map(card).join('')}</div><p class="soft small gap">Last checked ${stampToday(data.updated)}. New passes can take up to a day.</p>
        <details class="rest"><summary>Which passes count</summary><ul class="soft small"><li>Set this week, without NoFail. It’s fine if you’ve passed the map before.</li><li>By the top 25 in each country, and Nordic players who ${session.ready && !session.user ? '<a href="/api/login">sign in here</a>' : 'sign in here'}.</li><li>If it’s a tie, whoever got it first wins.</li></ul></details></section>
        ${pastWeeks(key)}
        <section><h2 id="bounties" tabindex="-1"><a href="/bounties">Bounties</a></h2><p>Win osu!supporter or money.</p>${openBounties(3)}<a class="btn more" href="/bounties">See all bounties</a></section>
        <div id="done">${done && !loading('best') ? completion() : '<section><h2>Clearing every ranked map</h2><p class="soft">Loading…</p></section>'}</div>
</div>`,
      after: () => { if (!done || (view.land && !clears) || (view.convYear && !convertMaps[view.convYear])) showCompletion(); jumpToLeft(); },
    };
  },

  // /bounties and /bounties/completed, where managers can change them, /bounties/stats, and /bounties/1 for one of them
  bounties: (q, id) => {
    const all = bountiesNow(site.bounties), b = all.find(b => `${b.id}` === id), tools = runsBounties(), done = id === 'completed';
    if (b) return { title: `Bounty: ${b.title}`, html: `${head('Bounty', '', 2)}<div class="wrap"><a href="/bounties${bountyOver(b) ? '/completed' : ''}">All bounties</a>${bountyRows([b])}${b.more ? `<p class="more-about">${linked(b.more)}</p>` : ''}${bountyOver(b) ? '' : howToClaim('open')}${hunted(b) ? '<section><h2>Closest so far</h2><div id="closest" role="status"><p class="empty">Loading…</p></div></section>' : ''}</div>`, after: () => showClosest(b) };
    if (id === 'stats') return { title: 'Bounty stats', html: `${head('Bounties', 'Win osu!supporter or money.', 2)}<div class="wrap stats">${bountyTabs(2)}${bountyCharts()}</div>` };
    if (id && !done) return site.late ? wait : missing('That bounty doesn’t exist.', '<a href="/bounties">All bounties</a>');
    return { title: done ? 'Completed bounties' : 'Bounties', html: `${head('Bounties', 'Win osu!supporter or money.', 2)}<div class="wrap">${bountyTabs(+done)}${done ? doneBounties(q, tools) : `<section>${bountyBar()}${openBounties(undefined, tools)}${howToClaim()}${addYours()}</section>`}</div>` };
  },

  feed: () => {
    const { show, pp, span, month: asked, country } = feedFilter(), off = site.feedOff, firsts = data.firsts ?? { global: [], nordic: [] };
    const all = show === 'all', days30 = SPANS[span][1];
    const since = days30 ? Math.min(new Date(data.updated), Date.now()) - days30 * 864e5 : 0, size = view.pages * 30;
    const here = c => country === 'all' || c === country, key = s => `${s.uid}:${s.map}`, same = (a, b) => a && Math.abs(a.date - b.date) < 60e3;
    const fits = s => s.who && s.m && here(s.who.country) && s.pp >= pp && s.date > since, known = s => ({ ...s, who: byId.get(s.uid), m: data.maps[s.map] });
    const global = off.includes('global') ? [] : firsts.global.map(known).filter(s => fits(s) && !(off.includes('converts') && s.m.convert));
    const nordic = off.includes('nordic') ? [] : firsts.nordic.map(known).filter(s => fits(s));
    let list = { global: global.map(s => ({ ...s, first: true })), nordic: nordic.map(s => ({ ...s, passed: s.from })) }[show] ?? [];
    if (all || show === 'plays') {
      // CatchLog's plays (top 100 per country, minutes old) win over our own refresh (a few times a day)
      // A play that beats the same player's earlier one on the map, oldest first
      const before = new Set(), better = new Set();
      for (const r of [...(live.plays ?? [])].reverse()) { const k = `${r.user_id}:${r.beatmap_id}`; if (before.has(k)) better.add(r.score_id); before.add(k); }
      const feed = (live.plays ?? []).map(r => ({ better: better.has(r.score_id), uid: r.user_id, map: r.beatmap_id, pp: r.pp, acc: r.accuracy, miss: r.misses, mods: r.mods, date: new Date(r.set_at), nth: r.position, sr: r.stars,
        who: byId.get(r.user_id) ?? { id: r.user_id, name: r.username, country: r.country, away: true },
        m: data.maps[r.beatmap_id] ?? { set: r.beatmapset_id, title: r.title, artist: r.artist, diff: r.version, sr: r.stars ?? 0, away: true } }));
      const seen = new Set(feed.map(key)), at = new Map(global.map(s => [key(s), s])), took = new Map(nordic.map(s => [key(s), s]));
      const ours = [...plays.values(), ...extra.plays.values()].flatMap(l => l.map((s, i) => ({ ...s, nth: i + 1 })).filter(s => s.pp >= pp && s.date > since && !seen.has(key(s)))).map(known);
      list = [...feed, ...ours].filter(fits).map(s => ({ ...s, first: same(at.get(key(s)), s), passed: same(took.get(key(s)), s) && took.get(key(s)).from }));
      if (all) {
        // Someone with several #1s on one day gets one row for them
        const here = new Set(list.filter(s => s.first).map(key)), byDay = groupBy(global.filter(s => !here.has(key(s))), s => `${s.uid}:${s.date.toISOString().slice(0, 10)}`);
        for (const g of byDay.values()) list.push(...g.length > 2 ? [{ ...g[0], many: g }] : g.map(s => ({ ...s, first: true })));
      }
    }
    if ((all || show === 'ranked') && !pp && country === 'all' && !off.includes('ranked')) list.push(...(data.ranked ?? []).map(r => ({ ...r, date: new Date(r.date), ranked: true })).filter(r => r.date > since));
    // Days and times in the visitor's own time zone
    const day = d => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' } });
    const GOT = { pp: v => `crossed ${n(v)} pp`, global_rank: v => `broke into the global top ${n(v)}`, country_rank: v => `broke into the top ${n(v)} of their country` };
    const allMarks = off.includes('milestones') || pp || !(all || show === 'milestones') ? [] : (live.milestones ?? []).filter(r => here(r.country) && GOT[r.kind] && new Date(r.reached_at) > since);
    // Under Everything they stand among the plays of their day: one row per player a day, with the furthest they got of each kind
    if (all) for (const g of groupBy(allMarks, r => `${r.user_id}:${day(new Date(r.reached_at))}`).values()) {
      const best = Object.keys(GOT).map(k => g.filter(r => r.kind === k).sort((a, b) => k === 'pp' ? b.value - a.value : a.value - b.value)[0]).filter(Boolean);
      list.push({ marks: best, date: new Date(Math.max(...g.map(r => new Date(r.reached_at)))) });
    }
    list.sort((a, b) => b.date - a.date);
    // Past year: the last 12 months as boxes, and one month's events at a time, the newest month with any first
    const monthOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, today = new Date();
    const months = span === 'year' ? Array.from({ length: 12 }, (_, i) => monthOf(new Date(today.getFullYear(), today.getMonth() - i, 1))) : [];
    const counts = {};
    for (const d of [...list.map(s => s.date), ...(all ? [] : allMarks).map(r => new Date(r.reached_at))]) { const k = monthOf(d); counts[k] = (counts[k] ?? 0) + 1; }
    const month = months.includes(asked) && counts[asked] ? asked : null; // no month open until one is picked
    if (months.length) list = month ? list.filter(s => monthOf(s.date) === month) : [];
    const days = new Map();
    const time = d => `<time datetime="${d.toISOString()}">${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>`;
    for (const s of list.slice(0, size)) { const d = day(s.date); days.set(d, [...(days.get(d) ?? []), s]); }
    // Players and maps we don't hold link to osu! instead of a page here
    const who = p => p.away ? `<a href="https://osu.ppy.sh/users/${+p.id}/fruits">${esc(p.name)}</a>` : `<a href="/player/${p.id}">${named(p)}</a>`;
    const mapLink = s => s.m.away || !boards.has(s.map) && !s.nth && !s.passed ? osuMap(s.m.set, s.map) : `/map/${s.map}`;
    const rating = s => { const r = s.sr ? s : starsOf(s); return r.sr ? `${stars(r)}, ` : ''; }; // the bot's own rating first
    const did = s => {
      const parts = [s.nth && (s.better ? `improved their score to a ${s.nth === 1 ? 'new best' : `#${s.nth}`} play` : s.nth === 1 ? 'set a new best play' : `set their #${s.nth} play`), s.first && 'took global #1', s.passed && `took Nordic #1 from ${byId.has(s.passed) ? who(byId.get(s.passed)) : 'someone'}`].filter(Boolean);
      return andList(parts);
    };
    const item = s => `<li data-key="${s.uid}:${s.map}:${+s.date}">${cover(s.m)}<div class="map">${who(s.who)} ${did(s)}<p><a href="${mapLink(s)}">${esc(s.m.title)}</a> ${rating(s)}${scoreLine(s)}</p></div><div class="side">${s.pp ? `<span class="pp">${n(s.pp)} pp</span>` : ''}${time(s.date)}</div></li>`;
    const group = s => `<li data-key="${s.uid}:firsts:${+s.date}">${cover(s.m)}<div class="map">${who(s.who)} took ${s.many.length} global #1s<details><summary>Show the maps</summary>${s.many.map(x => `<p><a href="${mapLink(x)}">${esc(x.m.title)}</a> ${rating(x)}${scoreLine(x)}</p>`).join('')}</details></div><div class="side">${time(s.date)}</div></li>`;
    // The arrow (or a click anywhere on the row) shows the set's difficulties; until a refresh has saved those, there's no arrow
    const diffs = r => { const open = view.opened.has(`set:${r.set}`); return `<button class="fold" type="button" data-diffs="${+r.set}" aria-expanded="${open}" aria-label="Difficulties of ${esc(r.title)}"><span class="caret" aria-hidden="true"></span></button><div class="diffs"${open ? '' : ' hidden'}><ul>${r.maps.map(([id, name, sr, pp]) => `<li><a href="${osuMap(r.set, id)}">${esc(name)}</a>${stars({ sr })}<b>${pp == null ? '–' : `${n(pp)} pp`}</b></li>`).join('')}</ul><p class="soft small">pp for a perfect play without mods.</p></div>`; };
    const stat = r => `<li${r.maps ? ' class="folds"' : ''}>${cover(r)}<div class="map"><b>Newly ranked:</b> <a href="https://osu.ppy.sh/beatmapsets/${+r.set}#fruits">${esc(r.artist)} – ${esc(r.title)}</a><p>${stars({ sr: r.sr[0] })}${r.sr.length > 1 ? ` to ${stars({ sr: r.sr.at(-1) })}` : ''}, ${plural(r.sr.length, 'difficulty', 'difficulties')}, mapped by ${esc(r.mapper)}</p></div>${r.maps ? diffs(r) : ''}</li>`;
    const marks = all || months.length && !month ? [] : allMarks.filter(r => !month || monthOf(new Date(r.reached_at)) === month).slice(0, 200);
    const marker = r => who(byId.get(r.user_id) ?? { id: r.user_id, name: r.username, away: true });
    const reached = s => `<li data-key="${s.marks[0].user_id}:marks:${+s.date}" data-mark><span class="cover"><svg aria-hidden="true"><use href="#star"/></svg></span><div class="map">${marker(s.marks[0])} ${andList(s.marks.map(r => GOT[r.kind](r.value)))}</div><div class="side">${time(s.date)}</div></li>`;
    const mark = r => `<li data-key="${r.user_id}:${r.kind}:${r.value}:${+new Date(r.reached_at)}" data-mark><div class="map">${marker(r)} ${GOT[r.kind](r.value)}</div><div class="side">${localDay(new Date(r.reached_at))} ${time(new Date(r.reached_at))}</div></li>`;
    const link = (label, change, on) => `<a class="chip" href="/feed?${feedQuery({ show, pp, span, month, country, ...change }) || 'show=all'}" aria-current="${on ? 'page' : 'false'}">${label}</a>`;
    const monthName = k => { const d = new Date(+k.slice(0, 4), +k.slice(5) - 1, 1); return [d.toLocaleDateString('en-GB', { month: 'long' }), d.getFullYear() !== today.getFullYear() && d.getFullYear()]; };
    // One row per month with an arrow; the open month's events go right under its row
    const monthRow = (k, inside) => { const c = counts[k] ?? 0, label = `${monthName(k).filter(Boolean).join(' ')}`;
      if (!c) return `<li class="mrow none"><span>${label}</span><span class="count">${busy ? 'Loading…' : failed ? 'Didn’t load' : 'Nothing'}</span></li>`;
      const open = k === month;
      return `<li class="mrow${open ? ' open' : ''}"><a href="/feed?${feedQuery({ show, pp, span, country, month: open ? null : k })}" aria-expanded="${open}"><span class="caret" aria-hidden="true"></span><b>${label}</b><span class="count">${n(c)}</span></a>${open ? `<div class="mbody">${inside}</div>` : ''}</li>`; };
    const line = (label, links) => `<div class="chips" role="group" aria-label="${label}">${links.join('')}</div>`;
    // Only what this list is made of counts as missing. Newly ranked comes with the first file
    const parts = { milestones: ['live'], ranked: [], plays: ['live', 'players', 'best'], global: ['firsts', 'players', 'best'], nordic: ['firsts', 'players', 'best'], all: ['live', 'firsts', 'players', 'best'] }[show].concat(pp && show !== 'milestones' && show !== 'ranked' ? 'plays' : []);
    const stateOf = f => f !== 'live' ? files[f] : live.plays || liveTried && live.off ? 'ready' : liveTried ? 'failed' : 'loading';
    const busy = parts.some(f => !['ready', 'failed'].includes(stateOf(f))), failed = !busy && parts.some(f => stateOf(f) === 'failed'), some = list.length || marks.length || Object.keys(counts).length;
    const blurb = { global: 'First places on osu!’s own leaderboards.', nordic: 'The highest pp on a map among the top plays we collect.', milestones: 'Milestones are kept for 30 days.' }[show];
    return {
      title: 'Feed',
      html: `${head('Feed', blurb, 4)}<div class="wrap"><div class="filters">
        ${line('Show', feedKinds().map(([k, label]) => link(label, { show: k, ...['milestones', 'ranked'].includes(k) && { pp: 0 }, ...k === 'ranked' && { country: 'all' } }, k === show)))}
        <div class="picks">${['milestones', 'ranked'].includes(show) ? '' : pick('pp', pp ? `${n(pp)}+ pp` : 'Any pp', PPS.map(x => link(x ? `${n(x)}+ pp` : 'Any pp', { pp: x }, x === pp)), pp > 0)}
        ${pick('Time', SPANS[span][0], Object.entries(SPANS).map(([k, [label]]) => link(label, { span: k }, k === span)), span !== 'month')}
        ${show === 'ranked' ? '' : pick('Country', country === 'all' ? 'All countries' : place(country), [link('All countries', { country: 'all' }, country === 'all'), ...lands().map(c => link(place(c), { country: c }, country === c))], country !== 'all')}
        ${pp || span !== 'month' || country !== 'all' ? `<a class="clear" href="/feed?${feedQuery({ show, country: 'all' }) || 'show=all'}">Clear filters</a>` : ''}</div></div>
        ${failed && (some || months.length) ? '<p class="soft partly" role="status">Some of the Feed didn’t load. Refresh the page to try again.</p>' : ''}
        ${months.length ? `<div role="group" aria-label="Months"><ul class="mlist">${months.map(k => monthRow(k, k === month ? body() : "")).join('')}</ul></div>` : body()}</div>`,
    };
    function body() { return `${marks.length ? `<section><h2>Milestones</h2><ul class="list">${marks.map(mark).join('')}</ul></section>` : ''}
        ${list.length ? [...days].map(([d, l]) => `<section><h2>${d}</h2><ul class="list">${l.map(s => s.marks ? reached(s) : s.ranked ? stat(s) : s.many ? group(s) : item(s)).join('')}</ul></section>`).join('') : marks.length ? '' : `<p class="empty">${busy ? 'Loading…' : failed ? 'The Feed didn’t load. Refresh the page to try again.' : `Nothing here${days30 ? ` in the ${SPANS[span][0].toLowerCase()}` : ' yet'}. Try another filter.`}</p>`}
        ${more(list.length, size, 'Show older')}`; }
  },

  events: (q, to = '') => {
    const tabs = eventTabs(), part = to || tabs[0];
    if (!Object.hasOwn(EVENTS, part)) return missing('That page doesn’t exist.');
    if (!poll) firstPoll().then(() => { if (voteOpen() && /^\/events\b/.test(address())) again(); });
    const [name, inside, after] = EVENTS[part], why = LOGIN[q.get('login')];
    return {
      title: to ? name : 'Events',
      html: `${head('Events', '', 6)}<div class="wrap"><div class="seg" role="group" aria-label="Show">${tabs.map(tab => `<a class="chip" href="/events/${tab}" aria-current="${tab === part ? 'page' : 'false'}">${EVENTS[tab][0]}</a>`).join('')}</div>
        ${why && !session.user ? `<p class="you" role="alert">${why}</p>` : ''}
        ${inside()}</div>`,
      after,
    };
  },

  cup: (q, slug) => {
    const t = tournamentsPast.find(t => slug && cupSlug(t) === slug), c = data.cups?.[slug];
    if (!t) return missing('That page doesn’t exist.');
    if (!c) return loading('cups') ? wait : missing(files.cups === 'failed' ? 'The results didn’t load. Refresh the page to try again.' : 'The mappools and results of this one aren’t here yet.');
    const last = c.stages.length - 1, at = c.stages[q.get('stage')] ? +q.get('stage') : last;
    return {
      title: t.name,
      html: `${head(esc(t.name), `${t.year}${t.note ? `, ${esc(t.note)}` : ''}. Won by ${(t.top[0].players ?? [t.top[0]]).map(u => called(...u)).join(', ')}.`, 6)}<div class="wrap"><a href="/events/tournaments">All tournaments</a>
        <div class="seg" role="group" aria-label="Stage">${c.stages.map((g, i) => `<a class="chip" href="/cup/${slug}?stage=${i}" aria-current="${i === at ? 'page' : 'false'}">${esc(g.name)}</a>`).join('')}</div>
        ${cupStage(c, c.stages[at], at === last)}
        <p class="soft small gap">From the <a href="${t.url}">tournament page on wyBin</a>.</p></div>`,
    };
  },

  discords: q => {
    const why = LOGIN[q.get('login')];
    const nordic = !!COUNTRY[session.user?.country], has = ([c]) => +!!site.servers?.includes(c);
    return {
      title: 'Discords',
      html: `${head('Discords', '', 1)}<div class="wrap">
        ${why && !session.user ? `<p class="you" role="alert">${why}</p>` : ''}
        <section><ul class="list"><li class="server"><svg class="flag" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#2f7a4f"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="#fff" stroke-width="3"/><g fill="#fff"><circle cx="16" cy="15" r="2.75"/><circle cx="16" cy="25" r="2.75"/><circle cx="24.5" cy="20" r="2.75"/></g></svg><b>Catch the Beat <span class="soft small">all osu!catch players</span></b><a class="btn main" href="${OPEN}" rel="noreferrer">Join<span class="sr"> Catch the Beat</span></a></li></ul></section>
        <section><h2>Nordic servers</h2>${nordic ? '' : session.user ? `<p>These are for Nordic players. Are you one, but with another flag on osu!? Message <a href="https://osu.ppy.sh/users/${bounties.by[0]}">${esc(bounties.by[1])}</a>.</p>` : session.ready ? `<p>Nordic players see the invites when they sign in.</p><a class="btn main" href="/api/login" style="margin-top:.75rem">Sign in with osu!</a>${signNote()}` : '<p>Invites show here once sign-in opens.</p>'}
        <ul class="list">${servers().sort((a, b) => has(b) - has(a)).map(([c, name]) => `<li class="server">${serverIcon(c)}<b>${c === 'NORDIC' ? `${name} <span class="soft small">all countries</span>` : name}</b>${nordic ? `<span data-invite="${c}" class="soft">Loading…</span>` : site.servers ? `<span class="soft">${site.servers.includes(c) ? 'Has a server' : 'No server listed yet'}</span>` : ''}</li>`).join('')}</ul></section></div>`,
      after: nordic && showInvites,
    };
  },

  links: () => ({ title: 'Links', html: `${head('Links', '', 3)}<div class="wrap">${manages() ? `<div class="bounty-bar">${fold('Add a link', linkEdit())}<p class="soft" id="link-said" role="status">${esc(linkSaid)}</p></div>` : ''}${linkShelves()}</div>` }),

  player: (q, id) => {
    const p = byId.get(+id);
    if (!p) return loading('players') ? wait : missing(files.players === 'failed' ? NOT_LOADED : `That player isn’t in the top ${n(1000)} of a Nordic country.`);
    const list = playsOf(p.id), size = view.pages * 10;
    const facts = { ...!p.below && { 'In the Nordics': `#${n(p.nordic)}` }, ...p.rank && { [`In ${inCountry(p.country)}`]: `#${n(p.rank)}` }, pp: n(p.pp), Accuracy: `${p.acc.toFixed(2)}%`, Plays: n(p.plays), ...p.firsts && !site.feedOff.includes('global') && { [p.firsts === 1 ? 'Global #1' : 'Global #1s']: n(p.firsts) } };
    return {
      title: p.name,
      html: `${banner(`<div class="ident"><img src="https://a.ppy.sh/${p.id}" alt="" width="72" height="72"><div><h1>${marked(p)}</h1><p>${place(p.country)}</p></div></div>`, plants([p.country]))}<div class="wrap">${list.length >= ENOUGH ? '<div class="jump" role="group" aria-label="Go to"><button class="btn" type="button" data-go="top-plays">Top plays</button><button class="btn" type="button" data-go="to-try">Maps to try</button></div>' : ''}<div class="two"><aside class="side-col">
        <div class="actions"><a class="btn" href="https://osu.ppy.sh/users/${p.id}/fruits">osu! profile</a>${list.length ? '<form id="versus-form"><label class="sr" for="versus">Compare with…</label><input id="versus" data-list="rivals" placeholder="Compare with…" autocomplete="off" required aria-describedby="versus-miss"><p id="versus-miss" class="small" role="status"></p></form>' : ''}</div>
        ${ABOUT[p.id] ? `<p class="about">${ABOUT[p.id]}</p>` : ''}
        <dl class="facts">${Object.entries(facts).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        ${list.length >= ENOUGH ? playstyle(p, list) + whenSet(list) : ''}
      </aside><div class="main-col">
        <section><div class="heading"><h2 id="top-plays">Top plays</h2>${list.length >= ENOUGH ? '<button class="btn" type="button" data-go="to-try">Maps to try</button>' : ''}</div>${list.length ? `<ul class="list">${list.slice(0, size).map(s => `<li>${cover(data.maps[s.map])}${mapText(s.map, data.maps[s.map], `, ${scoreLine(s)}`, starsOf(s))}<div class="side"><span class="pp">${n(s.pp)} pp</span><span class="opt">${localDay(s.date)}</span></div></li>`).join('')}</ul>${more(list.length, size, 'Show more plays')}` : noPlays(p)}${listing(p)}</section>
        ${list.length >= ENOUGH ? `<section><h2 id="to-try">Maps to try</h2><div class="seg try" role="group" aria-label="Maps to try">${[['next', 'Next up'], ['farm', 'Farm picks']].map(([k, label]) => `<button class="chip" type="button" data-maps="${k}" aria-pressed="${view.maps === k}">${label}</button>`).join('')}</div>
          <div id="m-next"${view.maps === 'next' ? '' : ' hidden'}>${nextUp(p)}</div>
          <div id="m-farm"${view.maps === 'farm' ? '' : ' hidden'}><p>Often FC’d for how much pp they’re worth. Not all of them would give pp.</p><div id="farm-picks">${tryPicks(Object.keys(TRY))}</div><div id="farm" role="status"><p class="empty">Loading farm picks…</p></div></div></section>` : ''}
      </div></div></div>`,
      after: list.length >= ENOUGH && (() => { showNextUp(p); showFarmPicks(p); }),
    };
  },

  compare: (q, a, b) => {
    const [p, r] = [byId.get(+a), byId.get(+b)];
    if (!p || !r) return loading('players') ? wait : missing(files.players === 'failed' ? NOT_LOADED : `One of those players isn’t in the top ${n(1000)} of a Nordic country.`);
    if (p === r) return missing('That’s the same player twice.');
    const file = x => `player/${x.id}`, late = [p, r].filter(x => !topOf(x.id).length && (x.tracked || x.more));
    if (late.some(x => loading(file(x)))) return wait;
    if (late.some(x => files[file(x)] === 'failed')) return missing(NOT_LOADED);
    const theirs = new Map(topOf(r.id).map(s => [s.map, s]));
    const both = topOf(p.id).filter(s => theirs.has(s.map)).map(s => [s, theirs.get(s.map)]);
    const won = both.filter(([x, y]) => x.pp > y.pp).length, lost = both.filter(([x, y]) => x.pp < y.pp).length, tied = both.length - won - lost;
    const none = [p, r].filter(x => !topOf(x.id).length);
    const mine = new Set(topOf(p.id).map(s => s.map));
    // Each one's maps the other doesn't have in their top plays, best first; the first 10 open, the rest behind a button
    const only = (x, y, list) => {
      const row = s => `<tr><td>${mapText(s.map, data.maps[s.map], `, ${scoreLine(s)}`, starsOf(s))}</td><td class="r pp">${n(s.pp)}</td></tr>`;
      const sorted = [...list].sort((a, b) => b.pp - a.pp), table = l => `<table><thead><tr><th>Map</th><th class="r">pp</th></tr></thead><tbody>${l}</tbody></table>`;
      return `<section><h2>Only in ${named(x)}’s top plays</h2>${list.length ? '' : `<p>${esc(y.name)} has all of them too.</p>`}
        ${sorted.length ? firstFew(sorted.map(row), `only-${x.id}`, 10, table) : ''}</section>`;
    };
    // a and b: each one's score on that map, for the mods under the pp
    const cell = (x, y, s) => `<td class="r"><span class="${x >= y ? 'pp' : 'soft'}">${n(x)}</span>${s ? `<p class="soft small">${s.mods ? `+${modLine(s.mods)}` : 'No mods'}</p>` : ''}</td>`, cells = (x, y, a, b) => cell(x, y, a) + cell(y, x, b);
    const page = x => `<a href="/player/${x.id}">${named(x)}</a>`;
    const shared = l => `<table><thead><tr><th>Map</th><th class="r">${page(p)}</th><th class="r">${page(r)}</th></tr></thead><tbody>${l}</tbody></table>`;
    const rows = both.sort(([a], [b]) => b.pp - a.pp).map(([x, y]) => `<tr><td>${mapText(x.map, data.maps[x.map])}</td>${cells(x.pp, y.pp, x, y)}</tr>`);
    return {
      title: `${p.name} vs ${r.name}`,
      html: `${head(`${named(p)} vs ${named(r)}`, none.length ? `We don’t have ${and(none.map(x => esc(x.name)))}’s top plays, so only the totals can be compared.` : both.length ? `${plural(both.length, 'map')} in both top 100s. ${esc(p.name)} is ahead on ${won}, ${esc(r.name)} on ${lost}${tied ? `, tied on ${tied}` : ''}.` : 'They have no maps in common in the top plays we collect.', [p.country, r.country])}<div class="wrap">
        ${firstFew([`<tr><td><b>Total pp</b></td>${cells(p.pp, r.pp)}</tr>`, ...rows], 'both', 11, shared)}
        ${topOf(p.id).length && topOf(r.id).length ? only(p, r, topOf(p.id).filter(s => !theirs.has(s.map))) + only(r, p, topOf(r.id).filter(s => !mine.has(s.map))) : ''}<a class="back" href="/player/${p.id}">Back to ${esc(p.name)}</a><a class="back" href="/player/${r.id}">Go to ${esc(r.name)}</a></div>`,
    };
  },

  // The message goes to the owner as a Discord DM (api/feedback.js)
  feedback: () => {
    const kinds = [['bug', 'Something’s wrong'], ['idea', 'An idea'], ['help', 'I need help']], from = cameFrom();
    return {
      title: 'Feedback',
      html: `${head('Feedback and support', session.feedback ? 'Your message goes straight to CyCeph, who runs this site.' : 'Messages aren’t switched on right now.', 3)}<div class="wrap">
        ${!session.feedback ? '' : !session.user ? '<a class="btn main" href="/api/login">Sign in with osu!</a>' + signNote('So we know who to answer. ')
          : `<form id="feedback-form" class="fields wide"><fieldset class="choice"><legend>What is it about?</legend>${kinds.map(([v, label], i) => `<label><input type="radio" name="kind" value="${v}" ${i ? '' : 'checked'}><span class="chip">${label}</span></label>`).join('')}</fieldset>
          <label>Your message<textarea name="text" required maxlength="1000"></textarea></label>
          <p class="soft small">We send your osu! name${from ? ' and the page you came from' : ''} along. Answers come as a message on osu!.</p>
          <button class="btn main">Send</button><p id="feedback-said" role="status"></p></form>`}</div>`,
    };
  },

  map: (q, id) => {
    const file = `map/${id}`, m = data.maps[id] ?? Object.values(weekly.weeks).map(w => w.maps[id]).find(Boolean);
    if (!m) return ID.test(id) && loading(file) ? wait : missing(files[file] === 'failed' ? NOT_LOADED : 'No Nordic player has this map in their top plays.');
    const list = (mapScores.get(+id) ?? []).filter(s => byId.has(s.uid)).sort((a, b) => b.pp - a.pp), late = until(file, 'players');
    const table = l => `<table class="played"><thead><tr><th>#</th><th>Player</th><th class="opt stars-col">Stars</th><th class="opt">Score</th><th class="r">pp</th></tr></thead><tbody>${l.map((s, i) => `<tr${s.uid === myId() ? ' class="me"' : ''}><td class="pos">${i + 1}</td><td>${who(byId.get(s.uid))}<p class="ph soft small">${scoreLine(s)}</p></td><td class="opt">${!starKey(s.mods) ? stars(m) : data.stars[`${s.map}:${starKey(s.mods)}`] ? stars(starsOf(s)) : '–'}</td><td class="opt">${scoreLine(s)}</td><td class="r pp">${n(s.pp)}</td></tr>`).join('')}</tbody></table>`;
    // Was it one of the weekly maps? Then who passed it that week, also those who don't have it in their top 100
    const week = Object.keys(weekly.weeks).sort().reverse().find(k => weekly.weeks[k].picks.some(p => p.map === +id)), passed = week ? passesOn(weekly.weeks[week], +id) : [], now = week === latestWeek().key && !weekOver(week);
    return {
      title: m.title,
      html: `${banner(`<div class="title"><h1>${esc(m.title)}</h1><p>${esc(m.artist)}. ${stars(m)} ${esc(m.diff)}, mapset by ${esc(m.mapper)}. ${clock(m.len)}, ${m.bpm} BPM${m.convert ? ', convert' : ''}.</p></div>`, `<img class="song" src="https://assets.ppy.sh/beatmaps/${m.set}/covers/cover.jpg" alt="">`)}<div class="wrap"><a class="btn main" href="${osuMap(m.set, id)}">Open on osu!</a>
        ${week ? `<section><h2>${now ? 'Passed this week' : `Passed in week ${+week.slice(6)}, ${week.slice(0, 4)}`}</h2><p>${now ? 'One of <a href="/challenges">this week’s maps</a>.' : 'It was one of the <a href="/challenges">weekly maps</a>.'}</p>${passed.length ? table(passed) : '<p class="empty">Nobody yet.</p>'}</section>` : ''}
        <section><h2>Nordic players with this in their top 100</h2>${late || !list.length ? `<p class="empty">${late || 'Nobody yet.'}</p>` : table(list)}</section>
        <section><h2>Which mods farm best</h2><p>Mods on this map that get FC’d most for their pp, across all players.</p><div id="modstats" role="status"><p class="empty">Loading…</p></div></section></div>`,
      after: () => showModStats(id),
    };
  },
};

const json = async (url, how) => { const r = await fetch(url, how); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); };

// ---------- top plays for people who signed in (api/members.js)
const noPlays = p => {
  const file = p.more ? 'plays' : p.tracked && 'best';
  if (file) return `<p class="empty">${loading(file) ? 'Loading…' : 'The top plays didn’t load. Refresh the page to try again.'}</p>`;
  if (p.id === session.user?.id && session.user.listed) return '<p class="empty">Your top plays show up here after the next update, within about a day.</p>';
  return `<p class="empty">Top plays are shown for the top 100 in each country, and for Nordic players who sign in here.${p.id === session.user?.id ? '' : ` ${esc(p.name)} can sign in to add theirs.`}</p>`;
};
// Below the top 100 it's your own choice
const listing = p => p.id !== session.user?.id || session.user.listed == null || p.rank && p.rank <= 100 ? '' : session.user.listed
  ? `<p class="soft small">${playsOf(p.id).length ? 'They’re here' : 'They’re coming'} because you signed in. <button class="plain" data-listed="">${playsOf(p.id).length ? 'Take them off' : 'Leave them out'}</button> <span role="status"></span></p>`
  : `<p class="soft small">You asked us to leave out your top plays${playsOf(p.id).length ? '. They go away with the next update' : ''}. <button class="plain" data-listed="1">Add them</button> <span role="status"></span></p>`;
async function setListed(b) {
  b.disabled = true;
  try { session.user.listed = (await json('/api/members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: !!b.dataset.listed }) })).on; render(); main.querySelector('[data-listed]')?.focus({ preventScroll: true }); }
  catch { b.disabled = false; b.nextElementSibling.textContent = 'That didn’t save. Try again.'; }
}

// ---------- what the Feed shows: in the address, so it can be shared, and remembered in this browser
const PPS = [0, 300, 500, 700, 1000];
const SPANS = { week: ['Past week', 7], month: ['Past month', 30], year: ['Past year', 365], all: ['All time', 0] };
const feedKinds = () => Object.entries({ all: 'Everything', plays: 'Top plays', global: 'Global #1s', nordic: 'Nordic #1s', milestones: 'Milestones', ranked: 'Newly ranked' }).filter(([k]) => !site.feedOff.includes(k));
function feedFilter(from = address()) {
  const q = new URLSearchParams(from.split('?')[1]), pick = (v, all, first) => all.includes(v) ? v : first;
  return { show: pick(q.get('show'), feedKinds().map(([k]) => k), 'all'), pp: pick(+q.get('pp'), PPS, 0), span: pick(q.get('span'), Object.keys(SPANS), 'month'), month: /^20\d\d-(0[1-9]|1[0-2])$/.test(q.get('month')) ? q.get('month') : null, country: pick(q.get('country'), Object.keys(COUNTRY), 'all') };
}
const feedQuery = ({ show, pp, span = 'month', month, country }) => new URLSearchParams({ ...show !== 'all' && { show }, ...pp && { pp }, ...span !== 'month' && { span }, ...span === 'year' && month && { month }, ...country !== 'all' && { country } }).toString();

// ---------- the bigger files, loaded when a page needs them: players.json (ranks 51 to 1000 per country), best.json (top plays of the top 25) and plays.json (everyone else's)
const NOT_LOADED = 'The full list didn’t load. Refresh the page to try again.';
// Which page is open: /player/123, or / for the home page. Until December 2026 that was /#/player/123, and links like that still work
function address() { return location.hash.startsWith('#/') ? location.hash.slice(1) : location.pathname.replace('/index.html', '/') + location.search; }
function go(to) { if (to !== address()) { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); } }

const files = {}; // name -> 'loading', 'ready' or 'failed'
const loading = name => files[name] !== 'ready' && files[name] !== 'failed';
const wait = { title: 'Loading', html: '<div class="wrap loading" role="status"><h1 class="sr">Loading</h1>Loading…</div>' };
const collect = (list, plays, boards = new Map()) => {
  const add = (m, k, s) => m.has(k) ? m.get(k).push(s) : m.set(k, [s]);
  for (const s of list.map(score)) { add(plays, s.uid, s); add(boards, s.map, s); }
  for (const l of [...plays.values(), ...boards.values()]) l.sort((a, b) => b.pp - a.pp);
};
const take = {
  cups: x => { data.cups = x; },
  signups: x => { data.signups = x; },
  entries: x => { data.entries = x; },
  completion: x => { done = x; },
  cleared: x => { data.cleared = x; },
  stats: x => { data.stats = x; },
  years: x => { data.years = { ...data.years, [x.year]: x }; },
  players: ({ players }) => {
    const all = players.map(([id, name, country, rank, nordic, pp, acc, plays, has, firsts, inactive]) => ({ id, name, country, rank, nordic, pp, acc, plays, firsts, more: !!has, below: nordic === null, inactive: !!inactive }));
    for (const p of all) byId.set(p.id, p);
    data.players = [...data.players, ...all.filter(p => !p.below)].sort((a, b) => a.nordic - b.nordic);
  },
  firsts: x => { data.maps = { ...x.maps, ...data.maps }; data.stars = { ...x.stars, ...data.stars }; data.firsts = { global: x.global.map(score), nordic: x.nordic.map(s => ({ ...score(s), from: s.at(-1) })) }; },
  best: x => { data.maps = { ...data.maps, ...x.maps }; data.stars = { ...data.stars, ...x.stars }; collect(x.scores, plays, boards); },
  'best-plays': x => { data.tops = new Map(x.plays.map(([uid, map, pp, mods, title]) => [uid, { map, pp, mods, title }])); },
  map: x => { if (x.map) data.maps[x.id] ??= x.map; data.stars = { ...x.stars, ...data.stars }; mapScores.set(x.id, x.scores.map(score)); },
  player: x => { data.maps = { ...x.maps, ...data.maps }; data.stars = { ...x.stars, ...data.stars }; playerScores.set(x.id, x.scores.map(score).sort((a, b) => b.pp - a.pp)); },
  plays: x => { data.maps = { ...x.maps, ...data.maps }; data.stars = { ...x.stars, ...data.stars }; collect(x.scores, extra.plays); },
};
const ID = /^[1-9]\d{0,9}$/, mapScores = new Map(), playerScores = new Map(); // everyone's plays on a map, for the map's page, and one player's top plays, for comparing two
const topOf = id => playsOf(id).length ? playsOf(id) : playerScores.get(id) ?? [];
// Some pages show a few plays out of best.json and plays.json, and get only those (api/page.js)
const fileAt = name => name === 'best-plays' ? '/embed/best.json' : name === 'cleared' ? '/embed/cleared.json' : /^(map|player)\//.test(name) ? `/embed/${name}.json` : `/data/${name}.json`;
const asks = {};
// plays.json leaves out the maps that are in best.json, so it's no use without it
const need = name => asks[name] ??= (files[name] = 'loading', Promise.all([json(fileAt(name)), name === 'plays' && need('best').then(() => { if (files.best !== 'ready') throw new Error('plays.json needs best.json'); })]).then(([x]) => { take[name.split('/')[0]](x); files[name] = 'ready'; }, e => { console.error(e); files[name] = 'failed'; }));
// What this page is still missing. plays.json is only useful together with players.json
function missingFiles(name, args) {
  const who = id => { const p = byId.get(+id); return !p || p.more ? ['players', 'plays'] : p.tracked ? ['best'] : []; };
  const only = id => { const p = byId.get(+id); return [...!p ? ['players'] : [], ...ID.test(id) && !topOf(+id).length && (!p || p.tracked || p.more) ? [`player/${id}`] : []]; };
  const want = { events: { votes: ['players'], tournaments: ['signups', 'entries'] }[args[0] || eventTabs()[0]] ?? [], leaderboard: ['players', ...new URLSearchParams(address().split('?')[1]).get('by') === 'best' ? ['best-plays'] : []], feed: ['players', 'firsts', 'best', ...feedFilter().pp ? ['plays'] : []], admin: ['signups'], feedback: [], countries: ['players', 'completion', 'cleared'], stats: ['stats'], cup: ['cups', 'players'], year: thisYear() >= yearIn(args[0]) && yearIn(args[0]) ? [yearFile(yearIn(args[0])), 'players', 'entries'] : [], map: ID.test(args[0]) ? [`map/${args[0]}`, 'players'] : [], player: who(args[0]), compare: args.slice(0, 2).flatMap(only), challenges: ['players', 'best', ...myId() ? who(myId()) : []] }[name] ?? (session.user && !byId.has(session.user.id) ? ['players'] : []);
  return [...new Set(want)].filter(loading);
}

// The page someone was on before Feedback, also after signing in there
const cameFrom = path => { try { if (path !== undefined) sessionStorage.setItem('from', path); return sessionStorage.getItem('from') ?? ''; } catch { return ''; } };
async function sendFeedback(form) {
  const button = form.querySelector('button'), said = document.getElementById('feedback-said'), { kind, text } = form.elements;
  button.disabled = true; said.className = 'soft'; said.textContent = 'Sending…';
  let error = '';
  try {
    const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: kind.value, text: text.value, page: cameFrom() }) });
    if (!r.ok) error = (await r.json()).error;
  } catch { error = 'That didn’t go through. Check your connection and try again.'; }
  button.disabled = false; said.className = error ? 'miss' : 'soft';
  said.textContent = error || 'Sent. Thank you!';
  if (!error) text.value = ''; // on an error the message stays, to try again
}

let lastPath, lastQuery;
let toLeft = false; // the id of a list to go to: "Maps left" on the home page and the countries and years on Challenges go straight to that list, which may load a moment later
// Each place in the browser's history keeps how far its lists were opened, so Back returns to the same rows. history.state says which place this is.
const places = new Map();
let here;
const spot = () => ({ pages: view.pages, find: view.find, left: view.left, leftConv: view.leftConv, try: { ...view.try }, own: { ...view.own }, opened: new Set(view.opened) });
function render() {
  if (location.hash.startsWith('#/')) history.replaceState(history.state, '', address()); // an old address
  const bounty = renumbered[address().match(/^\/bounties\/(\d+)$/)?.[1]];
  if (bounty) history.replaceState(history.state, '', `/bounties/${bounty}`);
  if (/^\/bounties\?.*sort=/.test(address())) history.replaceState(history.state, '', address().replace('?', '/completed?')); // the old address of the completed ones
  const seen = history.state?.at; // set when they have been here before
  if (!seen && /^\/challenges\?(?!left$)./.test(address()) && lastPath === undefined) toLeft = /[?&]converts=\w+-\d/.test(address()) ? 'conv-left' : 'help'; // a shared list opens at the list
  if (!seen && location.hash === '#bounties') toLeft = 'bounties'; // /challenges#bounties
  if (address() === '/challenges?left') { toLeft = 'help'; history.replaceState(null, '', '/challenges'); }
  else if (!/^\/challenges(\?|$)/.test(address())) toLeft = false;
  for (const [old, now] of [['community', 'feed'], ['tournaments', 'events/tournaments']]) if (address().startsWith(`/${old}`)) history.replaceState(null, '', address().replace(old, now)); // the pages' old names
  if (/^\/leaderboard\?.*country=top100/.test(address())) history.replaceState(null, '', address().replace(/country=top100&?/, '').replace(/[?&]$/, '')); // the Top 100 is gone
  if (address() === '/feed' && !seen && store.get('feed')) history.replaceState(null, '', `/feed?${store.get('feed')}`);
  const [path, query] = address().slice(1).split('?'), at = document.activeElement, link = main.contains(at) && at.getAttribute('href') && { group: at.closest('[role=group]')?.getAttribute('aria-label'), label: at.getAttribute('aria-label'), text: at.textContent, clear: at.matches('.clear') };
  const [name, ...args] = path.split('/');
  const first = lastPath === undefined, moved = path !== lastPath;
  if (here && seen !== here) places.set(here, { view: spot(), y: places.has(seen) ? null : scrollY }); // after Back or Forward the browser may have scrolled already, so that number can't be trusted
  if (moved || query !== lastQuery) { view.pages = view.left = view.leftConv = 1; view.opened.clear(); }
  if (moved) { Object.assign(view, { find: '' }, noTry()); bountyForm = linkForm = null; bountySaid = linkSaid = ''; }
  const back = seen !== here ? places.get(seen) : null;
  if (back) Object.assign(view, back.view, { try: { ...back.view.try }, own: { ...back.view.own }, opened: new Set(back.view.opened) });
  if (seen && (back || seen === here)) here = seen;
  else { here = Date.now() + Math.random(); history.replaceState({ at: here }, ''); }
  lastQuery = query;
  lastPath = path;
  if (name !== 'feedback') cameFrom(path || 'home');
  const want = missingFiles(name, args);
  document.body.classList.toggle('busy', want.length > 0); // hides the footer, or it would jump down when they are in
  // The best plays first, on their own: they fill most of the page, and on a slow connection the other files would hold them up. Drawing the page again asks for the rest
  if (want.length) (want.includes('best') ? need('best') : Promise.all(want.map(need))).then(() => { if (path === lastPath) again(); });
  const page = (Object.hasOwn(pages, name) ? pages[name] : () => missing('That page doesn’t exist.'))(new URLSearchParams(query), ...args);
  closeOptions();
  main.innerHTML = page.html;
  document.title = `${page.title} · Nordic Catch`;
  const part = { player: 'leaderboard', compare: 'leaderboard', countries: 'leaderboard', stats: 'leaderboard', year: 'leaderboard', cup: 'events', bounties: 'challenges' }[name] ?? name; // players belong to the Leaderboard, cups to Events
  for (const a of document.querySelectorAll('nav a')) a.getAttribute('href') === `/${part}` ? a.setAttribute('aria-current', part === name ? 'page' : 'true') : a.removeAttribute('aria-current');
  if (moved && !first) { scrollTo(0, 0); const h = main.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
  else if (link) { // the same filter button as before, or the list it sits in
    const a = link.group ? [...main.querySelectorAll(`[role=group][aria-label="${CSS.escape(link.group)}"] a`)].find(a => a.textContent === link.text) : link.clear ? main.querySelector('.filters [aria-current=page]') : link.label && main.querySelector(`a[aria-label="${CSS.escape(link.label)}"]`);
    (a?.closest('details.pick')?.querySelector('summary') ?? a)?.focus({ preventScroll: true });
  }
  for (const a of main.querySelectorAll('.chips > [aria-current=page], .chips > [aria-pressed=true]')) { const c = a.parentElement; if (c.scrollWidth > c.clientWidth && a.offsetLeft + a.offsetWidth > c.scrollLeft + c.clientWidth - 48) c.scrollLeft = a.offsetLeft - c.offsetLeft - 16; }
  if (page.after) page.after();
  if (back?.y != null) scrollTo(0, back.y);
}

// Remembers what has the focus, and gives back a function that finds it again after that part of the page is drawn anew
function holdFocus() {
  const at = document.activeElement;
  if (!at || at === main || !main.contains(at)) return () => {};
  const what = el => [el.id, el.getAttribute('href'), el.getAttribute('aria-label') ?? el.textContent].join('\n'), alike = () => [...main.querySelectorAll(at.localName)].filter(el => what(el) === what(at));
  const nth = alike().indexOf(at), menu = !!at.closest('details.pick[open]');
  return () => {
    if (at.isConnected) return;
    const all = alike(), el = all[nth] ?? all[0];
    if (!el) return;
    if (menu) el.closest('details.pick').open = true;
    if (el.localName === 'h1') el.tabIndex = -1;
    el.focus({ preventScroll: true });
  };
}
// Draws the page again with new data, without losing what someone is typing or where they are
function again() {
  const at = document.activeElement, keep = at?.id && main.contains(at) && 'value' in at && { id: at.id, value: at.value, from: at.selectionStart }, refocus = holdFocus();
  render();
  const box = keep && document.getElementById(keep.id);
  if (!box) return refocus();
  box.value = keep.value; box.focus({ preventScroll: true }); box.setSelectionRange?.(keep.from, keep.from);
}

// ---------- our own suggestions under a text box, so they look the same in every browser: <input data-list="players">
const options = document.getElementById('options');
let asking = null; // the input they are open for
const LISTS = {
  players: () => data.players.map(p => ({ id: p.id, value: p.name, html: `${flag(p.country)}${esc(p.name)}` })),
  rivals: () => LISTS.players().filter(o => String(o.id) !== address().split('/')[2]), // on a profile: everyone else
  others: () => LISTS.players().filter(o => o.id !== myId() && !missed(o.id) && !still(o.id)),
  voted: () => LISTS.others().filter(o => !picks?.some(x => x[0] === o.id)),
  headings: () => [...new Set(linksNow(site.links).map(l => l.group))].map(value => ({ value, html: esc(value) })),
  songs: () => (vote?.songs ?? []).map(s => { const value = `${s.artist} – ${s.title}`; return { value, html: esc(value) }; }),
};
// Names that start with what's typed come first
const closest = (all, text) => { const typed = text.trim().toLowerCase(), at = o => o.value.toLowerCase().indexOf(typed); return all.filter(o => at(o) >= 0).sort((a, b) => (at(a) > 0) - (at(b) > 0)); };
function closeOptions() {
  if (!asking) return;
  asking.setAttribute('aria-expanded', 'false'); asking.removeAttribute('aria-activedescendant');
  asking = null; options.hidden = true;
}
// With data-several the box takes more names, and the suggestions are for the last one
const namesBefore = input => 'several' in input.dataset ? input.value.match(/^.*(?:[,&]|\sand\s)\s*/i)?.[0] ?? '' : '';
function openOptions(input) {
  const typed = input.value.slice(namesBefore(input).length).trim().toLowerCase();
  const found = closest(LISTS[input.dataset.list](), typed).filter(o => o.value.toLowerCase() !== typed).slice(0, 8);
  closeOptions();
  if (!found.length) return;
  asking = input;
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'options', 'aria-expanded': 'true' })) input.setAttribute(k, v);
  options.innerHTML = found.map((o, i) => `<li id="option-${i}" role="option" aria-selected="false" data-value="${esc(o.value)}">${o.html}</li>`).join('');
  const box = input.getBoundingClientRect();
  Object.assign(options.style, { left: `${box.left + scrollX}px`, top: `${box.bottom + scrollY + 4}px`, width: `${box.width}px` });
  options.hidden = false;
}
function choose(li) {
  const input = asking;
  input.value = namesBefore(input) + li.dataset.value;
  closeOptions();
  input.dispatchEvent(new CustomEvent('input', { bubbles: true, detail: 'chosen' }));
}
main.addEventListener('focusin', e => { if (e.target.dataset.list) { if (['players', 'rivals', 'voted', 'others'].includes(e.target.dataset.list) && loading('players')) { const box = e.target; need('players').then(() => { if (asking === box) openOptions(box); }); } e.target.setAttribute('role', 'combobox'); e.target.setAttribute('aria-expanded', 'false'); } });
main.addEventListener('focusout', closeOptions);
main.addEventListener('click', e => { if (e.target.dataset.list && asking !== e.target) openOptions(e.target); });
main.addEventListener('keydown', e => {
  if (!e.target.dataset.list || e.isComposing) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) {
    e.preventDefault();
    if (!asking) openOptions(e.target);
    if (!asking) return;
    const all = [...options.children], on = all.findIndex(li => li.ariaSelected === 'true'), to = all[on < 0 ? (step > 0 ? 0 : all.length - 1) : (on + step + all.length) % all.length];
    for (const li of all) li.setAttribute('aria-selected', li === to);
    e.target.setAttribute('aria-activedescendant', to.id);
  } else if (e.key === 'Enter' && asking) {
    const li = options.querySelector('[aria-selected=true]');
    if (li) { e.preventDefault(); choose(li); }
  } else if (e.key === 'Escape' && asking) { e.preventDefault(); closeOptions(); }
});
options.addEventListener('pointerdown', e => e.preventDefault()); // keep the focus in the text box
options.addEventListener('mousedown', e => e.preventDefault());
options.addEventListener('click', e => { const li = e.target.closest('li'); if (li && asking) choose(li); });
addEventListener('resize', closeOptions);

// ---------- live scores: while the Feed is open and on screen, ask every half minute and slide in what's new
const EVERY = 30e3, onFeed = () => /^\/(feed|community)\b/.test(address());
let asked = 0;
const askLive = () => { asked = Date.now(); return json('/api/live', { cache: 'no-store' }); }; // past the browser's copy; the host's shared one still spares the database
async function getLive(answer = askLive()) {
  const l = await answer;
  if (l.ready && !l.plays) return;
  const first = !live.plays;
  live = { ...l, off: !l.ready }; // off: this host has no live feed, which is not an error
  if (!onFeed()) { if (first) { const refocus = holdFocus(); showAtlas(); showNewest(); refocus(); } } else if (first) again(); else slideIn();
}
const checkLive = () => { if (onFeed() && !document.hidden && Date.now() - asked >= EVERY - 1e3) getLive().catch(() => {}); };

function slideIn() {
  const rows = () => [...main.querySelectorAll('li[data-key]')], old = new Map(rows().map(li => [li.dataset.key, li]));
  const next = document.createElement('template');
  next.innerHTML = pages.feed().html;
  const added = [...next.content.querySelectorAll('li[data-key]')].filter(li => !old.has(li.dataset.key));
  // A row is news when it's later than every row of its kind: milestones come in later than scores
  const isMark = li => 'mark' in li.dataset, when = li => +li.dataset.key.split(':').at(-1), list = mark => [...old.values()].filter(li => isMark(li) === mark);
  const had = new Map([true, false].map(mark => [mark, { newest: Math.max(0, ...list(mark).map(when)), top: rows()[0]?.getBoundingClientRect().top ?? 0 }]));
  const fresh = added.filter(li => when(li) > had.get(isMark(li)).newest);
  if (!added.length) return;
  // Keep the rows already there, what has focus, and the reader's place on the page
  const focus = document.activeElement, at = focus?.matches('.chip, .clear') ? `.${focus.matches('.clear') ? 'clear' : 'chip'}[href="${focus.getAttribute('href')}"]` : 'more' in (focus?.dataset ?? {}) ? '[data-more]' : focus?.dataset?.diffs ? `[data-diffs="${focus.dataset.diffs}"]` : null;
  const anchor = rows().find(li => li.getBoundingClientRect().top >= 0), top = anchor?.getBoundingClientRect().top;
  const inView = li => had.get(isMark(li)).top >= 0; // its list starts on screen; otherwise the reader has scrolled past it
  for (const li of next.content.querySelectorAll('li[data-key]')) if (old.has(li.dataset.key)) { const row = old.get(li.dataset.key); row.classList.remove('fresh'); li.replaceWith(row); } // or it would flash again
  main.replaceChildren(next.content);
  if (at) main.querySelector(at)?.focus({ preventScroll: true }); else if (focus !== document.activeElement && focus?.isConnected) focus.focus({ preventScroll: true });
  // Make up for what came in above the screen, not for the rows about to slide in on it
  const shown = fresh.filter(inView);
  for (const li of shown) li.style.display = 'none';
  if (scrollY && anchor?.isConnected) scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: 'instant' });
  for (const li of shown) li.style.display = '';
  for (const li of fresh) {
    li.classList.add('fresh');
    if (!inView(li) || matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
    const height = `${li.offsetHeight}px`;
    li.animate([{ height: 0, paddingBlock: 0, overflow: 'hidden', opacity: 0, transform: 'translateY(-1.5rem)' }, { height, overflow: 'hidden', opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  }
  if (fresh.length) document.getElementById('news').textContent = fresh.length === 1 ? `New ${isMark(fresh[0]) ? 'milestone' : 'score'}: ${fresh[0].querySelector('.map').innerText}` : `${fresh.length} new in the Feed`;
}

// The Feed remembers the filters someone picks, not the ones in a link they were sent
main.addEventListener('click', e => { const a = e.target.closest('.filters a[href^="/feed?"]'); if (a) store.set('feed', feedQuery({ ...feedFilter(a.search), month: null })); });
main.addEventListener('click', e => {
  const jump = e.target.closest('a[data-jump]:not([aria-current])');
  if (jump && !(e.ctrlKey || e.metaKey || e.shiftKey)) toLeft = jump.dataset.jump;
  const a = e.target.closest('a[data-place], .hit');
  if (a) { e.preventDefault(); view.place = a.dataset.place; showAtlas(); sayPlace(); main.querySelector(`a[data-place="${view.place}"]`)?.focus(); return; }
  const row = e.target.closest('.folds'), b = e.target.closest('button') ?? (row && !e.target.closest('a, .diffs') && !String(getSelection()) ? row.querySelector('.fold') : null);
  if (!b) return;
  if (b.dataset.go) { const h = document.getElementById(b.dataset.go); h.tabIndex = -1; h.scrollIntoView(); h.focus({ preventScroll: true }); }
  else if (b.dataset.give) { if (b.getAttribute('aria-pressed') !== 'true' && (b.dataset.give !== 'admin' || sureAdmin(b.closest('li').querySelector('[data-unrole]').dataset.name))) changeStaff({ do: 'role', who: `https://osu.ppy.sh/users/${b.dataset.user}`, role: b.dataset.give }, `[data-cog="${b.dataset.user}"]`); }
  else if (b.dataset.vote) changeSongs({ do: 'vote', song: +b.dataset.vote, on: b.getAttribute('aria-pressed') !== 'true' }, `[data-vote="${b.dataset.vote}"]`);
  else if ('join' in b.dataset) { if (b.dataset.join || 'asking' in b.dataset || confirm('Leave the round? Your votes won’t count any more.')) changeSongs({ do: 'join', on: !!b.dataset.join }, '[data-join]'); }
  else if (b.dataset.let) changeSongs({ do: 'let', user: +b.dataset.let, on: !!b.dataset.on }, `[data-let="${b.dataset.let}"]`);
  else if (b.dataset.drop) { if (confirm('Remove this song and its votes?')) changeSongs({ do: 'remove', song: +b.dataset.drop }, '#song-form input, [data-vote]'); }
  else if ('start' in b.dataset) { starting = !!b.dataset.start; drawSongs(); main.querySelector(starting ? '#round-form input' : '#songs [data-start]')?.focus({ preventScroll: true }); }
  else if (b.dataset.reopen) { if (confirm(`Reopen round ${b.dataset.reopen}? It leaves Earlier rounds until you finish it again.`)) changeSongs({ do: 'reopen', round: roundNo() }, '#look-form input'); }
  else if (b.dataset.unrole) { if (confirm(`Take the role away from ${b.dataset.name}?`)) changeStaff({ do: 'unrole', user: +b.dataset.unrole }, '#role-form input'); }
  else if (b.dataset.copy) copyLink(b);
  else if (b.dataset.bounty) pressBounty(b.dataset);
  else if (b.dataset.link) pressLink(b.dataset);
  else if (b.dataset.unblock) changeStaff({ do: 'unblock', user: +b.dataset.unblock }, '#block-form input');
  else if ('unnotice' in b.dataset) { if (confirm('Take the notice down for everyone?')) changeStaff({ do: 'notice', text: '', url: '' }, '#notice-form input'); }
  else if ('cast' in b.dataset) castVote();
  else if ('edit' in b.dataset) { editing = true; drawPoll('', '', picks.length < PICKS ? '#pick' : '#how'); document.getElementById('pick')?.scrollIntoView({ block: 'nearest' }); }
  else if ('keep' in b.dataset) { asSent(); drawPoll('', '', '[data-edit]'); }
  else if (b.dataset.unpick) { picks = picks.filter((_, i) => i !== +b.dataset.unpick); drawPoll('', '', '#pick'); }
  else if (b.dataset.move) { const i = +b.dataset.move, to = i + +b.dataset.by, list = [...picks]; [list[i], list[to]] = [list[to], list[i]]; picks = list; const at = by => `[data-move="${to}"][data-by="${by}"]:not(:disabled)`; drawPoll('', '', at(b.dataset.by)); if (document.activeElement === document.body) main.querySelector(at(-b.dataset.by))?.focus({ preventScroll: true }); }
  else if (b.dataset.close) { if (confirm(`Close the vote for ${b.dataset.close}? Only admins see the results until you show them to everyone.`)) changePoll({ do: 'close', year: +b.dataset.close }, `The vote for ${b.dataset.close} is closed.`, '#poll-said'); }
  else if (b.dataset.show && !b.dataset.signup) { if (confirm(`Show the results of the ${b.dataset.show} vote to everyone?`)) changePoll({ do: 'show', year: +b.dataset.show }, `Everyone can see the results for ${b.dataset.show} now.`, '#poll-said'); }
  else if (b.dataset.unmap) changeStaff({ do: 'map', week: latestWeek().key, level: b.dataset.unmap, map: '' }, `#map-${b.dataset.unmap} input`);
  else if (b.dataset.feed) { const on = b.getAttribute('aria-checked') !== 'true', off = site.feedOff.filter(k => k !== b.dataset.feed); b.setAttribute('aria-checked', on); changeStaff({ do: 'feed', off: on ? off : [...off, b.dataset.feed] }, `[data-feed="${b.dataset.feed}"]`); }
  else if (b.dataset.signup) { if (b.matches('.switch')) b.setAttribute('aria-checked', b.dataset.show); changeStaff({ do: 'signup', slug: b.dataset.signup, show: b.dataset.show === 'true' }, `[data-signup="${CSS.escape(b.dataset.signup)}"]`); }
  else if (b.dataset.uncup) { if (confirm(`Remove ${b.dataset.name}?`)) changeStaff({ do: 'untournament', id: +b.dataset.uncup }, '#cup-form input'); }
  else if (b.dataset.place) { view.place = b.dataset.place; showAtlas(); sayPlace(); main.querySelector(`button[data-place="${view.place}"]`)?.focus(); }
  else if (b.dataset.left) { const list = `#${b.dataset.left}`, shown = main.querySelectorAll(`${list} li`).length; view[list === '#left' ? 'left' : 'leftConv']++; showCompletion(); main.querySelector(`${list} li:nth-child(${shown + 1}) a`)?.focus({ preventScroll: true }); }
  else if (b.dataset.diffs) { const key = `set:${b.dataset.diffs}`, open = !view.opened.delete(key); if (open) view.opened.add(key); b.setAttribute('aria-expanded', open); b.nextElementSibling.hidden = !open; }
  else if ('listed' in b.dataset) setListed(b);
  else if (b.dataset.reveal) { view.opened.add(b.dataset.reveal); const list = b.previousElementSibling, first = list.querySelector('[hidden]'); for (const row of list.querySelectorAll('[hidden]')) row.hidden = false; b.remove(); first?.querySelector('a')?.focus({ preventScroll: true }); }
  else if ('more' in b.dataset) { view.pages++; render(); main.querySelector('[data-more]')?.focus({ preventScroll: true }); }
  else if (b.dataset.mod) setTry('mods', b.dataset.mod !== 'any' && modLine(flipMod(b.dataset.mod)) || 'all', b.dataset.mod);
  else if ('untry' in b.dataset) setTry();
  else if (b.dataset.try) setTry(b.dataset.try, b.dataset.value);
  else if (b.dataset.own) { const f = b.nextElementSibling; f.hidden = !f.hidden; b.setAttribute('aria-expanded', !f.hidden); if (!f.hidden) f.elements.from.focus(); }
  else if (b.dataset.maps) { view.maps = b.dataset.maps; for (const x of main.querySelectorAll('[data-maps]')) { x.setAttribute('aria-pressed', x === b); main.querySelector(`#m-${x.dataset.maps}`).hidden = x !== b; } showFarmPicks(byId.get(+address().split('/')[2])); }
});
// Pointing just beside a country lights it up, like pointing at it
main.addEventListener('pointerover', e => { const c = e.target.closest('.hit')?.dataset.place; for (const a of main.querySelectorAll('.atlas a[data-place]')) a.classList.toggle('near', a.dataset.place === c); });
main.addEventListener('input', e => {
  if (e.target.form?.dataset.server) return freshInvites();
  if (e.target.dataset.list && e.detail !== 'chosen') openOptions(e.target);
  if (e.target.form?.dataset.range) { e.target.setCustomValidity(''); return; }
  const { id, value } = e.target;
  if (e.target.dataset.best) { best[e.target.dataset.best] = value; keepDraft(poll.now); main.querySelector('.cast').innerHTML = castRow(poll.now); document.getElementById('filled').textContent = filled(); if (asking) openOptions(asking); return; } // the count can take a new line on a small phone and move the box
  if (id === 'pick') { if (e.detail === 'chosen') addPick(value); return; }
  if (id === 'find') { view.find = value; view.pages = 1; document.getElementById('rows').innerHTML = board(); return; }
  if (SEARCH[id] && e.detail === 'chosen') findPlayer(id); // not while typing: one name can start with another
});
// The boxes that find one player: where each goes, and where it says that nobody matches
const SEARCH = {
  'me-name': { miss: 'me-miss', to: p => `/player/${p.id}` },
  versus: { miss: 'versus-miss', to: p => `/compare/${address().split('/')[2]}/${p.id}` },
};
function findPlayer(id) {
  const box = document.getElementById(id), name = box.value.trim(), said = document.getElementById(SEARCH[id].miss);
  if (!name) return;
  closeOptions(); // they would cover what it says below
  if (loading('players')) said.textContent = 'Looking…';
  // The exact name, or else the first suggestion
  need('players').then(() => {
    if (!said.isConnected) return; // they went somewhere else meanwhile
    const same = o => o.value.toLowerCase() === name.toLowerCase(), found = closest(LISTS[box.dataset.list](), name), own = !found.some(same) && LISTS.players().find(same), p = found.find(same) ?? found[0];
    if (own) said.textContent = `This is ${own.value}’s profile. Pick someone else to compare with.`;
    else if (p) go(SEARCH[id].to(p));
    else said.textContent = files.players === 'failed' ? NOT_LOADED : `“${name}” isn’t in the top ${n(1000)} of a Nordic country. Check the spelling.`;
  });
}
main.addEventListener('submit', e => {
  if (e.target.dataset.range) {
    e.preventDefault();
    const k = e.target.dataset.range, range = [];
    for (const box of [e.target.elements.from, e.target.elements.to]) {
      const text = box.value.trim(), x = text ? OWN[k].read(text) : null;
      if (text && x == null) { box.setCustomValidity(`Write it like ${OWN[k].hints[1]}`); box.reportValidity(); return; }
      range.push(x);
    }
    if (range[0] != null && range[1] != null && range[0] > range[1]) range.reverse();
    view.own[k] = range; setTry(k, range.some(x => x != null) ? 'own' : 'all');
    return;
  }
  if (e.target.id === 'feedback-form') { e.preventDefault(); sendFeedback(e.target); return; }
  if (e.target.id === 'pick-form') { e.preventDefault(); addPick(e.target.elements.pick.value); return; }
  if (e.target.id === 'poll-form') { e.preventDefault(); const f = e.target.elements, year = poll.now?.year ?? +f.year.value; changePoll({ do: 'open', year, closes: new Date(f.closes.value).toISOString() }, `Saved. Voting for ${year} is open.`, '#poll-said'); return; }
  if (e.target.id === 'song-form') { e.preventDefault(); changeSongs({ do: 'suggest', ...Object.fromEntries(new FormData(e.target)) }, '#song-form input, [data-vote]'); return; }
  if (e.target.id === 'round-form') { e.preventDefault(); const f = e.target.elements; if (noRound() && !f.date.value && !f.signups.checked && !f.suggestions.checked) { drawSongs('Set a start time or open sign-ups first.', '', 'round'); for (const k of ['signups', 'suggestions']) main.querySelector(`#round-form [name=${k}]`).checked = false; main.querySelector('#round-form input').focus({ preventScroll: true }); return; } changeSongs({ do: 'round', round: roundNo(), date: f.date.value ? new Date(f.date.value).toISOString() : '', signups: f.signups.checked, suggestions: f.suggestions.checked, voting: !!f.voting?.checked, song: f.song?.value ?? '', file: f.file?.value ?? '' }, '#round-form button'); return; }
  if (e.target.id === 'look-form') { e.preventDefault(); changeSongs({ do: 'look', round: roundNo(), set: e.target.elements.set.value }, '#look-form input').then(() => main.querySelector('#finish-form select')?.focus({ preventScroll: true })); return; }
  if (e.target.id === 'finish-form') { e.preventDefault(); changeSongs({ do: 'finish', round: roundNo(), set: `https://osu.ppy.sh/beatmapsets/${found.set}`, mappers: Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, +v])) }, '#round-form button'); return; }
  if (e.target.id === 'role-form') { e.preventDefault(); const to = Object.fromEntries(new FormData(e.target)); if (to.role !== 'admin' || sureAdmin(to.who.trim())) changeStaff({ do: 'role', ...to }, '#role-form input'); return; }
  if (e.target.matches('.bounty-form')) {
    e.preventDefault();
    const sent = Object.fromEntries(new FormData(e.target)), id = +e.target.dataset.id || undefined;
    if (sent.for === 'map') delete sent.title, delete sent.about; else delete sent.map;
    changeBounty(e.target.dataset.won ? { do: 'wonbounty', id, ...sent } : { do: 'bounty', id, ...sent, ends: sent.ends && new Date(sent.ends).toISOString() }, e.target);
    return;
  }
  if (e.target.matches('.link-form')) { e.preventDefault(); changeLink({ do: 'link', id: +e.target.dataset.id || undefined, ...Object.fromEntries(new FormData(e.target)) }, e.target); return; }
  if (e.target.id === 'block-form') { e.preventDefault(); changeStaff({ do: 'block', ...Object.fromEntries(new FormData(e.target)) }, '#block-form input'); return; }
  if (e.target.id === 'notice-form') { e.preventDefault(); changeStaff({ do: 'notice', ...Object.fromEntries(new FormData(e.target)) }, '#notice-form input'); return; }
  if (e.target.dataset.level) { e.preventDefault(); changeStaff({ do: 'map', week: latestWeek().key, level: e.target.dataset.level, map: e.target.elements.map.value }, `#${e.target.id} input`); return; }
  if (e.target.dataset.server) { e.preventDefault(); changeStaff({ do: 'server', place: e.target.dataset.server, url: e.target.elements.url.value }, `[data-server="${e.target.dataset.server}"] input`); return; }
  if (e.target.id === 'cup-form') { e.preventDefault(); changeStaff({ do: 'tournament', ...Object.fromEntries(new FormData(e.target)) }, '#cup-form input'); return; }
  const box = e.target.querySelector('#me-name, #versus'); // not the sign-out form
  if (box) { e.preventDefault(); findPlayer(box.id); }
});
document.getElementById('theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  store.set('theme', root.dataset.theme = dark ? 'light' : 'dark');
});
// On the smallest screens the main menu is behind a button. A click anywhere closes it again, also on one of its links
const bars = document.getElementById('menu'), showMenu = on => bars.setAttribute('aria-expanded', on);
document.addEventListener('click', e => showMenu(bars.contains(e.target) && bars.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && bars.getAttribute('aria-expanded') === 'true') { showMenu(false); bars.focus(); } });
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });

// The settings are small and usually here before the rest. The notice is drawn together with the page, so it doesn't push that down
const settings = json('/api/site').catch(() => null);
const firstLive = askLive();
firstLive.catch(() => {}); // looked at below
try {
  const outlines = address() === '/' && json('/data/nordic-map.json').then(m => { atlas = m; }, () => {}); // so the map is drawn with the rest of the home page
  [data, weekly, session] = await Promise.all([json('/data/nordic.json'), json('/data/weekly.json'), json('/api/me').catch(() => session),
    Promise.race([firstPoll(), new Promise(r => setTimeout(r, /^\/events\b/.test(address()) ? 2000 : 0))]), outlines]); // Events needs it for the order of its tabs
  byId = new Map(data.players.map(p => [p.id, p]));
  plays = new Map(); boards = new Map();
  data.maps = {}; data.stars = {}; // filled by need()
  document.getElementById('updated').textContent = `Updated ${new Date(data.updated).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`;
  document.getElementById('account').innerHTML = session.user ? `<a class="me-name icon" ${guest() ? `href="https://osu.ppy.sh/users/${+session.user.id}/fruits" title="Your osu! profile"` : `href="/player/${session.user.id}" title="Your profile"`}><img src="https://a.ppy.sh/${+session.user.id}" alt="" width="28" height="28"><span>${esc(session.user.name)}</span></a> <form action="/api/login" method="post"><button class="icon">Sign out</button></form>` : session.ready ? '<a class="icon" href="/api/login">Sign in</a>' : '';
  document.getElementById('feedback').hidden = !session.feedback;
  const soon = ms => new Promise(r => setTimeout(r, ms)), known = session.user && askStaff();
  // Nothing moves after it is drawn: that waits for the notice and the newest bounties and, for who changes the bounties or links, for the form above them
  const [early, now] = await Promise.all([Promise.race([settings, soon(3000)]), Promise.race([firstLive.catch(() => {}), soon(300)]),
    known && store.get('staff') && /^\/(bounties(\/completed)?|links)(\?|$)/.test(address()) && Promise.race([known, soon(3000)])]);
  if (early && !staff?.site) applySite(early);
  if (now?.plays) live = { ...now, off: !now.ready }; // in time to be drawn with the rest, so the numbers don't change after
  render();
  addEventListener('popstate', render); // go() too
  if (!live.plays) getLive(firstLive).catch(() => {}).finally(() => { liveTried = true; if (!live.plays) { const refocus = holdFocus(); showAtlas(); refocus(); } const said = document.getElementById('live-said'); if (said) said.textContent = liveState(); if (onFeed() && !live.plays) again(); });
  if (!early) settings.then(s => { if (!s) { site.late = false; if (/^bounties\/./.test(lastPath)) again(); return; } applySite(s); if (Object.keys(s.weeks).length && /^\/(challenges|map\/\d+)?$/.test(address()) && !main.querySelector('input:focus')) again(); });
  known?.then(() => { store.set('staff', staff?.role && '1'); if (looksAfter()) document.getElementById('account').insertAdjacentHTML('afterbegin', '<a class="icon" href="/admin">Admin</a> '); if (!main.querySelector('.bounty-bar') && (runsBounties() && /^bounties(\/completed)?$/.test(lastPath) || manages() && lastPath === 'links')) again(); });
  setInterval(checkLive, EVERY);
  setInterval(() => { for (const c of main.querySelectorAll('[data-since], [data-ends]')) parts(ticking(c.dataset)).forEach(([x, k], i) => { const { firstChild: b, lastChild: l } = c.children[i]; if (b.textContent !== x) b.textContent = x; if (l.data !== k) l.data = k; }); }, 1000);
  setInterval(() => { const t = document.getElementById('closes-in'); if (t) t.textContent = countdown(t.dateTime); }, 1e4);
  addEventListener('popstate', checkLive);
  document.addEventListener('visibilitychange', checkLive);
} catch (e) {
  console.error(e);
  settings.then(s => { if (s) drawNotice(s); }); // it may say why
  main.innerHTML = '<div class="wrap loading" role="alert">The leaderboard didn’t load. Refresh the page to try again.</div>';
}

// The Feed's pp and country lists close on a click elsewhere or Escape
// Links to other pages here open without loading the site again. An old address with a # works too
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const to = new URL(a.getAttribute('href'), location);
  if (to.origin !== location.origin || /^\/api\/|\./.test(to.pathname)) return;
  e.preventDefault();
  go(to.hash.startsWith('#/') ? to.hash.slice(1) : to.pathname + to.search);
});
// Sign-in links come back to the page they were clicked on
document.addEventListener('click', e => { const a = e.target.closest('a[href^="/api/login"]:not([href="/api/login?to=events/speedmapping"])'); if (a) a.href = `/api/login?to=${encodeURIComponent(address().slice(1).split('?')[0] || 'home')}`; });
document.addEventListener('click', e => { for (const d of document.querySelectorAll('details.pick[open]')) if (!d.contains(e.target)) d.open = false; });
document.addEventListener('keydown', e => { const d = e.key === 'Escape' && document.querySelector('details.pick[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });
