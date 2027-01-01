// Changing the Links page, for admins on /links. Served by api/admin.js: Vercel's free plan takes 12 functions, and that's how many there are.
// { do: 'link', id, name, url, about, group, more: 'Sheet https://…, one per line' } without an id adds one, { do: 'movelink', id, by: -1 or 1 } and { do: 'unlink', id }
// The whole list is one setting, 'links'. Until the first change it is the one in site/links.js.
import { text, web } from './_events.js';
import { linksNow } from '../site/links.js';

export const isLink = b => ['link', 'movelink', 'unlink'].includes(b.do);

// The new list, or the reason it can't be done: [status, text]
export function changeLink(b, saved) {
  const all = [...linksNow(saved)], at = all.findIndex(l => l.id === b.id), old = all[at];
  const save = did => ({ key: 'links', value: JSON.stringify(all), did });
  if ((b.id || b.do !== 'link') && !old) return [404, 'That link is gone. Reload the page.'];
  if (b.do === 'unlink') { all.splice(at, 1); return save(`${old.name} is removed.`); }
  if (b.do === 'movelink') {
    const to = at + (b.by === -1 ? -1 : 1);
    if (all[to]?.group !== old.group) return [400, 'It can’t go further.'];
    [all[at], all[to]] = [all[to], all[at]];
    return save(`${old.name} is moved.`);
  }
  const name = text(b.name), url = text(b.url), about = text(b.about), typed = text(b.group);
  const lines = (typeof b.more === 'string' ? b.more.split(/\r\n|\r|\n/) : []).map(text).filter(Boolean), more = lines.map(l => l.match(/^(.{1,30}?)\s+(https:\/\/\S+)$/)?.slice(1));
  if (!name || name.length > 60) return [400, 'Write a name, up to 60 characters.'];
  if (url && !web(url)) return [400, 'Use a link that starts with https://'];
  if (about.length > 120) return [400, 'Keep the description under 120 characters.'];
  if (!typed || typed.length > 40) return [400, 'Write a heading, up to 40 characters.'];
  if (more.length > 4 || more.some(l => !l || !web(l[1]))) return [400, 'Write up to 4 more links, one per line, like: Sheet https://…'];
  if (!url && !more.length) return [400, 'Paste the link.'];
  const group = all.find(l => l.group.toLowerCase() === typed.toLowerCase())?.group ?? typed, link = { id: old?.id ?? Date.now(), group, name, url, about, more };
  if (old?.group === group) all[at] = link;
  else { // last under its heading, and a new heading goes last
    if (old) all.splice(at, 1);
    const last = all.findLastIndex(l => l.group === group);
    all.splice(last < 0 ? all.length : last + 1, 0, link);
  }
  return save(old ? 'Saved.' : `${name} is on the list.`);
}
