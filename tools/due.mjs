// Starts the data refresh (.github/workflows/update.yml) at set times. GitHub starts scheduled jobs hours late and skips most, so
// .github/workflows/timer.yml keeps itself going: each check starts the next one, which waits half an hour first. A refresh only starts when one is due.
// This never contacts osu! or Turso. GITHUB_TOKEN is the one GitHub makes for each job, gone when the job ends.
// `node tools/due.mjs --dry` only says what it would do.
import { pathToFileURL } from 'node:url';

export const TIMES = ['02:30', '12:30', '22:00']; // Nordic time (CET/CEST). A refresh takes about half an hour. The first is after midnight UTC all year, when the new weekly maps start
const MINUTE = 6e4, TRIES = 2; // per set time, so a refresh that keeps failing doesn't bother osu! at every check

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

// Whether to start the next check. checks: the newest runs of timer.yml, this one included. Two at once become one again: the newest goes on
export function next(checks, me, waited, now) {
  const self = checks.find(r => r.id === me), others = checks.filter(r => r.id !== me && r.display_title === 'Next check' && r.status !== 'completed' && (!waited || r.id > me));
  if (others.length) return false;
  // Without its wait timer every check would start the next one right away, without end
  if (waited && !(now - Date.parse(self?.created_at) >= MINUTE)) throw new Error('This check didn’t wait. Is the wait timer still on, under Settings > Environments > timer on GitHub?');
  return true;
}

export async function main({ dry = false, now = Date.now(), pause = 3000, env = process.env } = {}) {
  const ask = async (path, body) => {
    const r = await fetch(`${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}/actions/workflows/${path}`, {
      headers: { Accept: 'application/vnd.github+json', ...env.GITHUB_TOKEN && { Authorization: `Bearer ${env.GITHUB_TOKEN}` } },
      ...body && { method: 'POST', body: JSON.stringify(body) }, signal: AbortSignal.timeout(15e3),
    });
    if (!r.ok) throw Object.assign(new Error(`GitHub said ${r.status}`), { status: r.status });
    return r;
  };
  const wait = (times = 1) => new Promise(r => setTimeout(r, times * pause)), branch = env.GITHUB_REF_NAME || 'main';
  const list = async (file, more = '') => (await (await ask(`${file}/runs?per_page=20${more}`)).json()).workflow_runs;
  // Tries five times, over two minutes, when GitHub isn't answering. Wrong set-up is an error at once: the job fails, and GitHub sends an email
  const patient = async job => {
    for (let i = 1; ; i++) try { return await job(); } catch (e) { if (i === 5 || !(e.status >= 500 || ['TypeError', 'TimeoutError'].includes(e.name))) throw e; console.warn('GitHub isn’t answering, trying again:', e.message); await wait(4 * i); }
  };
  const keepGoing = async () => {
    if (!next(await list('timer.yml', `&branch=${encodeURIComponent(branch)}`), +env.GITHUB_RUN_ID, env.WAITED === 'true', now)) return console.log('The next check is already waiting');
    if (!dry) await ask('timer.yml/dispatches', { ref: branch, inputs: { wait: 'true' } });
    console.log('Started the next check');
  };
  const refresh = async () => {
    const runs = await list('update.yml'), [go, why] = due(runs, now);
    console.log(why);
    if (!go || dry) return go;
    await ask('update.yml/dispatches', { ref: 'main' });
    // Stays until the new refresh is on the list, so another check right behind this one sees it
    for (let i = 0; i < 10; i++) { await wait(); if ((await list('update.yml')).some(r => !runs.some(x => x.id === r.id))) break; }
    return true;
  };
  // The next check comes first, and trouble with one of the two doesn't stop the other
  const [going, started] = [await patient(keepGoing).catch(e => e), await patient(refresh).catch(e => e)];
  for (const e of [going, started]) if (e instanceof Error) throw e;
  return started;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main({ dry: process.argv.includes('--dry') });
