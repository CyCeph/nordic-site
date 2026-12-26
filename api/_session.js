// Signed cookies. The only things kept on the server about a sign-in are the osu! id of Nordic players, and for others their country with a scrambled code (api/members.js).
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

const key = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters');
  return s;
};
const mac = text => createHmac('sha256', key()).update(text).digest('base64url');

export const seal = (data, seconds) => {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString('base64url');
  return `${body}.${mac(body)}`;
};

export const open = token => {
  const [body, sig] = (token ?? '').split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url'));
  return data.exp > Date.now() ? data : null;
};

export const cookie = (req, name) => (req.headers.cookie ?? '').split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1);

const local = req => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host);
export const origin = req => process.env.SITE_URL?.replace(/\/$/, '') ?? `${local(req) ? 'http' : 'https'}://${req.headers.host}`;
export const setCookie = (req, name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${local(req) ? '' : '; Secure'}`;
export const redirect = (res, to, cookies = []) => { res.writeHead(302, { Location: to, 'Set-Cookie': cookies, 'Cache-Control': 'no-store' }); res.end(); };
export const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
export const nonce = () => randomBytes(24).toString('base64url');
export const ready = () => !!(process.env.OSU_CLIENT_ID && process.env.OSU_CLIENT_SECRET && process.env.SESSION_SECRET?.length >= 32);
export const osu = () => process.env.OSU_URL ?? 'https://osu.ppy.sh'; // OSU_URL is only for the tests
// null when osu! doesn't have it
export async function askOsu(path) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }, signal = AbortSignal.timeout(8000);
  const t = await fetch(`${osu()}/oauth/token`, { method: 'POST', headers, signal, body: JSON.stringify({ client_id: process.env.OSU_CLIENT_ID, client_secret: process.env.OSU_CLIENT_SECRET, grant_type: 'client_credentials', scope: 'public' }) });
  if (!t.ok) throw new Error(`osu! token ${t.status}`);
  const u = await fetch(`${osu()}/api/v2/${path}`, { headers: { ...headers, Authorization: `Bearer ${(await t.json()).access_token}` }, signal });
  if (u.status === 404) return null;
  if (!u.ok) throw new Error(`osu! ${path} ${u.status}`);
  return u.json();
}

// A page of the site to return to after signing in, like events or player/123; anything else is dropped
export const backTo = to => /^[a-z]+(\/[\w-]{1,20}){0,2}$/.test(to ?? '') && to.length <= 60 ? to : null;
