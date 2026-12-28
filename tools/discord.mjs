// Posts to Discord. In one channel the new weekly maps on Mondays, and a reminder before the yearly vote closes. In another the newly ranked maps.
// Never the results of the vote: those come out in a video first.
// Runs after every data refresh (.github/workflows/update.yml). The channels' webhooks are GitHub secrets: DISCORD_WEBHOOK
// for the weekly maps and the vote, DISCORD_WEBHOOK_RANKED for the ranked maps, https://discord.com/api/webhooks/... Whoever has one can post there.
// With only one of them, only that channel gets posts. With neither, this prints what it would post now. `node tools/discord.mjs`
// What went out is remembered in site/data/posted.json, so nothing is posted twice.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { byPp } from '../site/events.js';
import { isoWeek } from './update.mjs';

const DATA = new URL('../site/data/', import.meta.url), SITE = 'https://ctbnordic.com', DAY = 864e5;
const REMIND = 3 * DAY; // before the vote closes
const AWAKE = [5, 21]; // hours in UTC. A refresh often starts hours late, and nobody wants a message at 3 at night
const NAMES = 5; // of the players who passed a map last week
const LEVELS = { easy: ['Easy', 0x4f8a3c], medium: ['Medium', 0xe08a1e], hard: ['Hard', 0xc8323c] };

const plain = s => String(s).replace(/[\\*_~`|<>[\]#]/g, '\\$&'); // names and titles, so [ Mack ] or Himegoto*Crisisters stay as they are
const people = n => n === 1 ? '1 person has' : `${n} people have`;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// '2026-W53' -> 'Sunday 3 January', the last day of that week. 4 January is always in week 1
export const lastDay = key => {
  const d = new Date(Date.UTC(+key.slice(0, 4), 0, 4));
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() || 7) + 7 * +key.slice(6));
  const part = o => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  return `${part({ weekday: 'long' })} ${part({ day: 'numeric', month: 'long' })}`;
};
const message = m => ({ ...m, allowed_mentions: { parse: [] } }); // never pings anyone

// who: osu! id -> { name, country }. swaps: weekly maps an admin changed on the website
export function weeklyPost(weeks, key, swaps, who) {
  const mapsOf = k => weeks[k].picks.map(p => { const s = swaps[k]?.[p.level]; return { level: p.level, id: s?.map ?? p.map, ...s?.info ?? weeks[k].maps[p.map] }; });
  const before = Object.keys(weeks).filter(k => k < key).sort().pop();
  const last = before ? mapsOf(before).map(m => ({ title: plain(m.title), list: weeks[before].scores.filter(s => s[1] === m.id && who.has(s[0])).sort(byPp) })) : [];
  const passed = ({ title, list }) => {
    const more = list.length - NAMES;
    return `${title}: ${list.slice(0, NAMES).map(s => `**${plain(who.get(s[0]).name)}** (${Math.round(s[2])} pp)`).join(', ') || 'nobody!'}${more > 0 ? ` and ${more} more` : ''}`;
  };
  return message({
    content: `## Maps of week ${+key.slice(6)}\nPass them without NoFail by ${lastDay(key)} to get on [the list](<${SITE}/#/challenges>). Only passes set this week count, and most pp wins each map. Passes count for the top 25 in each country, and for Nordic players who have signed in on the site.`,
    embeds: [
      ...mapsOf(key).map(m => ({
        author: { name: LEVELS[m.level][0] }, color: LEVELS[m.level][1], title: plain(`${m.artist} - ${m.title} [${m.diff}]`).slice(0, 256), url: `https://osu.ppy.sh/b/${m.id}`,
        description: `${m.sr.toFixed(2)}★, ${clock(m.len)}, ${m.bpm} BPM, mapped by ${plain(m.mapper)}`, thumbnail: { url: `https://assets.ppy.sh/beatmaps/${m.set}/covers/list@2x.jpg` },
      })),
      ...last.some(m => m.list.length) ? [{ title: 'Who passed last week’s maps', description: last.map(passed).join('\n') }] : [],
    ],
  });
}

// Newly ranked mapsets, oldest first (ranked in nordic.json, from rankedSets in tools/update.mjs). Usually one message with all of them, but Discord
// takes 10 maps and 6000 characters at most -> [[the newest one's date, the message], …]
export function rankedPosts(sets) {
  const groups = [[]];
  let size = 0;
  for (const s of sets) {
    const embed = { color: 0x8fd6b4, title: plain(`${s.artist} - ${s.title}`).slice(0, 256), url: `https://osu.ppy.sh/beatmapsets/${s.set}#fruits`, thumbnail: { url: `https://assets.ppy.sh/beatmaps/${s.set}/covers/list@2x.jpg` },
      description: [`Mapped by ${plain(s.mapper)}`, '', ...s.maps.map(([id, name, sr, pp]) => `[${plain(name)}](https://osu.ppy.sh/b/${id}) ${sr.toFixed(2)}★${pp ? `, ${pp} pp` : ''}`)].join('\n').slice(0, 4096) };
    const length = embed.title.length + embed.description.length;
    if (groups.at(-1).length === 10 || size + length > 6000) { groups.push([]); size = 0; }
    groups.at(-1).push([s.date, embed]); size += length;
  }
  return groups.filter(g => g.length).map(g => [g.at(-1)[0], message({ content: `## ${g.length === 1 ? 'New ranked map' : `${g.length} new ranked maps`}\nThe pp is for an SS without mods.`, embeds: g.map(x => x[1]) })]);
}

