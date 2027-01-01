// What each page is about, for the embed Discord shows with a link: { title, text, card }. card is what api/_card.js draws the picture from. alt: what the picture says, when text says something else. Search engines and screen readers get that one.
// The leaderboards follow the same rules as the ones in site/app.js, so an embed never shows another order than the page.
import { readFile } from 'node:fs/promises';
import { bountiesNow, bountyOver, bountyStats, byPp, countries, cupSlug, firstYear, lastDay, openNow, overNow, payers, remembered, renumbered, tournamentsPast, winners } from '../site/events.js';
import { goalShort } from '../site/mods.js';
import { on, query as ask, settings, site } from './_events.js';

export const read = name => readFile(new URL(`../site/${name}`, import.meta.url), 'utf8');
const kept = {}; // a file is read once per server; a data refresh starts new ones
const load = name => kept[name] ??= read(`data/${name}.json`).then(JSON.parse).catch(e => { delete kept[name]; throw e; });

const n = x => Math.round(x).toLocaleString('en-US').replace(/,/g, ' ');
const short = x => x >= 1e9 ? `${x < 1e10 ? (x / 1e9).toFixed(1) : n(x / 1e9)} bn` : x >= 1e6 ? `${n(x / 1e6)} m` : n(x);
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const inCountry = c => (c === 'FO' ? 'the ' : '') + countries[c];
const day = (d, how) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/Oslo', ...how }).replace(',', '');
const asOf = async () => `s of ${day((await load('nordic')).updated)}`;
const known = (list, x) => list.includes(x) ? x : null;
const ID = /^[1-9]\d*$/;

// Everyone on the site: nordic.json has the best 50 per country, players.json the others (the order of its fields: pack in tools/update.mjs)
let people; // kept like the files
const everyone = () => people ??= Promise.all([load('nordic'), load('players')]).then(([a, b]) => {
  const all = [...a.players, ...b.players.map(([id, name, country, rank, nordic, pp, acc, plays, , firsts, inactive]) => ({ id, name, country, rank, nordic, pp, acc, plays, firsts, inactive: !!inactive }))];
  return { by: new Map(all.map(p => [p.id, p])), ranked: all.filter(p => p.nordic != null).sort((a, b) => a.nordic - b.nordic) };
}).catch(e => { people = null; throw e; });
// Only what one page shows of the two big files, for site/app.js: a map with everyone's plays on it, one player's top plays, and everyone's best play
export async function mapPlays(id) {
  const files = await Promise.all([load('best'), load('plays')]);
  return { id: +id, map: files.map(f => f.maps[id]).find(Boolean) ?? null, scores: files.flatMap(f => f.scores.filter(s => s[1] === +id)), stars: Object.fromEntries(files.flatMap(f => Object.entries(f.stars).filter(([k]) => k.startsWith(`${id}:`)))) };
}
export async function playerPlays(id) {
  const files = await Promise.all([load('best'), load('plays')]), scores = files.map(f => f.scores.filter(s => s[0] === +id)).find(l => l.length) ?? [], ids = new Set(scores.map(s => `${s[1]}`));
  const pick = (k, of) => Object.fromEntries(files.toReversed().flatMap(f => Object.entries(f[k]).filter(([x]) => ids.has(of(x))))); // best.json goes first, as on the site
  return { id: +id, scores, maps: pick('maps', x => x), stars: pick('stars', x => x.split(':')[0]) };
}
export async function bestPlays() {
  const files = await Promise.all([load('best'), load('plays')]), top = new Map();
  for (const s of files.flatMap(f => f.scores)) if (!(top.get(s[0])?.[2] >= s[2])) top.set(s[0], s);
  return { plays: [...top.values()].map(([uid, map, pp, , , , mods]) => [uid, map, pp, mods, files.map(f => f.maps[map]).find(Boolean).title]) };
}
// The maps still left in the monthly dump that someone has a top play on without NoFail, and from which countries: { map id: [countries] }. The same rule as clearedBy in site/app.js
export async function newClears() {
  const [{ left }, { scores }, { players }, all] = await Promise.all(['completion', 'best', 'nordic', 'players'].map(load));
  const open = new Set(left.map(m => m.map)), from = new Map([...all.players.map(p => [p[0], p[2]]), ...players.map(p => [p.id, p.country])]), out = {};
  for (const [uid, map, , , , , mods] of scores) if (open.has(map) && !mods.includes('NF') && from.get(uid) && !out[map]?.includes(from.get(uid))) (out[map] ??= []).push(from.get(uid));
  return out;
}
const saved = async () => (await Promise.all([load('best'), load('plays')])).flatMap(f => f.scores); // [player, map, pp, …]
const face = p => ({ id: p.id, name: p.name, ...p.country && { country: p.country }, ...p.inactive && { faded: true }, ...Object.hasOwn(remembered, p.id) && { heart: true } });

