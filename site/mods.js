// The mods that change osu!catch star rating, as one key: "HDNC" -> "DT", "DTHREZ" -> "EZHRDT", "HD" -> "".
// Used by the page and by tools/update.mjs, so ratings are stored and looked up under the same name.
const SAME = { NC: 'DT', DC: 'HT' };
export function starKey(mods) {
  const has = new Set((mods?.match(/../g) ?? []).map(m => SAME[m] ?? m));
  return ['EZ', 'HR', 'DT', 'HT'].filter(m => has.has(m)).join('');
}
