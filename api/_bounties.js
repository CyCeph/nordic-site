// Adding and changing bounties on /bounties, for admins and bounty managers. Served by api/admin.js: Vercel's free plan takes 12 functions, and that's how many there are.
// { do: 'bounty', id, map: 'link', title, about, goal, prize, also, ends, more, by: 'osu! name, or several: A, B and C' } without an id adds one, { do: 'wonbounty', id, who: 'score link or osu! name' }, { do: 'openbounty', id } and { do: 'unbounty', id }
// Each is saved whole in the settings table under 'bounty:' and its id. null there means it was removed. A new one comes back as { add }, for api/admin.js to save under the first free number.
import { askOsu } from './_session.js';
import { text } from './_events.js';
import { bountiesNow, nextBounty, payers } from '../site/events.js';
import { goalKey } from '../site/mods.js';

export const isBounty = b => ['bounty', 'wonbounty', 'openbounty', 'unbounty'].includes(b.do);

// The stars in osu!catch with the mods the goal asks for
const starsFor = async (map, goal) => Math.round((await askOsu(`beatmaps/${map}/attributes`, { ruleset: 'fruits', mods: goalKey(goal).match(/../g) ?? [] })).attributes.star_rating * 100) / 100;

async function mapOf(link, goal) {
  const id = link.match(/^https:\/\/osu\.ppy\.sh\/(?:beatmapsets\/\d+#\w+\/|beatmaps\/|b\/)(\d+)/)?.[1];
  if (!id) return [400, 'Paste the link to one difficulty, like https://osu.ppy.sh/beatmapsets/…#fruits/…'];
  const m = await askOsu(`beatmaps/${id}`);
  if (!m) return [404, 'osu! doesn’t have that map.'];
  if (!['fruits', 'osu'].includes(m.mode)) return [400, 'That map can’t be played in osu!catch.'];
  const s = m.beatmapset, when = s.ranked_date?.slice(0, 10);
  return { map: m.id, set: s.id, artist: s.artist, title: s.title, diff: m.version, sr: await starsFor(id, goal), len: m.total_length, ...when && ([1, 2].includes(m.ranked) ? { ranked: when } : m.ranked === 4 ? { loved: when } : {}) };
}

// 'A, B and C' -> [[id, name], …], or the reason it can't be done. "and" can be part of a name too, so osu! is asked about the whole of it first
async function everyone(by, find) {
  const ask = async who => { const p = await find(who); return p ? [[p.id, p.name]] : null; };
  const names = by.split(/[,&]/).map(x => x.trim().replace(/^and\s+/i, '')).filter(Boolean);
  if (names.length > 5) return [400, 'Write up to 5 players.'];
  const found = (await Promise.all(names.map(async who => await ask(who) ?? (/\sand\s/i.test(who) ? (await Promise.all(who.split(/\s+and\s+/i).map(async x => await ask(x) ?? [x]))).flat() : [who])))).flat();
  const missing = found.find(x => typeof x === 'string');
  if (missing != null) return [404, `osu! has no player called “${missing}”. Check the spelling.`];
  const all = [...new Map(found.map(x => [x[0], x])).values()];
  return all.length > 5 ? [400, 'Write up to 5 players.'] : { all };
}

// player: finds someone by osu! name or profile link. Returns { key, value, did }, or the reason it can't be done: [status, text]
export async function changeBounty(b, me, saved, player) {
  const now = new Date(), old = b.id ? bountiesNow(saved).find(x => x.id === b.id) : null;
  if ((b.id || b.do !== 'bounty') && !old) return [404, 'That bounty is gone. Reload the page.'];
  const save = (x, did) => ({ key: `bounty:${x.id}`, value: JSON.stringify(x), did });
  const find = async who => who.length > 100 ? null : who.toLowerCase() === me.name.toLowerCase() ? { id: me.id, name: me.name } : player(who);
  if (b.do === 'unbounty') return { key: `bounty:${old.id}`, value: 'null', did: 'Bounty removed.' };
  if (b.do === 'openbounty') { const { won, ...open } = old; return save(open, 'The bounty is open again.'); }
  if (b.do === 'wonbounty') {
    const who = text(b.who), score = who.match(/^https:\/\/osu\.ppy\.sh\/scores\/(\d+)/)?.[1];
    if (!who) return [400, 'Paste the link to the score, or write who won.'];
    if (!score) {
      const p = await find(who);
      return p ? save({ ...old, won: [p.id, p.name, 0, now.toISOString()] }, `Won by ${p.name}.`) : [404, `osu! has no player called “${who}”. Check the spelling.`];
    }
    const s = await askOsu(`scores/${score}`);
    if (!s) return [404, 'osu! doesn’t have that score.'];
    if (s.mode !== 'fruits' || old.map && s.beatmap.id !== old.map) return [400, 'That score is on another map.'];
    if (new Date(s.created_at) < new Date(old.since)) return [400, 'That score is from before the bounty was put up.'];
    return save({ ...old, won: [s.user.id, s.user.username, +score, s.created_at] }, `Won by ${s.user.username}.`);
  }
  // '12 months supporter or $26': the months are the big part, and what follows is the small part after it
  const [, months, rest] = text(b.prize).match(/^(\d+ months?)\s+(.+)$/i) ?? [], prize = months ?? text(b.prize), also = [rest, text(b.also)].filter(Boolean).join(', ');
  const goal = text(b.goal), ends = text(b.ends), by = text(b.by), title = text(b.title), about = text(b.about);
  const more = typeof b.more === 'string' ? b.more.split(/\r\n|\r|\n/).map(text).join('\n').replace(/\n{3,}/g, '\n\n').trim() : ''; // the only one that keeps its line breaks
  const link = text(b.map), event = old ? !old.map : !link;
  if (event && (!title || title.length > 60 || !about || about.length > 80)) return [400, b.id || title || about ? 'Write a name, up to 60 characters, and which maps it’s for, up to 80.' : 'Paste the link to the map.'];
  if (!goal || goal.length > 80) return [400, 'Write what to do for it, up to 80 characters.'];
  if (!prize || prize.length > 24) return [400, prize ? 'Keep the reward under 25 characters, and write the rest under “More about the reward”.' : 'Write the reward.'];
  if (also.length > 40) return [400, 'Keep the rest of the reward under 40 characters.'];
  if (more.length > 1000) return [400, 'Keep the details under 1000 characters.'];
  const end = ends && new Date(ends);
  if (end && (Number.isNaN(+end) || end <= now && end.toISOString() !== old?.ends)) return [400, 'Pick a deadline that hasn’t passed.'];
  const what = event ? { title, about } : !old ? await mapOf(link, goal) : goalKey(goal) === goalKey(old.goal) ? {} : { sr: await starsFor(old.map, goal) };
  if (Array.isArray(what)) return what;
  const before = old ? payers(old) : [];
  const paying = await everyone(by || me.name, who => { const same = before.find(x => x[1].toLowerCase() === who.toLowerCase()); return same ? { id: same[0], name: same[1] } : find(who); });
  if (Array.isArray(paying)) return paying;
  const { ends: _, also: __, more: ___, ...kept } = old ?? { id: nextBounty(saved), since: now.toISOString() };
  const full = { ...kept, ...what, goal, prize, ...also && { also }, ...end && { ends: end.toISOString() }, ...more && { more }, by: paying.all.length > 1 ? paying.all : paying.all[0] };
  return old ? save(full, 'Saved.') : { add: full, did: 'The bounty is up.' };
}