// ---------- leaderboards. each: everyone in it with a number. say: the number, in the picture
const SORTS = {
  pp: { title: 'Top Nordic players', there: 'Top players', text: 'The most pp', sub: async () => `By pp, a${await asOf()}`, unit: 'pp', say: n, each: async () => (await everyone()).ranked.map(p => ({ p, x: p.pp })) },
  gains: { title: 'Most pp gained', text: 'Who gained the most pp', unit: 'pp', say: x => `+${n(x)}`,
    sub: async () => {
      const { gains, updated } = await load('nordic'), since = gains?.map(g => g[4]).sort()[0];
      return !since ? '' : Math.round((new Date(updated) - new Date(since)) / 864e5 - 30.5) === 0 ? 'In the last 30 days' : `Since ${day(since)}`;
    },
    each: async () => {
      const { gains = [] } = await load('nordic'), { by } = await everyone(), since = gains.map(g => g[4]).sort()[0];
      return gains.map(([id, name, country, x, from]) => ({ p: by.get(id) ?? { id, name, country }, x, ...from > since && { note: `since ${day(from, { month: 'short' })}` } }));
    } },
  best: { title: 'Best plays', text: 'The best single play of each player', sub: () => 'Each player’s highest pp play', unit: 'pp', say: n,
    each: async () => {
      const top = new Map();
      for (const [uid, , pp] of await saved()) if (!(top.get(uid) >= pp)) top.set(uid, pp);
      return (await everyone()).ranked.filter(p => top.has(p.id)).map(p => ({ p, x: top.get(p.id) }));
    } },
  firsts: { title: 'Most global #1s', text: 'Who has the most global first places', sub: () => 'First places on osu!’s own leaderboards', unit: '', say: n, each: async () => (await everyone()).ranked.filter(p => p.firsts).map(p => ({ p, x: p.firsts })) },
  score: { title: 'Most ranked score', text: 'Who has the most ranked score', sub: async () => `A${await asOf()}`, unit: '', say: short,
    each: async () => { const { by } = await everyone(); return ((await load('nordic')).byScore ?? []).map(p => ({ p: { ...p, inactive: by.get(p.id)?.inactive }, x: p.score })); } },
  plays: { title: 'Highest play count', text: 'Who has played the most', sub: async () => `A${await asOf()}`, unit: 'plays', say: n, each: async () => (await everyone()).ranked.map(p => ({ p, x: p.plays })) },
};
async function leaderboard(q) {
  let by = known(Object.keys(SORTS), q.get('by')) ?? 'pp';
  if (by === 'firsts' && (await now()).feedOff.includes('global')) by = 'pp'; // an admin turned them off
  const c = known(Object.keys(countries), q.get('country')), sort = SORTS[by], order = (await sort.each()).sort((a, b) => b.x - a.x), sub = await sort.sub();
  const top = order.filter(r => !c || r.p.country === c).slice(0, 5), title = c ? `${sort.there ?? sort.title} in ${inCountry(c)}` : sort.title;
  return { title, text: `${sort.text}${c ? ` in ${inCountry(c)}` : ' in the Nordics'}${by === 'gains' && sub ? ` ${sub[0].toLowerCase()}${sub.slice(1)}` : ''}.`,
    card: top.length && { kind: 'list', title, sub, plant: c, rows: top.map(r => ({ ...face(r.p), value: sort.say(r.x), unit: r.note ?? sort.unit })) } };
}

