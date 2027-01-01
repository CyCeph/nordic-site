// The yearly vote for the top Nordic players (Events, Top players by vote). Table ballots in db/events.sql.
// Nordic players of any rank can vote, and from elsewhere the top 5,000 of osu!catch (voteRank in site/events.js): up to 10 players from the Nordics in order, never themselves. 1st gives 10 points, 10th gives 1; equal points share a place.
// Next to that they can name one player for each specialty (specialists in site/events.js), or skip it. There the most votes win.
// Until a vote closes, everyone (admins too) only gets how many have voted. Who voted for whom is never sent to anyone else.
// After that only admins get the results, for the video, until one of them shows them to everyone. The others get { waiting: [{ year, votes }] }.
// GET ?voters tells admins who has voted, when, and their osu!catch rank when they first did (the newest vote, open or closed), never for whom.
// GET gives the open vote with your own list, and the results of closed ones. POST: { do: 'vote', year, picks: [osu! ids, best first], best: { hr: osu! id, … } } (nothing in either takes your vote back),
// and for admins { do: 'open', year, closes } (also to move the closing time, or to open a closed one again) { do: 'close', year } and { do: 'show', year }
import { askOsu, cookie, json, open, origin } from './_session.js';
import { NORDIC, body, manages, on, query, roleOf } from './_events.js';
import { remembered, specialists, topLists, voteRank } from '../site/events.js';

export const SIZE = 10;
// Players from the earlier lists count even when osu! doesn't show their profile any more
const known = new Map(topLists.flatMap(t => t.top).filter(x => x[1]).map(([, id, name]) => [id, name]).reverse());

// settings: 'topvote:2026' = when it closes, 'topshown:2026' = '1' once everyone may see the results
const kept = ["SELECT key, value FROM settings WHERE key LIKE 'topvote:%' OR key LIKE 'topshown:%'"];
const save = (key, value, me, now) => ['INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at', key, value, me.id, now];
const make = ['CREATE TABLE IF NOT EXISTS ballots (year INTEGER NOT NULL, user_id INTEGER NOT NULL, picks TEXT NOT NULL, best TEXT NOT NULL DEFAULT \'{}\', voted_at TEXT NOT NULL, rank INTEGER, PRIMARY KEY (year, user_id))']; // when a vote opens, so there is nothing to set up by hand
const count = year => ['SELECT count(*) AS n FROM ballots WHERE year = ?', year];
const mine = (year, id) => ['SELECT picks, best FROM ballots WHERE year = ? AND user_id = ?', year, id];
// picks is [[osu! id, name], …], best first, so j.key is 0 for first place
const points = year => [`SELECT json_extract(j.value, '$[0]') AS player, max(json_extract(j.value, '$[1]')) AS name, sum(${SIZE} - j.key) AS points
  FROM ballots b, json_each(b.picks) j WHERE b.year = ? GROUP BY player ORDER BY points DESC, player`, year];
// The winners of each specialty: [key, votes, [[osu! id, name], …]], more than one player when they're level
const firsts = year => [`SELECT j.key AS kind, json_extract(j.value, '$[0]') AS player, max(json_extract(j.value, '$[1]')) AS name, count(*) AS votes
  FROM ballots b, json_each(b.best) j WHERE b.year = ? GROUP BY kind, player ORDER BY votes DESC, player`, year];
const winners = rows => Object.keys(specialists).flatMap(k => { const of = rows.filter(r => r.kind === k); return of.length ? [[k, of[0].votes, of.filter(r => r.votes === of[0].votes).map(r => [r.player, r.name])]] : []; });
const ranked = rows => rows.map(r => [rows.findIndex(x => x.points === r.points) + 1, r.player, r.name, r.points]).filter(r => r[0] <= SIZE);

const read = (rows, now) => {
  const all = rows.filter(r => r.key.startsWith('topvote:')).map(r => ({ year: +r.key.slice(8), closes: r.value, shown: rows.some(x => x.key === `topshown:${r.key.slice(8)}` && x.value) })).sort((a, b) => b.year - a.year);
  return { now: all.find(v => v.closes > now), done: all.filter(v => v.closes <= now) };
};

