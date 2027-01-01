// GET /api/live?bounty=1: who has come closest to the FC that a bounty is for, by misses.
// osu! gives the map's 50 best scores, one per player. Served by api/live.js, like api/_passed.js.
import { askOsu, json } from './_session.js';
import { on, query, settings, site } from './_events.js';
import { allowed } from './_passed.js';
import { bountiesNow, bountyOver, firstFc } from '../site/events.js';
import { named, split } from '../site/mods.js';

// Which mods a goal takes: "First FC with HDHR" only those, or others on top, and "First FC, without HT or EZ" anything but those
export function fits(goal, mods) {
  const has = split(mods), needs = named(goal, 'with'), not = named(goal, 'without').flat();
  return !not.some(m => has.includes(m)) && (!needs.length || needs.some(set => set[0] === 'NM' ? !has.length : set.every(m => has.includes(m))));
}

const asking = {}; // bounty id -> the question osu! is answering now, so everyone opening a bounty at the same moment shares it
async function ask(b, req) { // null: too many questions
  if (!await allowed(req)) return null;
  return ((await askOsu(`beatmaps/${b.map}/scores?mode=fruits`))?.scores ?? []).filter(s => fits(b.goal, s.mods.join('')))
    .map(s => ({ id: s.user.id, name: s.user.username, mods: s.mods.join(''), acc: s.accuracy * 100, combo: s.max_combo, miss: s.statistics.count_miss ?? 0 }))
    .sort((x, y) => x.miss - y.miss || y.combo - x.combo).slice(0, 5);
}

export default async function handler(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('bounty');
  try {
    const b = bountiesNow(on() ? site((await query([settings]))[0]).bounties : {}).find(b => `${b.id}` === id);
    if (!b?.map || !firstFc(b) || bountyOver(b)) return json(res, 404, { error: 'No open bounty for an FC has that id' });
    const closest = await (asking[b.id] ??= ask(b, req).finally(() => { delete asking[b.id]; }));
    if (!closest) return json(res, 429, { error: 'That’s a lot of questions. Try again in a few minutes.' });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400' });
    res.end(JSON.stringify({ closest }));
  } catch (e) {
    console.error(e);
    json(res, 502, { error: 'osu! didn’t answer' });
  }
}
