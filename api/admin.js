// The Admin page: roles, tournaments coming up, the notice on top of the site, Discord invites and swapped weekly maps (tables in db/events.sql).
// GET tells anyone signed in their own role, and gives moderators and up the lists they can change.
// Moderators can't see or change roles, Discord invites and who is blocked from Feedback.
// POST: { do: 'role', who: 'osu! name or profile link', role }, { do: 'unrole', user }, { do: 'tournament', name, url, date, note }, { do: 'untournament', id }, { do: 'signup', slug, show: true or false } (a tournament from site/data/signups.json),
//   { do: 'feed', off: ['converts', …] }, { do: 'notice', text, url }, { do: 'server', place, url }, { do: 'block', who }, { do: 'unblock', user }, { do: 'map', week, level, map: 'link, or empty for the automatic pick' }
// what bounty managers do on /bounties (api/_bounties.js), and what admins do on /links (api/_links.js)
// Only the owner (site/events.js) can make, change or remove admins, and the owner's own role can't be changed here.
import { askOsu, cookie, json, open } from './_session.js';
import { changeBounty, isBounty } from './_bounties.js';
import { changeLink, isLink } from './_links.js';
import { FEED, PLACES, ROLES, body, invites, looksAfter, managers, manages, on, query, roleOf, runsBounties, settings, site, text, toVote, web } from './_events.js';
import { cupStatus, owners, weekLevels } from '../site/events.js';
import { make } from './members.js';

const lists = [
  [`SELECT * FROM (SELECT user_id AS id, username AS name, role FROM roles UNION ALL ${managers}) ORDER BY role, name COLLATE NOCASE`],
  ['SELECT id, name, url, date, note FROM tournaments ORDER BY date, id'],
  settings,
  ['SELECT country, COUNT(*) AS n FROM (SELECT country FROM members UNION ALL SELECT country FROM guests) GROUP BY country ORDER BY n DESC, country'], // everyone who ever signed in, also those who took their plays off
];

