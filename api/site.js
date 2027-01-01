// What admins changed for everyone: the notice on top, swapped weekly maps, and which places have a Discord server. tools/update.mjs reads it too.
import { on, query, settings, site } from './_events.js';

export default async function handler(req, res) {
  const send = (status, data, cache) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': cache }); res.end(JSON.stringify(data)); };
  if (!on()) return send(200, site([]), 'no-store');
  try {
    // In a rush one visitor's question renews it for everyone, and the last answer stays for a day when the database is down
    send(200, site((await query([settings]))[0]), 'public, max-age=15, s-maxage=15, stale-while-revalidate=15, stale-if-error=86400');
  } catch (e) {
    console.error(e);
    send(502, { error: 'The settings didn’t answer' }, 'no-store');
  }
}
