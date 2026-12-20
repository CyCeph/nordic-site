// The links live only in the INVITES setting on the host, never in the code or the public pages.
// INVITES={"NO":"https://discord.gg/...","SE":"https://discord.gg/..."}
import { cookie, json, open, ready } from './_session.js';

export default function handler(req, res) {
  if (!ready() || !open(cookie(req, 'session'))) return json(res, 401, { error: 'Sign in with osu! first' });
  json(res, 200, JSON.parse(process.env.INVITES || '{}'));
}
