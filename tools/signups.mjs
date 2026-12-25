// Saves which osu!catch tournaments on wyBin are coming up and still take sign-ups, in site/data/signups.json.
// Runs on the 1st and 15th (.github/workflows/signups.yml), which Wesley, who runs wyBin, said yes to in December 2026. Please don't run it more often.
// One request for the list and one for each osu!catch tournament on it. `node tools/signups.mjs`
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { countries } from '../site/events.js';
import { ask } from './cups.mjs';

const FILE = new URL('../site/data/signups.json', import.meta.url), CATCH = 2;
const iso = t => t ? new Date(t).toISOString() : null;
const plain = html => (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// t: one tournament as wyBin sends it -> what the site needs, or null when Nordic players can't join or it's too late
// nordic: a Nordic country is on its list of countries, so it is shown at once. Without a list, wyBin doesn't know who it is for and an admin decides.
// signup: false when the host takes sign-ups somewhere else. Its dates mean nothing then, so it stays until the first day
export function signup(t, now = Date.now()) {
  const only = t.registrationCountryCodeRestriction ?? [], allowed = only.some(c => Object.hasOwn(countries, c));
  if (t.gamemode !== CATCH || only.length && !allowed) return null;
  const start = Math.min(...(t.stages ?? []).map(s => s.startDate).filter(Boolean)), on = !!t.registrationEnabled;
  const until = on ? t.registrationDateClose : start;
  if (!Number.isFinite(start) || !(until > now)) return null;
  return {
    slug: t.slug, name: t.name, start: iso(start).slice(0, 10), open: on ? iso(t.registrationDateOpen) : null, until: iso(until), signup: on, nordic: allowed && on,
    team: t.soloTournament ? null : [t.minimumTeamSize ?? null, t.maximumTeamSize ?? null], rank: [t.minimumRankToJoin ?? null, t.maximumRankToJoin ?? null],
    about: [t.tags, plain(t.cardDescription)].filter(Boolean).join('. ').slice(0, 200),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { upcomingTournaments } = await ask('tournament-front-page'), list = [];
  if (!Array.isArray(upcomingTournaments)) throw new Error('wyBin changed its front page list'); // keep the old file
  for (const { slug } of upcomingTournaments.filter(t => t.gamemode === CATCH)) {
    const s = signup(await ask(`tournament/${encodeURIComponent(slug)}`));
    if (s) list.push(s);
  }
  list.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0);
  await writeFile(FILE, JSON.stringify({ checked: new Date().toISOString(), list }) + '\n');
  console.log(list.map(s => `${s.name}: ${s.nordic ? 'shown' : 'an admin decides'}`).join('\n') || 'Nothing to join right now');
}
