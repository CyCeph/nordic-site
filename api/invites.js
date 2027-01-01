// The links live in the INVITES setting on the host and in the settings table, never in the code or the public pages.
// INVITES={"NO":"https://discord.gg/...","SE":"https://discord.gg/..."}   What admins save on the Admin page wins.
import { cookie, json, open, ready } from './_session.js';
import { NORDIC, invites, on, query, settings } from './_events.js';

export default async function handler(req, res) {
  const me = ready() && open(cookie(req, 'session'));
  if (!me) return json(res, 401, { error: 'Sign in with osu! first' });
  if (!NORDIC.includes(me.country)) return json(res, 403, { error: 'Only for Nordic players' }); // so the Nordic servers aren't flooded: everyone else has Catch the Beat
  let saved = [];
  if (on()) try { [saved] = await query([settings]); } catch (e) { console.error(e); return json(res, 502, { error: 'The links didn’t answer' }); } // an old link may be one an admin took away
  json(res, 200, invites(saved));
}