// osu! knows the name and id for sure, so a typo can't give a role to the wrong person unseen
async function player(who) {
  const key = who.match(/^(?:https?:\/\/)?osu\.ppy\.sh\/u(?:sers)?\/([^/?#]+)/)?.[1];
  let name = who;
  if (key) try { name = decodeURIComponent(key); } catch { return null; } // a broken link, like /users/%E0%A4%A
  const id = key && /^\d+$/.test(key) ? key : `@${name}`; // a name can be all digits too
  const u = await askOsu(`users/${encodeURIComponent(id)}/fruits`);
  return u && { id: u.id, name: u.username };
}

// The statement that keeps one setting
const save = (me, key, value) => ['INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at', key, value, me.id, new Date().toISOString()];
// The statement for one change, or the reason it can't be done: [status, text]
async function change(b, me, role) {
  const now = new Date().toISOString(), owner = role === 'owner' ? 1 : 0;
  const set = (key, value, did) => ({ sql: save(me, key, value), did });
  const locked = async id => !owner && await roleOf(id) === 'admin';
  if (b.do === 'role') {
    const who = text(b.who);
    if (!ROLES.includes(b.role)) return [400, 'Pick a role.'];
    if (!who || who.length > 100) return [400, 'Write an osu! name or paste a profile link.'];
    if (b.role === 'admin' && !owner) return [403, 'Only the owner can make someone an admin.'];
    const p = await player(who);
    if (!p) return [404, `osu! has no player called “${who}”. Check the spelling.`];
    if (owners.includes(p.id)) return [409, `${p.name} is the owner already.`];
    if (await locked(p.id)) return [403, 'Only the owner can change an admin.'];
    const did = `${p.name} is now ${/^[ao]/.test(b.role) ? 'an' : 'a'} ${b.role}.`, key = `manager:${p.id}`;
    if (b.role === 'bounty manager') return { all: [save(me, key, p.name), ['DELETE FROM roles WHERE user_id = ?', p.id]], did };
    return { all: [['INSERT INTO roles (user_id, username, role, added_by, added_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET username = excluded.username, role = excluded.role, added_by = excluded.added_by, added_at = excluded.added_at', p.id, p.name, b.role, me.id, now], ['DELETE FROM settings WHERE key = ?', key]], did };
  }
  if (b.do === 'unrole') {
    const user = Number.isSafeInteger(b.user) ? b.user : 0;
    if (await locked(user)) return [403, 'Only the owner can remove an admin.'];
    return { all: [['DELETE FROM roles WHERE user_id = ?', user], ['DELETE FROM settings WHERE key = ?', `manager:${user}`]], did: 'Role removed.' };
  }
  if (b.do === 'tournament') {
    const name = text(b.name), note = text(b.note), url = text(b.url), date = text(b.date);
    if (!name || name.length > 100) return [400, 'Give the tournament a name, up to 100 characters.'];
    if (note.length > 200) return [400, 'Keep the note under 200 characters.'];
    if (!/^20\d\d-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return [400, 'Pick the day it starts.'];
    if (!cupStatus({ start: date })) return [400, 'That day is too long ago, so it wouldn’t show on the site.'];
    if (url && !web(url)) return [400, 'Use a link that starts with https://'];
    return { sql: ['INSERT INTO tournaments (name, url, date, note, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)', name, url, date, note, me.id, now], did: `${name} is on the list.` };
  }
  if (b.do === 'untournament') return { sql: ['DELETE FROM tournaments WHERE id = ?', Number.isSafeInteger(b.id) ? b.id : 0], did: 'Tournament removed.' };
  if (b.do === 'notice') {
    const say = text(b.text), url = text(b.url);
    if (say.length > 200) return [400, 'Keep the notice under 200 characters.'];
    if (url && !say) return [400, 'Write the notice too, not only the link.'];
    if (url && !web(url)) return [400, 'Use a link that starts with https://'];
    const voting = toVote(url) && (await query([["SELECT 1 AS yes FROM settings WHERE key LIKE 'topvote:%' AND value > ?", now]]))[0].length;
    return set('notice', say && JSON.stringify({ text: say, url }), say ? `The notice is on every page now.${voting ? ' It goes away when the vote closes.' : ''}` : 'The notice is gone.');
  }
  if (b.do === 'signup') {
    if (typeof b.slug !== 'string' || !/^[\w-]{1,100}$/.test(b.slug) || typeof b.show !== 'boolean') return [400, 'Something is missing. Reload the page and try again.'];
    return set(`signup:${b.slug}`, b.show ? 'show' : 'hide', b.show ? 'It’s on the Tournaments page now.' : 'It’s hidden.');
  }
  if (b.do === 'feed') {
    if (!Array.isArray(b.off) || b.off.some(x => !FEED.includes(x))) return [400, 'Something is missing. Reload the page and try again.'];
    return set('feed', JSON.stringify(FEED.filter(x => b.off.includes(x))), 'Saved. Everyone sees it within a minute.');
  }
  if (b.do === 'block') { // from sending feedback (api/feedback.js)
    const who = text(b.who);
    if (!who || who.length > 100) return [400, 'Write an osu! name or paste a profile link.'];
    const p = await player(who);
    if (!p) return [404, `osu! has no player called “${who}”. Check the spelling.`];
    if (owners.includes(p.id)) return [409, `${p.name} is the owner.`];
    return set(`block:${p.id}`, p.name, `${p.name} can’t send feedback any more.`);
  }
  if (b.do === 'unblock') return set(`block:${Number.isSafeInteger(b.user) ? b.user : 0}`, '', 'They can send feedback again.');
  if (b.do === 'server') {
    const url = text(b.url);
    if (!PLACES.includes(b.place)) return [400, 'Unknown server.'];
    if (url && !/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]{2,64}$/.test(url)) return [400, 'Use an invite like https://discord.gg/…'];
    return set(`server:${b.place}`, url, url ? 'Saved. Signed-in visitors see it now.' : 'The link is gone.');
  }
  if (b.do === 'map') {
    if (!/^20\d\d-W\d\d$/.test(b.week) || !Object.hasOwn(weekLevels(b.week), b.level)) return [400, 'Something is missing. Reload the page and try again.'];
    const link = text(b.map), key = `week:${b.week}:${b.level}`;
    if (!link) return set(key, '', 'Back to the automatic pick.');
    const id = link.match(/^https:\/\/osu\.ppy\.sh\/(?:beatmapsets\/\d+#\w+\/|beatmaps\/|b\/)(\d+)/)?.[1];
    if (!id) return [400, 'Paste the link to one difficulty, like https://osu.ppy.sh/beatmapsets/…#fruits/…'];
    const m = await askOsu(`beatmaps/${id}`), [lo, hi] = weekLevels(b.week)[b.level];
    if (!m) return [404, 'osu! doesn’t have that map.'];
    if (m.mode !== 'fruits' || ![1, 2].includes(m.ranked)) return [400, 'Pick a ranked osu!catch map, not a convert.'];
    const sr = Math.round(m.difficulty_rating * 100) / 100, s = m.beatmapset;
    if (sr < lo || sr >= hi) return [400, `That map is ${sr.toFixed(2)} stars, which doesn’t fit this level.`];
    return set(key, JSON.stringify({ map: m.id, info: { set: s.id, title: s.title, artist: s.artist, diff: m.version, mapper: s.creator, sr, len: m.total_length, bpm: Math.round(m.bpm), convert: false } }), `${s.title} is this week’s map now.`);
  }
  return [400, 'Unknown action'];
}

export default async function handler(req, res) {
  if (!on()) return json(res, 200, { ready: false });
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Use GET or POST' });
  const me = open(cookie(req, 'session'));
  if (!me) return req.method === 'GET' ? json(res, 200, { ready: true, role: null }) : json(res, 401, { error: 'Sign in with osu! first.' });
  try {
    const role = await roleOf(me.id);
    let sql = [], did;
    if (req.method === 'POST') {
      if (!looksAfter(role) && !runsBounties(role)) return json(res, 403, { error: 'Only admins and moderators can do that.' });
      const b = await body(req, res);
      if (!b) return;
      if (isBounty(b) ? !runsBounties(role) : !manages(role) && !(looksAfter(role) && ['notice', 'map', 'tournament', 'untournament', 'signup'].includes(b.do))) return json(res, 403, { error: 'Only admins can do that.' });
      const now = (isBounty(b) || isLink(b)) && site((await query([settings]))[0]);
      const c = isBounty(b) ? await changeBounty(b, me, now.bounties, player) : isLink(b) ? changeLink(b, now.links) : await change(b, me, role);
      if (Array.isArray(c)) return json(res, c[0], { error: c[1] });
      // Two people can add one at the same moment, so a number that was just taken is left alone and the next one is tried
      if (c.add) for (let { id } = c.add; !(await query([['INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO NOTHING RETURNING key', `bounty:${id}`, JSON.stringify({ ...c.add, id }), me.id, new Date().toISOString()]]))[0].length; id++);
      else sql = c.key ? [save(me, c.key, c.value)] : c.all ?? [c.sql];
      did = c.did;
      if (!looksAfter(role)) return json(res, 200, { ready: true, role, did, site: site((await query([...sql, settings])).at(-1)) }); // a bounty manager
    } else if (!looksAfter(role)) return json(res, 200, { ready: true, role });
    const [people, tournaments, saved, members] = (await query([...sql, make, ...lists])).slice(-lists.length);
    json(res, 200, { ready: true, role, did, tournaments, members, site: site(saved), ...manages(role) && { owners, people, servers: invites(saved), blocked: saved.filter(r => r.value && r.key.startsWith('block:')).map(r => ({ id: +r.key.slice(6), name: r.value })) } });
  } catch (e) {
    console.error(e);
    json(res, 502, { ready: true, error: 'That didn’t go through. Try again in a minute.' });
  }
}
