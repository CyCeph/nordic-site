import { cookie, json, open, ready } from './_session.js';
import { join, remember } from './members.js';
import { feedbackOn } from './feedback.js';

export default async function handler(req, res) {
  if (!ready()) return json(res, 200, { ready: false, user: null });
  const s = open(cookie(req, 'session'));
  if (s && s.listed === undefined) { // signed in before we kept a list
    const listed = await join(s);
    if (listed !== undefined) { s.listed = listed; remember(req, res, s, listed); }
  }
  json(res, 200, { ready: true, feedback: feedbackOn(), user: s && { id: s.id, name: s.name, country: s.country, listed: s.listed ?? null } });
}