// Since 2027: players who haven't played osu!catch in the year of the vote can't be picked (site/data/idle.json, from tools/update.mjs).
// If the list can't be read the vote goes through; the page checks it too.
async function idle(year, req) {
  if (year < 2027) return [];
  try {
    const r = await fetch(`${origin(req)}/data/idle.json`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`idle.json ${r.status}`);
    return (await r.json())[year] ?? [];
  } catch (e) { console.error(e); return []; }
}

// Whether someone can't vote because of their rank. It counts when they first vote: after that they can change their list, whatever their rank does.
// Kept for ten minutes, since the page asks on every visit while a vote is open.
const ranks = new Map(); // osu! id -> { barred, until }
async function barred(me) {
  if (NORDIC.includes(me.country)) return false;
  const had = ranks.get(me.id);
  if (had?.until > Date.now()) return had.barred;
  const u = await askOsu(`users/${me.id}/fruits?key=id`), rank = u?.statistics?.global_rank; // none for someone who hasn't played in a while
  const no = !NORDIC.includes(u?.country_code) && !(rank >= 1 && rank <= voteRank);
  ranks.set(me.id, { barred: no, until: Date.now() + 6e5 });
  return no;
}

// The statements for one change, or the reason it can't be done: [status, text]
async function change(b, me, at, now, req) {
  if (b.do === 'vote') {
    if (!at.now || b.year !== at.now.year) return [409, 'Voting has closed.'];
    const ids = b.picks, best = b.best ?? {};
    if (!Array.isArray(ids) || ids.length > SIZE || ids.some(x => !Number.isSafeInteger(x) || x < 1) || new Set(ids).size !== ids.length) return [400, `Pick up to ${SIZE} different players.`];
    if (typeof best !== 'object' || Array.isArray(best) || Object.entries(best).some(([k, x]) => !Object.hasOwn(specialists, k) || !Number.isSafeInteger(x) || x < 1)) return [400, 'Something is missing. Reload the page and try again.'];
    const all = [...new Set([...ids, ...Object.values(best)])];
    if (all.includes(me.id)) return [400, 'You can’t vote for yourself.'];
    if (!ids.length && all.length) return [400, 'Pick at least one player for the top 10 too.'];
    if (!ids.length) return [['DELETE FROM ballots WHERE year = ? AND user_id = ?', b.year, me.id]];
    if (!(await query([mine(b.year, me.id)]))[0].length && await barred(me)) return [403, `From outside the Nordic countries, only the top ${voteRank.toLocaleString('en').replace(',', '\u2009')} of osu!catch can vote.`];
    const gone = all.find(id => remembered[id]?.last < b.year);
    if (gone) return [400, remembered[gone].text];
    const still = await idle(b.year, req);
    if (all.some(id => still.includes(id))) return [400, `Someone on your list hasn’t played osu!catch in ${b.year}, so they can’t be picked.`];
    // osu! says who they are, so nobody can slip in a made-up name or a player from elsewhere. And what rank the voter has, to keep with the vote
    const found = new Map((await askOsu(`users?${[...all, me.id].map(id => `ids[]=${id}`).join('&')}`))?.users.map(u => [u.id, u]));
    if (all.some(id => found.has(id) ? !NORDIC.includes(found.get(id).country_code) : !known.has(id))) return [400, 'You can only vote for Nordic players.'];
    const named = id => [id, found.get(id)?.username ?? known.get(id)];
    return [['INSERT INTO ballots (year, user_id, picks, best, voted_at, rank) VALUES (?, ?, ?, ?, ?, nullif(?, 0)) ON CONFLICT (year, user_id) DO UPDATE SET picks = excluded.picks, best = excluded.best, voted_at = excluded.voted_at, rank = coalesce(rank, excluded.rank)', b.year, me.id, JSON.stringify(ids.map(named)), JSON.stringify(Object.fromEntries(Object.entries(best).map(([k, id]) => [k, named(id)]))), now, found.get(me.id)?.statistics_rulesets?.fruits?.global_rank ?? 0]];
  }
  if (!['open', 'close', 'show'].includes(b.do)) return [400, 'Unknown action'];
  if (!manages(me.role)) return [403, 'Only admins can open and close the vote.'];
  if (b.do === 'show') return at.done.some(v => v.year === b.year && !v.shown) ? [save(`topshown:${b.year}`, '1', me, now)] : [409, 'There are no hidden results for that year. Reload the page.'];
  if (b.do === 'close') return at.now && b.year === at.now.year ? [save(`topvote:${b.year}`, now, me, now)] : [409, 'That vote is closed already.'];
  if (!years(now).includes(b.year)) return [400, 'Pick this year or last year.'];
  if (at.now && at.now.year !== b.year) return [409, `Close the vote for ${at.now.year} first.`];
  if (typeof b.closes !== 'string' || !/^20\d\d-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(b.closes) || Number.isNaN(Date.parse(b.closes)) || new Date(b.closes).toISOString() !== b.closes) return [400, 'Pick when the vote closes.'];
  if (b.closes <= now) return [400, 'Pick a closing time that hasn’t passed.'];
  return [make, save(`topvote:${b.year}`, b.closes, me, now), save(`topshown:${b.year}`, '', me, now)]; // opened again: hidden again
}
async function voters(year) {
  const [rows] = await query([['SELECT user_id AS id, voted_at AS at, rank FROM ballots WHERE year = ? ORDER BY voted_at DESC, user_id', year]]);
  const groups = Array.from({ length: Math.ceil(rows.length / 50) }, (_, i) => rows.slice(i * 50, i * 50 + 50)); // osu! takes 50 at a time
  const users = new Map((await Promise.all(groups.map(g => askOsu(`users?${g.map(r => `ids[]=${r.id}`).join('&')}`)))).flatMap(r => r?.users ?? []).map(u => [u.id, u]));
  return rows.map(r => ({ ...r, name: users.get(r.id)?.username ?? null, country: users.get(r.id)?.country_code ?? null }));
}
const years = now => [+now.slice(0, 4), now.slice(0, 4) - 1];

