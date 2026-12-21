// What a player's top plays say about them, shared by the profile page and tools/update.mjs (which works out the Nordic average).
import { plain } from './mods.js';

export const ENOUGH = 20; // too few plays say nothing
const lengthOf = (mods, len) => len * (/DT|NC/.test(mods) ? 2 / 3 : /HT|DC/.test(mods) ? 4 / 3 : 1);
const mean = (list, f) => list.reduce((sum, x) => sum + f(x), 0) / list.length;

// plays: [{ mods, miss, len, sr }], sr with the play's mods -> [stars, seconds, % without mods, % without misses]
export const traitsOf = plays => [mean(plays, p => p.sr), mean(plays, p => lengthOf(p.mods, p.len)), mean(plays, p => plain(p.mods) ? 100 : 0), mean(plays, p => p.miss ? 0 : 100)];

// Per trait: the Nordic average, and the lowest and highest player as the ends of the bar
export function traitScales(players) {
  const each = players.filter(l => l.length >= ENOUGH).map(traitsOf), round = x => Math.round(x * 100) / 100;
  if (!each.length) return null;
  return each[0].map((_, i) => { const xs = each.map(t => t[i]); return { avg: round(mean(xs, x => x)), min: round(Math.min(...xs)), max: round(Math.max(...xs)) }; });
}
