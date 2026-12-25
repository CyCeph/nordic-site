// What admins changed for everyone: the notice on top, and swapped weekly maps. tools/update.mjs reads it too.
import { on, query, settings, site } from './_events.js';

export default async function handler(req, res) {
  const send = (status, data, cache) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': cache }); res.end(JSON.stringify(data)); };
  if (!on()) return send(200, { notice: null, weeks: {}, feedOff: [], signups: {} }, 'no-store');
  try {
    send(200, site((await query([settings]))[0]), 'public, max-age=15, s-maxage=15');
  } catch (e) {
    console.error(e);
    send(502, { error: 'The settings didn’t answer' }, 'no-store');
  }
}
