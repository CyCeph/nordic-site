import { json, redirect, setCookie } from './_session.js';

export default function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
  redirect(res, '/', [setCookie(req, 'session', '', 0)]);
}
