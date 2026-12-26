// GET /api/live?user=123&sets=1,2,3: which osu!catch maps in those mapsets a player has passed, so Maps to try can leave them out.
// The site itself only has everyone's top 100. osu! takes 50 mapsets at a time.
// Served by api/live.js: Vercel's free plan takes 12 functions, and this leaves room for one more.
import { askOsu, json } from './_session.js';

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, user = q.get('user') ?? '', sets = (q.get('sets') ?? '').split(',');
  if (![user, ...sets].every(x => /^[1-9]\d{0,9}$/.test(x)) || sets.length > 50) return json(res, 400, { error: 'Ask about one player and 1 to 50 mapsets' });
  try {
    const found = await askOsu(`users/${user}/beatmaps-passed?ruleset_id=2&no_diff_reduction=0&${sets.map(s => `beatmapset_ids[]=${s}`).join('&')}`); // EZ, HT and NF passes count too
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=3600' });
    res.end(JSON.stringify({ passed: (found?.beatmaps_passed ?? []).map(b => b.id) }));
  } catch (e) {
    console.error(e);
    json(res, 502, { error: 'osu! didn’t answer' });
  }
}