// The one address of a page's picture, so there aren't endless others to draw
export const plainPath = (path, q) => {
  const parts = path.split('/').filter(Boolean), say = { by: known(Object.keys(SORTS), q.get('by')), country: known(Object.keys(countries), q.get('country')) };
  return ['/' + parts.slice(0, { leaderboard: 1, challenges: 1, compare: 3 }[parts[0]] ?? 2).join('/'), new URLSearchParams(parts[0] === 'leaderboard' ? Object.entries(say).filter(([, v]) => v) : [])];
};

// ---------- the other pages
// What admins set on the site: swapped weekly maps, hidden parts of the Feed, and when the yearly vote closes
async function rows() { return on() ? (await ask([settings]))[0] : []; }
const now = async () => site(await rows());

async function player(id) {
  const p = ID.test(id) && (await everyone()).by.get(+id);
  if (!p) return null;
  const facts = [p.nordic && [`#${n(p.nordic)}`, 'in the Nordics'], p.rank && [`#${n(p.rank)}`, `in ${inCountry(p.country)}`], [n(p.pp), 'pp'], [`${p.acc.toFixed(2)}%`, 'accuracy']].filter(Boolean), ranks = facts.filter(f => f[0][0] === '#').map(f => f.join(' ')).join(', ');
  return { title: p.name, text: `${ranks ? `${ranks}. ` : ''}${n(p.pp)} pp, ${p.acc.toFixed(2)}% accuracy.`, card: { kind: 'player', ...face(p), faded: undefined, place: countries[p.country], facts } };
}
async function compare(a, b) {
  if (!ID.test(a) || !ID.test(b) || a === b) return null;
  const { by } = await everyone(), p = by.get(+a), r = by.get(+b);
  if (!p || !r) return null;
  const all = await saved(), of = x => new Map(all.filter(s => s[0] === x.id).map(s => [s[1], s[2]])), [mine, theirs] = [of(p), of(r)], both = [...mine].filter(([m]) => theirs.has(m));
  const ahead = both.filter(([m, pp]) => pp > theirs.get(m)).length, behind = both.filter(([m, pp]) => pp < theirs.get(m)).length;
  return { title: `${p.name} vs ${r.name}`, text: `${n(p.pp)} pp against ${n(r.pp)} pp.${both.length ? ` ${both.length} ${both.length === 1 ? 'map' : 'maps'} in both top 100s.` : ''}`,
    card: { kind: 'versus', sides: [[p, ahead], [r, behind]].map(([x, won]) => ({ ...face(x), faded: undefined, pp: `${n(x.pp)} pp`, ...both.length && { won: `ahead on ${won}` } })), shared: both.length ? `${both.length} ${both.length === 1 ? 'map' : 'maps'} in both top 100s` : '' } };
}
async function map(id) {
  if (!ID.test(id)) return null;
  const weeks = Object.values((await load('weekly')).weeks), files = await Promise.all([load('best'), load('plays')]), m = files.map(f => f.maps[id]).find(Boolean) ?? weeks.map(w => w.maps[id]).find(Boolean)
    ?? Object.values((await now().catch(() => ({}))).weeks ?? {}).flatMap(w => Object.values(w)).find(x => x.map === +id)?.info; // swapped in by an admin since the last refresh
  if (!m) return null;
  const { by } = await everyone(), best = (await saved()).filter(s => s[1] === +id && by.has(s[0])).sort((a, b) => b[2] - a[2])[0], p = best && by.get(best[0]);
  return { title: `${m.artist} – ${m.title}`, text: `${m.sr.toFixed(2)}★ ${m.diff}, ${clock(m.len)}, ${m.bpm} BPM, mapset by ${m.mapper}.`,
    card: { kind: 'map', set: m.set, artist: m.artist, title: m.title, stars: m.sr.toFixed(2), diff: m.diff, ...p && { best: { ...face(p), faded: undefined, pp: `${n(best[2])} pp` } } } };
}
async function challenges() {
  const { weeks } = await load('weekly'), key = Object.keys(weeks).sort().pop(), week = weeks[key], { by } = await everyone(), swaps = (await now()).weeks[key] ?? {};
  const maps = week.picks.map(({ level, map }) => {
    const id = swaps[level]?.map ?? map, m = swaps[level]?.info ?? week.maps[id], [s] = week.scores.filter(s => s[1] === id && by.has(s[0])).sort(byPp);
    return { level, set: m.set, title: m.title, stars: m.sr.toFixed(2), ...s && { leader: { ...face(by.get(s[0])), faded: undefined } } };
  });
  return { title: 'This week’s maps', text: 'One easy, one medium and one hard. Most pp wins each map.', card: { kind: 'week', title: 'This week’s maps', sub: `Pass them by ${lastDay(key)}`, maps } };
}
// The ones nobody has won yet
async function bounty() {
  const open = openNow((await now().catch(() => ({}))).bounties);
  return { title: 'Bounties', text: 'For feats on osu!catch maps, such as the first FC.', alt: 'Win osu!supporter or money.',
    card: open.length && { kind: 'list', title: 'Bounties', sub: 'Win osu!supporter or money', wide: true, ...open.length > 6 && { more: `and ${open.length - 6} more` }, rows: open.slice(0, 6).map(b => ({ set: b.set ?? 0, name: b.title, asks: goalShort(b.goal), value: b.prize })) } };
}
async function bountyTop() {
  const [{ by }, { bounties }] = await Promise.all([everyone(), now().catch(() => ({}))]), top = bountyStats(bounties).winners.slice(0, 5);
  return { title: 'Bounty stats', text: 'Who has won the most, and who put them up.',
    card: top.length && { kind: 'list', title: 'Most bounties won', rows: top.map(x => ({ ...face(by.get(x.id) ?? x), country: undefined, value: n(x.count), unit: x.count === 1 ? 'bounty' : 'bounties' })) } };
}
// The ones that are over, and who won them
async function completed() {
  const done = overNow((await now().catch(() => ({}))).bounties);
  return { title: 'Completed bounties', text: 'Who won them, and how long it took.',
    card: done.length && { kind: 'list', title: 'Completed bounties', sub: 'And who won them', wide: true, ...done.length > 6 && { more: `and ${done.length - 6} more` }, rows: done.slice(0, 6).map(b => ({ set: b.set ?? 0, name: b.title, asks: goalShort(b.goal), value: b.won ? winners(b).map(x => x[1]).join(' and ') : 'Ended' })) } };
}
// One of them. Without the database it isn't known which there are, so that is an error and not a 404
async function oneBounty(id) {
  const b = bountiesNow((await now()).bounties).find(b => `${b.id}` === `${renumbered[id] ?? id}`);
  if (!b) return null;
  const end = b.won ? `Won by ${winners(b).map(x => x[1]).join(' and ')}` : bountyOver(b) ? 'Ended' : '', goal = b.goal.replace(/\.$/, '');
  const by = payers(b).map(x => x[1]), last = by.pop(), year = new Date(b.ends).getFullYear();
  return { title: `Bounty: ${b.title}`, text: `Bounty by ${by.length ? `${by.join(', ')} and ` : ''}${last}.${b.ends && !end ? ` Ends ${day(b.ends, year === new Date().getFullYear() ? {} : { year: 'numeric' })}.` : ''}`,
    alt: `${goal}. ${end || `Reward: ${b.prize}${b.also ? ` (${b.also})` : ''}`}.`,
    card: { kind: 'map', ...b.map ? { set: b.set, artist: b.artist, stars: b.sr.toFixed(2), diff: b.diff } : { artist: 'Bounty', diff: b.about }, title: b.title, bounty: { goal, prize: end || b.prize, also: end ? '' : b.also ?? '' } } };
}
function cup(slug) {
  const t = tournamentsPast.find(t => slug && cupSlug(t) === slug);
  if (!t) return null;
  const teams = t.top.map(x => x.players ?? [x]);
  return { title: t.name, text: `${t.year}. Won by ${teams[0].map(u => u[1]).join(', ')}. See the mappools and results.`,
    card: { kind: 'list', title: t.name, sub: `${t.year}${t.note ? `, ${t.note}` : ''}`, rows: teams.map(l => ({ ids: l.map(u => u[0]), name: l.map(u => u[1]).join(', ') })) } };
}
// The yearly vote while it's open. Never anything about who is ahead
async function votes() {
  const open = (await rows()).filter(r => r.key.startsWith('topvote:') && r.value > new Date().toISOString()).sort((a, b) => a.key < b.key ? 1 : -1)[0];
  if (!open) return { title: 'Top players by vote', text: 'The Nordic players the community voted for, year by year.' };
  const title = `Vote for the top 10 Nordic players of ${open.key.slice(8)}`;
  return { title, text: 'Sign in with osu! and pick your ten.', card: { kind: 'vote', title, sub: `Open until ${day(open.value, { weekday: 'long' })}` } };
}

