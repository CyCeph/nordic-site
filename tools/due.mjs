// Starts the data refresh (.github/workflows/update.yml) at set times. GitHub starts scheduled jobs late and skips some, so
// .github/workflows/timer.yml runs this every 15 minutes, and it only starts a refresh when one is due.
// It never contacts osu! or Turso. GITHUB_TOKEN is the one GitHub makes for each job, gone when the job ends.
// `node tools/due.mjs --dry` only says what it would do.
import { pathToFileURL } from 'node:url';

export const TIMES = ['02:30', '12:30', '22:00']; // Nordic time (CET/CEST). A refresh takes about half an hour. The first is after midnight UTC all year, when the new weekly maps start
const TRIES = 2; // per set time, so a refresh that keeps failing doesn't bother osu! every 15 minutes

const nordic = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'short' });
const local = at => nordic.format(new Date(at)); // 2026-12-30 12:34
// The newest set time that has passed, written the same way
export function lastTime(now) {
  const [day, time] = local(now).split(' '), today = TIMES.filter(t => t <= time).pop();
  return today ? `${day} ${today}` : `${new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10)} ${TIMES.at(-1)}`;
}
// runs: the newest refreshes, as GitHub lists them. Those started by hand count too
export function due(runs, now) {
  if (runs.some(r => r.status !== 'completed')) return [false, 'A refresh is already running'];
  const time = lastTime(now), since = runs.filter(r => local(r.created_at) >= time);
  if (since.some(r => r.conclusion === 'success')) return [false, `The refresh of ${time} is done`];
  if (since.length >= TRIES) return [false, `The refresh of ${time} failed ${since.length} times, waiting for the next set time`];
  return [true, since.length ? `The refresh of ${time} failed, one more try` : `The refresh of ${time} is due`];
}

export async function main({ dry = false, now = Date.now(), pause = 3000, env = process.env } = {}) {
  const base = `${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}/actions/workflows/update.yml`;
  const ask = async (path, body) => {
    const r = await fetch(base + path, {
      headers: { Accept: 'application/vnd.github+json', ...env.GITHUB_TOKEN && { Authorization: `Bearer ${env.GITHUB_TOKEN}` } },
      ...body && { method: 'POST', body: JSON.stringify(body) }, signal: AbortSignal.timeout(15e3),
    });
    if (!r.ok) throw Object.assign(new Error(`GitHub said ${r.status}`), { status: r.status });
    return r;
  };
  const list = async () => (await (await ask('/runs?per_page=20')).json()).workflow_runs;
  try {
    const runs = await list(), [go, why] = due(runs, now);
    console.log(why);
    if (!go || dry) return go;
    await ask('/dispatches', { ref: 'main' });
    // Stays until the new refresh is on the list, so a late check right behind this one sees it
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, pause));
      if ((await list()).some(r => !runs.some(x => x.id === r.id))) break;
    }
    return true;
  } catch (e) {
    if (e.status < 500) throw e; // wrong set-up: the job fails, and GitHub sends an email
    console.warn('GitHub isn’t answering, the next check tries again:', e.message);
    return false;
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main({ dry: process.argv.includes('--dry') });