const when = iso => `<t:${Date.parse(iso) / 1000}:F>`; // Discord shows it in everyone's own time zone
export const reminderPost = ({ year, closes, votes }) => message({
  content: `## The top 10 vote closes soon\nYou can vote for the top 10 Nordic catch players of ${year} until ${when(closes)}. ${votes ? `${people(votes)} voted so far. ` : ''}If you’ve voted already, you can still change your picks.\n\n**Vote here:** ${SITE}/#/events/votes`,
});

// What to post now: [[what to remember once it's out, the message, the webhook it goes to], …]. No message means there is only something to remember
// posted: { week: the newest week posted, reminded: the closing time we reminded of, ranked: when the newest ranked map we posted was ranked }
const MAIN = 'DISCORD_WEBHOOK', RANKED = 'DISCORD_WEBHOOK_RANKED';
export function due(posted, { weeks, swaps, who, ballot, ranked }, now = new Date()) {
  const list = [], key = isoWeek(now), hour = now.getUTCHours(), vote = ballot.now;
  if (hour < AWAKE[0] || hour >= AWAKE[1]) return list;
  // Tuesday too, in case Monday's refreshes failed. Not later, so switching this on in the middle of a week waits for the next one
  if ([1, 2].includes(now.getUTCDay()) && weeks[key] && posted.week !== key) list.push([{ week: key }, weeklyPost(weeks, key, swaps, who), MAIN]);
  if (vote && Date.parse(vote.closes) - now <= REMIND && posted.reminded !== vote.closes) list.push([{ reminded: vote.closes }, reminderPost(vote), MAIN]);
  // The first time it only remembers where to start, so the channel doesn't get a month of maps at once
  if (!posted.ranked && ranked.length) list.push([{ ranked: ranked[0].date }, null, RANKED]);
  else list.push(...rankedPosts(ranked.filter(s => s.date > posted.ranked).reverse()).map(([date, post]) => [{ ranked: date }, post, RANKED]));
  return list;
}

const HOOK = /^https:\/\/(?:\w+\.)?discord\.com\/api\/webhooks\/\d+\/[\w-]+$/;
export async function send(hook, post) {
  const r = await fetch(`${hook}?wait=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post), signal: AbortSignal.timeout(10e3) });
  if (!r.ok) throw new Error(`Discord said ${r.status}: ${(await r.text()).slice(0, 300)}`); // the next refresh tries again
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const load = async name => JSON.parse(await readFile(new URL(name, DATA)));
  const ask = async path => { const r = await fetch(SITE + path, { signal: AbortSignal.timeout(10e3) }); if (!r.ok) throw new Error(`${r.status} from ${path}`); return r.json(); };
  const hooks = Object.fromEntries([MAIN, RANKED].filter(k => process.env[k]).map(k => [k, process.env[k]])), on = Object.keys(hooks);
  for (const k of on) if (!HOOK.test(hooks[k])) throw new Error(`${k} is not a Discord webhook address`);
  const [{ weeks }, nordic, more, site, ballot, posted] = await Promise.all([load('weekly.json'), load('nordic.json'), load('players.json'), ask('/api/site'), ask('/api/ballot'), load('posted.json').catch(e => { if (e.code === 'ENOENT') return {}; throw e; })]);
  if (!ballot.ready) throw new Error('The vote didn’t answer');
  const who = new Map([...nordic.players.map(p => [p.id, p]), ...more.players.map(([id, name, country]) => [id, { name, country }])]);
  const list = due(posted, { weeks, swaps: site.weeks, who, ballot, ranked: nordic.ranked ?? [] }).filter(([, , to]) => !on.length || hooks[to]);
  for (const [change, post, to] of list) {
    if (!on.length) { console.log(to, JSON.stringify(post ?? change, null, 2)); continue; }
    if (post) await send(hooks[to], post);
    await writeFile(new URL('posted.json', DATA), JSON.stringify(Object.assign(posted, change)) + '\n');
  }
  const n = list.filter(([, post]) => post).length;
  console.log(on.length ? `Posted ${n}` : `No webhooks, so nothing was sent. ${n} to post now.`);
}
