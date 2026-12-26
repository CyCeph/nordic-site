// Nordic players who signed in get their top plays on the site, also below the top 100 of their country. Everyone else is only counted, per country.
// GET, signed with the osu! secret: the osu! ids, for tools/update.mjs. POST { on: true|false }: join or leave, for yourself.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookie, json, open, seal, setCookie } from './_session.js';
import { NORDIC, body, on, query } from './_events.js';

const SAVE = 'INSERT INTO members (user_id, country, listed, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO';

export const make = ['CREATE TABLE IF NOT EXISTS visitors (who TEXT PRIMARY KEY, country TEXT NOT NULL)']; // so there is nothing to set up by hand
// The same person always gives the same code, so they count once, but the code can't be turned back into an osu! id without SESSION_SECRET
const code = id => createHmac('sha256', process.env.SESSION_SECRET).update(`visitor ${id}`).digest('base64url');

// Adds someone the first time they sign in, and never changes what they chose later. True or false: are they in? null: not Nordic, only counted. undefined: no answer
export async function join({ id, country }) {
  if (!on() || !country) return;
  try {
    if (!NORDIC.includes(country)) { await query([make, ['INSERT INTO visitors (who, country) VALUES (?, ?) ON CONFLICT (who) DO NOTHING', code(id), country]]); return null; }
    const [, rows] = await query([[`${SAVE} NOTHING`, id, country, 1, new Date().toISOString()], ['SELECT listed FROM members WHERE user_id = ?', id]]);
    return !!rows[0].listed;
  } catch (e) { console.error('Could not save the sign-in:', e.message); }
}

const signed = req => {
  const a = Buffer.from(req.headers.authorization ?? ''), b = Buffer.from(`Bearer ${createHmac('sha256', process.env.OSU_CLIENT_SECRET).update('nordic members').digest('base64url')}`);
  return a.length === b.length && timingSafeEqual(a, b);
};

export default async function handler(req, res) {
  if (!on()) return json(res, 503, { error: 'Not set up yet' });
  try {
    if (req.method === 'GET') {
      if (!signed(req)) return json(res, 403, { error: 'Not for visitors' });
      return json(res, 200, { members: (await query([['SELECT user_id FROM members WHERE listed = 1 ORDER BY user_id']]))[0].map(r => r.user_id) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Use GET or POST' });
    const me = open(cookie(req, 'session'));
    if (!me) return json(res, 401, { error: 'Sign in with osu! first' });
    const b = await body(req, res);
    if (!b) return;
    if (typeof b.on !== 'boolean') return json(res, 400, { error: 'Send on: true or false' });
    if (!NORDIC.includes(me.country)) return json(res, 403, { error: 'Only for Nordic players' });
    await query([[`${SAVE} UPDATE SET listed = excluded.listed, updated_at = excluded.updated_at`, me.id, me.country, +b.on, new Date().toISOString()]]);
    remember(req, res, me, b.on);
    json(res, 200, { on: b.on });
  } catch (e) {
    console.error(e);
    json(res, 502, { error: 'That didn’t save. Try again.' });
  }
}

// Keeps the answer in the cookie, so the database isn't asked on every visit
export function remember(req, res, { exp, ...me }, listed) {
  const left = Math.floor((exp - Date.now()) / 1000);
  res.setHeader('Set-Cookie', setCookie(req, 'session', seal({ ...me, listed }, left), left));
}
