// A stand-in Turso with a real SQLite inside, for the tests and for trying the voting locally:
// node test/turso.mjs 4180   then start the site with EVENTS_URL=http://127.0.0.1:4180 EVENTS_TOKEN=x
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

export function turso(schema = 'events.sql') {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL(`../db/${schema}`, import.meta.url), 'utf8'));
  const cell = v => v === null ? { type: 'null' } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : typeof v === 'number' ? { type: 'float', value: v } : { type: 'text', value: v };
  return createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const results = JSON.parse(raw).requests.map(({ type, stmt }) => {
      if (type === 'close') return { type: 'ok', response: { type } };
      try {
        const rows = db.prepare(stmt.sql).all(...(stmt.args ?? []).map(a => a.type === 'null' ? null : a.type === 'integer' ? Number(a.value) : a.value));
        return { type: 'ok', response: { type, result: { cols: Object.keys(rows[0] ?? {}).map(name => ({ name })), rows: rows.map(r => Object.values(r).map(cell)) } } };
      } catch (e) { return { type: 'error', error: { message: e.message } }; }
    });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ results }));
  });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.argv[2]) turso().listen(+process.argv[2], '127.0.0.1');
