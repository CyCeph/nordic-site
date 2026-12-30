import { join } from './members.js';
import { backTo, cookie, origin, osu, ready, redirect, seal, setCookie } from './_session.js';

const MONTH = 30 * 24 * 3600;

export default async function handler(req, res) {
  const clear = setCookie(req, 'login_state', '', 0);
  const state = cookie(req, 'login_state'), to = backTo(state?.split('.')[1]), back = `/${to === 'home' ? '' : to ?? 'discords'}`;
  // Only Events and Discords say why a sign-in failed
  const fail = why => redirect(res, `/${/^events\b/.test(to ?? '') ? to : 'discords'}?login=${why}`, [clear]);
  if (!ready()) return fail('off');
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('error')) return fail('cancelled');
  if (!q.get('code') || !state || q.get('state') !== state) return fail('expired');
  const signal = AbortSignal.timeout(8000); // for both questions together
  try {
    const t = await fetch(`${osu()}/oauth/token`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: process.env.OSU_CLIENT_ID, client_secret: process.env.OSU_CLIENT_SECRET, code: q.get('code'), grant_type: 'authorization_code', redirect_uri: `${origin(req)}/api/callback` }),
    });
    if (!t.ok) throw new Error(`token ${t.status}`);
    const { access_token } = await t.json();
    const u = await fetch(`${osu()}/api/v2/me`, { signal, headers: { Authorization: `Bearer ${access_token}`, Accept: 'application/json' } });
    if (!u.ok) throw new Error(`me ${u.status}`);
    const { id, username, country_code } = await u.json();
    const listed = await join({ id, name: username, country: country_code });
    redirect(res, back, [clear, setCookie(req, 'session', seal({ id, name: username, country: country_code, listed }, MONTH), MONTH)]);
  } catch (e) {
    console.error('osu! login failed:', e.message);
    fail('failed');
  }
}
