// Opening it signs in with osu!, posting to it signs out
import { backTo, nonce, origin, osu, ready, redirect, setCookie } from './_session.js';

export default function handler(req, res) {
  if (req.method === 'POST') return redirect(res, '/', [setCookie(req, 'session', '', 0)]);
  if (!ready()) return redirect(res, '/#/discords?login=off');
  // Afterwards everyone goes back to the page they signed in from
  const to = backTo(new URL(req.url, 'http://x').searchParams.get('to'));
  const state = nonce() + (to ? `.${to}` : '');
  const url = new URL('/oauth/authorize', osu());
  url.search = new URLSearchParams({ client_id: process.env.OSU_CLIENT_ID, redirect_uri: `${origin(req)}/api/callback`, response_type: 'code', scope: 'identify', state });
  redirect(res, url.href, [setCookie(req, 'login_state', state, 600)]);
}
