// The links live in the INVITES setting on the host and in the settings table, never in the code or the public pages.
// INVITES={"NO":"https://discord.gg/...","SE":"https://discord.gg/..."}   What admins save on the Admin page wins.
import { cookie, json, open, ready } from './_session.js';
import { invites, on, query, settings } from './_events.js';

export default async function handler(req, res) {
  if (!ready() || !open(cookie(req, 'session'))) return json(res, 401, { error: 'Sign in with osu! first' });
  let saved = [];
  if (on()) try { [saved] = await query([settings]); } catch (e) { console.error(e); return json(res, 502, { error: 'The links didn’t answer' }); } // an old link may be one an admin took away
  json(res, 200, invites(saved));
}