export default async function handler(req, res) {
  if (!on()) return json(res, 200, { ready: false });
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Use GET or POST' });
  const me = open(cookie(req, 'session')), now = new Date().toISOString();
  try {
    let [at, role] = await Promise.all([query([kept]).then(([rows]) => read(rows, now)), me && roleOf(me.id)]);
    if (req.method === 'GET' && new URL(req.url, 'http://x').searchParams.has('voters')) {
      if (!me || !manages(role)) return json(res, 403, { error: 'Only admins can see who has voted.' });
      const year = (at.now ?? at.done[0])?.year;
      return json(res, 200, { year: year ?? null, open: !!at.now, voters: year ? await voters(year) : [] });
    }
    if (req.method === 'POST') {
      const b = await body(req, res);
      if (!b) return;
      if (!me) return json(res, 401, { error: 'Sign in with osu! first.' });
      me.role = role;
      const sql = await change(b, me, at, now, req);
      if (!Array.isArray(sql[0])) return json(res, sql[0], { error: sql[1] });
      at = read((await query([...sql, kept])).at(-1), now);
    }
    const asks = [...at.now ? [count(at.now.year), mine(at.now.year, me?.id ?? 0)] : [], ...at.done.flatMap(v => [count(v.year), points(v.year), firsts(v.year)])];
    const got = asks.length ? await query(asks) : [], own = at.now && got.splice(0, 2);
    const admin = !!me && manages(role);
    const no = at.now && me && !own[1][0] && await barred(me).catch(e => console.error(e)); // no answer from osu!: they see the form, and sending it asks again
    const done = at.done.map((v, i) => ({ year: v.year, votes: got[i * 3][0].n, top: ranked(got[i * 3 + 1]), best: winners(got[i * 3 + 2]), ...!v.shown && { hidden: true } })).filter(v => v.votes);
    json(res, 200, { ready: true, admin, ...admin && { years: years(now) },
      now: at.now ? { year: at.now.year, closes: at.now.closes, votes: own[0][0].n, mine: own[1][0] ? JSON.parse(own[1][0].picks) : [], best: own[1][0] ? JSON.parse(own[1][0].best) : {}, ...no && { barred: true } } : null,
      done: done.filter(v => admin || !v.hidden), waiting: done.filter(v => v.hidden).map(({ year, votes }) => ({ year, votes })) });
  } catch (e) {
    console.error(e);
    json(res, 502, { ready: true, error: 'That didn’t go through. Try again in a minute.' });
  }
}