async function lands() {
  const teams = [...Map.groupBy((await everyone()).ranked, p => p.country)].map(([country, list]) => ({ country, x: list.slice(0, 10).reduce((a, p) => a + p.pp, 0) })).sort((a, b) => b.x - a.x);
  return { title: 'Country against country', text: 'The pp of the 10 best osu!catch players in each Nordic country, added up.',
    card: teams.length && { kind: 'list', title: 'Country against country', sub: 'Top 10 players, combined pp', rows: teams.slice(0, 5).map(t => ({ country: t.country, name: countries[t.country], value: n(t.x), unit: 'pp' })) } };
}

// The same years as yearIn in site/app.js
function year(y) {
  const last = Math.max(firstYear, new Date().getUTCFullYear()), at = y === undefined ? last : /^\d{4}$/.test(y) && y >= firstYear && y <= last ? +y : null;
  return at && { title: `The year ${at}`, text: `What every Nordic osu!catch player did in ${at}.` };
}

const TEXTS = {
  feed: ['Feed', 'New top plays, first places and milestones from Nordic players, and newly ranked maps.'],
  stats: ['Stats', 'What the Nordic countries play, and when their top plays were set.'],
  events: ['Events', 'The yearly vote, the World Cup, tournaments and speedmapping.'],
  'events/worldcup': ['World Cup', 'The Nordic teams in the osu!catch World Cup.'],
  'events/tournaments': ['Tournaments', 'Tournaments to join, and the results of the Nordic cups.'],
  'events/speedmapping': ['Speedmapping', 'Suggest songs, vote, and see the maps from earlier rounds.'],
  discords: ['Discords', 'Catch the Beat for everyone, and servers for the Nordic countries.'],
  links: ['Links', 'Leaderboards, maps, tools and guides for osu!catch.'],
  feedback: ['Feedback', 'Something wrong, or an idea for the site? Tell us here.'],
  admin: ['Admin'],
};
TEXTS.community = TEXTS.feed; TEXTS.tournaments = TEXTS['events/tournaments']; // the pages' old names

// null when there's no such page
export async function about(path, q = new URLSearchParams()) {
  const parts = path.split('/').filter(Boolean), [name, a, b] = parts;
  switch (name) {
    case 'leaderboard': return leaderboard(q);
    case 'player': return player(a);
    case 'compare': return compare(a, b);
    case 'map': return map(a);
    case 'challenges': return challenges();
    case 'bounties': return a === 'completed' ? completed() : a === 'stats' ? bountyTop() : a ? oneBounty(a) : bounty();
    case 'cup': return cup(a);
    case 'year': return year(a);
    case 'countries': return lands();
  }
  if (name === 'events' && a === 'votes') return votes();
  if (name === 'events' && a && !Object.hasOwn(TEXTS, parts.join('/'))) return null;
  const said = [parts.join('/'), name].find(k => Object.hasOwn(TEXTS, k ?? ''));
  return said ? { title: TEXTS[said][0], text: TEXTS[said][1] } : null;
}
