// The Feedback page: sends what someone wrote to the owner as a Discord DM, through a small bot of its own.
// DISCORD_BOT_TOKEN=... (that bot's)   FEEDBACK_TO=... (the Discord user id that gets the DMs). The two must share a server.
// POST { kind: 'bug' | 'idea' | 'help', text, page }. The message itself is never saved, only who sent one and when, for the limit.
// Admins can block people on the Admin page: key 'block:<osu! id>' in the settings table.
import { backTo, cookie, json, open, origin } from './_session.js';
import { body, on, query } from './_events.js';

export const LIMIT = 3, LIMIT_ALL = 10; // messages in 24 hours: per person, and from everyone together, so many accounts don't help
const MAX = 1000; // characters
const KINDS = { bug: ['Bug', 0xd9434f], idea: ['Idea', 0x2f7a4f], help: ['Help', 0x3f63c9] };

export const feedbackOn = () => on() && !!process.env.DISCORD_BOT_TOKEN && /^\d{17,20}$/.test(process.env.FEEDBACK_TO ?? '');

// Like text() in _events.js, but keeps the line breaks
const clean = v => typeof v === 'string' ? v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').replace(/\n{3,}/g, '\n\n').trim() : '';

async function discord(path, data) {
  const r = await fetch(`${process.env.DISCORD_URL ?? 'https://discord.com'}/api/v10${path}`, { // DISCORD_URL is only for the tests
    method: 'POST',
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Discord ${r.status}, code ${d.code ?? 'none'}`); // 50007: the owner doesn't take DMs from this bot
  return d;
}

export default async function handler(req, res) {
  if (!feedbackOn()) return json(res, 503, { error: 'Feedback isn’t switched on yet.' });
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
  const me = open(cookie(req, 'session'));
  if (!me) return json(res, 401, { error: 'Sign in with osu! first.' });
  const b = await body(req, res);
  if (!b) return;
  const message = clean(b.text), kind = Object.hasOwn(KINDS, b.kind) && KINDS[b.kind], page = backTo(b.page);
  if (!kind) return json(res, 400, { error: 'Pick what it’s about.' });
  if (!message) return json(res, 400, { error: 'Write a message first.' });
  if (message.length > MAX) return json(res, 400, { error: `Keep it under ${MAX} characters.` });
  let row;
  try {
    const now = Date.now(), day = new Date(now - 864e5).toISOString();
    let blocked;
    [, , [blocked], [row]] = await query([
      ['CREATE TABLE IF NOT EXISTS feedback (user_id INTEGER NOT NULL, sent_at TEXT NOT NULL)'], // so there is nothing to set up by hand
      // what blocked people sent doesn't use up everyone else's messages
      ["DELETE FROM feedback WHERE sent_at < ? OR EXISTS (SELECT 1 FROM settings WHERE key = 'block:' || user_id AND value != '')", day],
      ["SELECT 1 AS yes FROM settings WHERE key = ? AND value != ''", `block:${me.id}`],
      ["INSERT INTO feedback (user_id, sent_at) SELECT ?, ? WHERE (SELECT count(*) FROM feedback WHERE user_id = ?) < ? AND (SELECT count(*) FROM feedback) < ? AND NOT EXISTS (SELECT 1 FROM settings WHERE key = ? AND value != '') RETURNING rowid AS id", me.id, new Date(now).toISOString(), me.id, LIMIT, LIMIT_ALL, `block:${me.id}`],
    ]);
    if (blocked) return json(res, 403, { error: 'You can’t send messages here any more.' });
    if (!row) return json(res, 429, { error: 'That’s all the messages we take for one day. Try again tomorrow.' });
    const { id } = await discord('/users/@me/channels', { recipient_id: process.env.FEEDBACK_TO });
    await discord(`/channels/${id}/messages`, {
      allowed_mentions: { parse: [] },
      embeds: [{
        title: kind[0], color: kind[1],
        description: message.replace(/[\\[]/g, '\\$&'), // no links that say one thing and open another
        author: { name: me.name, url: `https://osu.ppy.sh/users/${me.id}`, icon_url: `https://a.ppy.sh/${me.id}` },
        ...page && { fields: [{ name: 'Page they had open before writing', value: `${origin(req)}/#/${page === 'home' ? '' : page}` }] },
      }],
    });
    json(res, 200, { sent: true });
  } catch (e) {
    console.error('Feedback was not sent:', e.message);
    if (row) await query([['DELETE FROM feedback WHERE rowid = ?', row.id]]).catch(() => {}); // it didn't arrive, so it doesn't count
    json(res, 502, { error: 'That didn’t go through. Try again in a minute.' });
  }
}
