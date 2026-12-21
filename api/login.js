import { nonce, origin, osu, ready, redirect, setCookie } from './_session.js';

export default function handler(req, res) {
  if (!ready()) return redirect(res, '/#/discords?login=off');
  // Someone who came to vote goes back to Events afterwards, everyone else to the invites
  const state = nonce() + (new URL(req.url, 'http://x').searchParams.get('to') === 'events' ? '.events' : '');
  const url = new URL('/oauth/authorize', osu());
  url.search = new URLSearchParams({ client_id: process.env.OSU_CLIENT_ID, redirect_uri: `${origin(req)}/api/callback`, response_type: 'code', scope: 'identify', state });
  redirect(res, url.href, [setCookie(req, 'login_state', state, 600)]);
}
