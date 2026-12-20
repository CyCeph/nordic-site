import { cookie, json, open, ready } from './_session.js';

export default function handler(req, res) {
  if (!ready()) return json(res, 200, { ready: false, user: null });
  const s = open(cookie(req, 'session'));
  json(res, 200, { ready: true, user: s && { id: s.id, name: s.name, country: s.country } });
}
