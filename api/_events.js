// The nordic-events database (db/events.sql) and who may do what.
// EVENTS_URL=libsql://nordic-events-....turso.io   EVENTS_TOKEN=... (may write, only to that database)
import { json, ready } from './_session.js';
import { countries, owners } from '../site/events.js';

export const on = () => !!(ready() && process.env.EVENTS_URL && process.env.EVENTS_TOKEN);

export async function query(statements) {
  const r = await fetch(`${process.env.EVENTS_URL.replace(/^libsql:/, 'https:').replace(/\/$/, '')}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.EVENTS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [...statements.map(([sql, ...args]) => ({ type: 'execute', stmt: { sql, args: args.map(a => typeof a === 'number' ? { type: 'integer', value: String(a) } : { type: 'text', value: a }) } })), { type: 'close' }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Turso ${r.status}`);
  return (await r.json()).results.slice(0, statements.length).map(x => {
    if (x.type !== 'ok') throw new Error(x.error?.message ?? 'Turso error');
    const { cols, rows } = x.response.result;
    return rows.map(row => Object.fromEntries(row.map((v, i) => [cols[i].name, v.type === 'integer' ? Number(v.value) : v.value])));
  });
}

// Read from the database on every request, so taking a role away works at once.
export const ROLES = ['admin', 'organizer', 'moderator', 'bounty manager'];
// A bounty manager is in settings as 'manager:123', because the roles table in the database only takes the other three
export const managers = "SELECT CAST(substr(key, 9) AS INTEGER) AS id, value AS name, 'bounty manager' AS role FROM settings WHERE key LIKE 'manager:%'";
export async function roleOf(id) {
  if (owners.includes(id)) return 'owner';
  return (await query([[`SELECT role FROM roles WHERE user_id = ? UNION ALL SELECT role FROM (${managers}) WHERE id = ?`, id, id]]))[0][0]?.role ?? null;
}
export const manages = role => role === 'owner' || role === 'admin';
export const runsBounties = role => manages(role) || role === 'bounty manager';
export const looksAfter = role => manages(role) || role === 'moderator'; // the notice, weekly maps and tournaments

export const text = v => typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim() : '';

export const web = url => url.length <= 300 && URL.canParse(url) && new URL(url).protocol === 'https:';

// The JSON body, or null after answering. Asking for JSON also means another site's form can't act for you.
export async function body(req, res) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return json(res, 415, { error: 'Send JSON' }), null;
  let raw = '';
  if (req.body !== undefined) raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body); // Vercel has read it already
  else for await (const c of req) { raw += c; if (raw.length > 4000) break; }
  try { const b = JSON.parse(raw.length > 4000 ? '' : raw); if (b && typeof b === 'object') return b; } catch { /* answered below */ }
  return json(res, 400, { error: 'Send JSON' }), null;
}

export const FEED = ['global', 'converts', 'nordic', 'milestones', 'ranked']; // the parts of the Feed admins can turn off
// What admins set for the whole site: key 'notice', 'feed', 'server:NO', 'block:123', 'week:2026-W52:easy', 'bounty:' and its id (api/_bounties.js), 'links' (api/_links.js), 'manager:123' or 'signup:' and a tournament's name on wyBin ('show' or 'hide'). An empty value takes it away.
// api/event.js keeps 'round:5' and 'finished:5' in the same table, and api/ballot.js 'topvote:2026' and 'topshown:2026'.
export const settings = ['SELECT key, value, updated_at FROM settings'];
export const NORDIC = Object.keys(countries);
export const PLACES = ['NORDIC', ...NORDIC]; // the Discord servers
// The INVITES setting on the host, with what admins saved on top. Only ever sent to signed-in Nordic players.
export function invites(rows) {
  const links = JSON.parse(process.env.INVITES || '{}');
  for (const { key, value } of rows) if (key.startsWith('server:')) links[key.slice(7)] = value;
  return links;
}
// A notice that links to the yearly vote goes away when that vote closes. One saved after that, like the results, stays.
export const toVote = url => /\/events\/votes\b/.test(url);
const over = (rows, now) => {
  const said = rows.find(r => r.key === 'notice');
  return toVote(JSON.parse(said.value).url) && rows.some(r => r.key.startsWith('topvote:') && r.value > said.updated_at && r.value <= now);
};
// Which places have a server, without the links
function servers(rows) {
  try { const links = invites(rows); return PLACES.filter(p => /^https:\/\//.test(links[p] ?? '')); } catch (e) { console.error(e); return []; } // a typo in INVITES shouldn't take the notice down too
}
// The part everyone may see, so never the invites. Bounty managers are named on /bounties, for people to message; the other roles aren't shown to anyone
export function site(rows, now = new Date().toISOString()) {
  const at = Object.fromEntries(rows.filter(r => r.value).map(r => [r.key, r.value])), weeks = {};
  for (const key of Object.keys(at)) if (key.startsWith('week:')) { const [, week, level] = key.split(':'); (weeks[week] ??= {})[level] = JSON.parse(at[key]); }
  const signups = Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith('signup:')).map(([k, v]) => [k.slice(7), v]));
  const bounties = Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith('bounty:')).map(([k, v]) => [k.slice(7), JSON.parse(v)]));
  const bountyManagers = Object.entries(at).filter(([k]) => k.startsWith('manager:')).map(([k, name]) => [+k.slice(8), name]).sort((a, b) => a[1].localeCompare(b[1]));
  return { bounties, bountyManagers, links: at.links ? JSON.parse(at.links) : null, notice: at.notice && !over(rows, now) ? JSON.parse(at.notice) : null, weeks, feedOff: at.feed ? JSON.parse(at.feed) : [], signups, servers: servers(rows) };
}
