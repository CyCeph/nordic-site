// The mods that change osu!catch star rating, as one key: "HDNC" -> "DT", "DTHREZ" -> "EZHRDT", "HD" -> "".
// Used by the page and by tools/update.mjs, so ratings are stored and looked up under the same name.
const SAME = { NC: 'DT', DC: 'HT' };
export function starKey(mods) {
  const has = new Set((mods?.match(/../g) ?? []).map(m => SAME[m] ?? m));
  return ['EZ', 'HR', 'DT', 'HT'].filter(m => has.has(m)).join('');
}

// The mods in a bounty's goal after "with" or "without", one list for each choice: "First FC with DT or HDDT" -> [['DT'], ['HD', 'DT']]
export const split = mods => (mods.match(/[A-Z]{2}/g) ?? []).map(m => SAME[m] ?? m);
const written = (goal, word) => goal.match(new RegExp(`\\b${word} ((?:(?:[A-Z]{2})+\\b(?:, | or | and )?)+)`))?.[1].match(/[A-Z]+/g) ?? [];
export const named = (goal, word) => written(goal, word).map(split);
// What a goal asks for on top of an FC, in short for next to a map's title: 'First FC with DT or HDDT' -> '+DT/HDDT', 'First SS with NM' -> 'SS NM'
export const goalShort = goal => { const sets = written(goal, 'with'); return [/^(first )?SS\b/i.test(goal) && 'SS', sets.length && `${sets[0] === 'NM' ? '' : '+'}${sets.join('/')}`].filter(Boolean).join(' '); };
// The star rating a goal is played at, named like above. '' (no mods) when its choices have different ratings, like "with NM or HR"
export function goalKey(goal) {
  const keys = new Set(named(goal, 'with').map(set => starKey(set.join(''))));
  return keys.size === 1 ? [...keys][0] : '';
}

// Sudden Death and Perfect only end the run early, and Muted and Accuracy Challenge don't touch the map either.
// A play with nothing else is a play without mods.
const SAME_MAP = new Set(['SD', 'PF', 'MU', 'AC']);
export const plain = mods => (mods?.match(/../g) ?? []).every(m => SAME_MAP.has(m));
