// Saves the mappools and results of our tournaments on wyBin in site/data/cups.json, for the cup pages.
// wyBin's API is not documented, and Wesley, who runs it, said we can use it as long as we fetch each tournament once and keep the data here.
// So this is not part of the data refresh. Run it by hand after adding a finished wyBin tournament to tournamentsPast in site/events.js:
//   node tools/cups.mjs            fetches the ones that are not saved yet
//   node tools/cups.mjs <slug>     fetches that one again
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { cupSlug, tournamentsPast } from '../site/events.js';

const FILE = new URL('../site/data/cups.json', import.meta.url), API = 'https://wybin.xyz/api/v1/';

// Every host writes these their own way: "Semi Finals", "Semifinals", "HardRock", "Hard Rock"
const stageName = s => { const t = s.trim().replace(/^(semi|quarter)[\s-]*finals?$/i, '$1finals').toLowerCase(); return t[0].toUpperCase() + t.slice(1); };
const SLOTS = [[/^(nm|no ?mod)/i, 'NM'], [/^(hd|hidden)/i, 'HD'], [/^(hr|hard ?rock)/i, 'HR'], [/^(dt|double ?time)/i, 'DT'], [/^(mm|mystery)/i, 'MM'], [/^(tb|tie ?break)/i, 'TB']];
// "Artist - Title [Long ver.] [Someone's [Edit]]" -> the last bracket and everything inside it is the difficulty
export function splitName(s) {
  let depth = 0;
  for (let i = s.length - 1; i > 0 && s.endsWith(']'); i--) {
    if (s[i] === ']') depth++;
    else if (s[i] === '[' && !--depth) return [s.slice(0, i).trim(), s.slice(i + 1, -1)];
  }
  return [s, ''];
}
const slotName = s => SLOTS.find(([r]) => r.test(s.trim()))?.[1] ?? s.trim();
const lobby = url => /^https:\/\/osu\.ppy\.sh\/(community\/matches|mp)\/\d+$/.test(url ?? '') ? url : undefined;

const person = p => [p.user.userOsu.id, p.user.userOsu.username];
const side = (player, team) => player ? { players: [person(player)] } : team && { team: team.name, players: (team.teamMembers ?? []).map(person) };

// stages: what wyBin answers for tournament-stages. Only what the page shows is kept, so no Discord ids and no staff.
// a match: sides are keys in `sides`, won is 1 or 2, score is left out when the other side didn't show up
export function cup(stages) {
  const sides = {};
  const key = (player, team) => { const s = side(player, team), k = player ? `p${player.id}` : `t${team?.id}`; if (s) sides[k] ??= s; return s && k; };
  const out = stages.map(g => {
    const pool = g.modBrackets.flatMap(b => {
      const slot = slotName(b.name), maps = b.beatmaps.filter(m => m.beatmapId).sort((x, y) => x.beatmapOrder - y.beatmapOrder);
      return maps.map((m, i) => {
        const [name, diff] = splitName(m.name);
        return { slot: slot + (maps.length > 1 ? i + 1 : ''), map: m.beatmapId, set: m.beatmapsetId, name, diff, by: m.creator, sr: m.starRating, len: m.totalLength, ...m.customMap && { custom: true } };
      });
    });
    const at = m => `${new Date(m.date).toISOString().slice(0, 10)} ${m.time ?? ''}`;
    const played = g.matches.filter(m => !m.softDeleted).sort((x, y) => at(x) < at(y) ? -1 : at(x) > at(y) ? 1 : x.id - y.id);
    const matches = g.qualifierStage ? [] : played.flatMap(m => {
      const walkover = m.opponentOneWbdWinner || m.opponentTwoWbdWinner, x = m.opponentOneScore, y = m.opponentTwoScore;
      const won = walkover ? (m.opponentOneWbdWinner ? 1 : 2) : x > y ? 1 : y > x ? 2 : 0; // 0: planned but not played
      if (!won) return [];
      const a = key(m.playerOne, m.opponentOne), b = key(m.playerTwo, m.opponentTwo);
      return a && b ? [{ a, b, won, ...!walkover && { score: [x, y] }, ...m.loserBracketMatch && { lower: true }, lobby: lobby(m.multiplayerLink) }] : [];
    });
    const lobbies = g.qualifierStage ? played.filter(m => lobby(m.multiplayerLink)).map(m => [(m.qualifierIdentifier ?? '').replace(/^lobby\s*/i, ''), m.multiplayerLink]) : [];
    return { name: stageName(g.name), pool, matches, ...lobbies.length && { lobbies } };
  });
  return { sides, stages: out.filter(g => g.pool.length || g.matches.length) };
}

export async function ask(path) {
  const res = await fetch(API + path, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`wyBin ${path}: ${res.status}`);
  return res.json();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const saved = JSON.parse(await readFile(FILE, 'utf8').catch(e => { if (e.code === 'ENOENT') return '{}'; throw e; }));
  const again = process.argv[2], all = tournamentsPast.map(cupSlug).filter(Boolean);
  if (again && !all.includes(again)) throw new Error(`${again} is not in tournamentsPast in site/events.js`);
  for (const slug of again ? [again] : all.filter(s => !saved[s])) {
    const { id } = await ask(`tournament/${encodeURIComponent(slug)}`);
    saved[slug] = cup(await ask(`tournament-stages/${+id}`));
    console.log(slug, saved[slug].stages.map(g => `${g.name}: ${g.pool.length} maps, ${g.matches.length} matches`).join('; '));
  }
  await writeFile(FILE, JSON.stringify(saved) + '\n');
}
