// The speedmapping event. Organizers run and finish rounds on the website; this file holds the starting values and the rounds finished before that.
// Used by the page and by api/event.js, so the server knows which round is open and who may take part.

// The starting values: once an admin or organizer saves the round on the website, what they saved counts instead.
// Rounds finished on the website count up from here by themselves, so round only needs changing if you add one to past by hand.
export const next = {
  round: 5,
  date: null,     // when it starts, in UTC: '2027-01-16T18:00Z'. null = not decided yet
  signups: false, // true = people can join the round
  suggestions: false, // true = people taking part can suggest a song each
  voting: false,  // true = people taking part can vote. false = the list stays up, but closed
  song: null,     // the winner, once picked: 'Artist - Title'
};

// Every Nordic country and region osu! has, by its code there. The whole site, the voting and the data update use this list.
// One without osu!catch players, like Svalbard and Bouvet Island in December 2026, shows up by itself once it gets one.
export const voteRank = 5000; // the yearly vote: outside the Nordic countries you need at least this osu!catch rank
export const countries = { NO: 'Norway', SE: 'Sweden', FI: 'Finland', DK: 'Denmark', IS: 'Iceland', FO: 'Faroe Islands', GL: 'Greenland', AX: 'Åland', SJ: 'Svalbard', BV: 'Bouvet Island' };

// The three weekly maps, by stars: from the first number up to the second. week: '2026-W53'. The page, the Admin page and the draw use these.
export const weekLevels = week => week < '2026-W53' ? { easy: [0, 4.5], medium: [4.5, 6.2], hard: [6.2, 99] } : { easy: [0, 3], medium: [3, 6], hard: [6, 99] };
export const levelName = (week, level) => { const [lo, hi] = weekLevels(week)[level]; return !lo ? `Under ${hi} stars` : hi === 99 ? `${lo} stars and up` : `${lo} to ${hi} stars`; };

// The first year with a page of its own (/year/2027). The daily stats start just before it
export const firstYear = 2027;

// osu! ids. The owner can do everything, and gives admins, organizers and moderators their roles on the Admin page. CyCeph
export const owners = [4586304];

// Finished rounds, newest first. The ones finished on the website are in the database and shown on top of these. maps: [difficulty id, mapper's osu! id, mapper, difficulty, stars], easiest first
export const past = [
  { round: 4, date: '2026-09-05', artist: 'Sakuzyo', title: 'Imprinting', set: 2615734, maps: [
    [5864975, 6953927, 'kiriwi', 'kiwi put some notes in here', 2.86],
    [5864974, 11081858, 'GIGACHAD', 'GIGACHAD\'s Overdose', 4.99],
    [5864977, 8947341, 'Loff', 'Loff\'s disaster', 5.11],
    [5864973, 4023183, 'Benita', 'Benita\'s meowning', 5.64],
    [5864976, 7024526, 'ES Jonne', 'Leinou\'s Ultimate Sacrifice of Benita', 5.80],
    [5864978, 14380867, 'SspoksS', 'SspoksS\'s Classical', 6.74],
  ] },
  { round: 3, date: '2026-08-14', artist: 'naotyu-', title: 'Her Majesty', set: 2603249, maps: [
    [5821696, 4452911, 'Aceon', 'Aceon', 3.53],
    [5821700, 4741164, 'Nelly', 'Nelly\'s meowmeow', 4.90],
    [5821702, 20340480, 'Shameimaru', 'Shameimaru\'s sssss', 4.99],
    [5821698, 11081858, 'GIGACHAD', 'GIGACHAD\'s Overdose', 5.20],
    [5821697, 4023183, 'Benita', 'Benita\'s Majesty', 5.27],
    [5821704, 10674528, 'Verti', 'Verti\'s Hi jelly', 5.57],
    [5821699, 7024526, 'ES Jonne', 'Leinou\'s pp slop', 5.64],
    [5821701, 16355636, '-Rustyy', 'Rustyy\'s ye', 5.85],
    [5821703, 12863098, 'Veeti', 'veeti\'s LOLMAO', 9.22],
  ] },
  { round: 2, date: '2023-02-11', artist: 'SiM', title: 'EXiSTENCE (TV Size)', set: 1938561, maps: [
    [4007465, 20340480, 'Shameimaru', 'Shameimaru\'s Existence', 4.66],
    [4007467, 4586304, 'CyCeph', 'Cy\'s mix', 4.88],
    [4007464, 10674528, 'Verti', 'love me some wotah', 5.14],
    [4007470, 10786819, 'rinkiha', 'rinkiha\'s epic gamering', 5.21],
    [4007462, 4023183, 'Benita', 'benita\'s vanishment', 5.27],
    [4007468, 4452911, 'Aceon', 'hello sweetiepie', 5.71],
    [4007466, 22522738, 'Erowdi', 'table flip (Erowdi)', 6.39],
    [4007469, 7024526, 'ES Jonne', 'lainow caramel flavor chicken', 7.45],
  ] },
  { round: 1, date: '2023-01-07', artist: 'ginkiha', title: 'Paved Garden', set: 1918443, maps: [
    [3958864, 1352257, '-Anchor-', 'hypno\'s pls don\'t hurt me uwu', 3.86],
    [3958858, 20340480, 'Shameimaru', 'Shameimaru\'s Benita is a Dictator', 4.38],
    [3958860, 4586304, 'CyCeph', 'Cy\'s mix', 5.06],
    [3958862, 4586549, 'picki', 'EclipZ\'s Illness Within', 5.57],
    [3958861, 4452911, 'Aceon', 'D4DJ ACEON', 5.69],
    [3958856, 4023183, 'Benita', 'Benita\'s meowning', 5.75],
    [3958859, 7297777, 'Ash Ketchum', 'Ash\'s Benita sCHMENITA', 5.79],
    [3958863, 22522738, 'Erowdi', 'Erowdi\'s Delugesional', 5.82],
    [3958865, 7024526, 'ES Jonne', 'Leinou\'s Erikoinen vaikeusaste', 6.21],
  ] },
];

// '2026-W53' -> 'Sunday 3 January', the last day of that week. 4 January is always in week 1
export const lastDay = key => {
  const d = new Date(Date.UTC(+key.slice(0, 4), 0, 4));
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() || 7) + 7 * +key.slice(6));
  const part = o => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  return `${part({ weekday: 'long' })} ${part({ day: 'numeric', month: 'long' })}`;
};

// The order on a weekly map, for scores as they are saved ([player, map, pp, accuracy, combo, misses, mods, date, grade]): most pp first, and whoever got it first when that's equal
export const byPp = (a, b) => b[2] - a[2] || (a[7] < b[7] ? -1 : a[7] > b[7] ? 1 : 0);

// Where a tournament stands: [what it is, in words], or null when it's no longer listed. Dates come from wyBin or the Admin page.
// last: the day its last stage starts. wyBin doesn't say when it ends, so it counts as over 3 days later, and stays listed for another week.
export function cupStatus({ start, last, open, until, signup }, now = Date.now()) {
  const day = 864e5, over = Date.parse(last ?? start) + 3 * day;
  if (now >= over) return last && now < over + 7 * day ? ['ended', 'Ended'] : null;
  if (now >= Date.parse(start)) return ['ongoing', 'Ongoing'];
  if (!signup) return ['later', 'Upcoming'];
  if (open && now < Date.parse(open)) return ['later', 'Sign-ups not open yet'];
  const left = Date.parse(until) - now;
  return left <= 0 ? ['later', 'Sign-ups closed'] : left <= 3 * day ? ['soon', 'Sign-ups close soon'] : ['open', 'Sign-ups open'];
}

// Finished tournaments, newest first. top: first, second, third; a team is { team, players }, where the team name can be left out. People are [osu! id, name]:
// the name shown is today's, so old results link to the right profile. A third value is the name they played under, where today's says little. Results are from the forum threads and Challonge brackets.
const p = { ash: [7297777, 'Ash Ketchum'], benita: [4023183, 'Benita'], cyceph: [4586304, 'CyCeph'], jonne: [7024526, 'ES Jonne'], kaguya: [5351518, '-Kaguya'], kiwi: [1794766, '1794766'], lanki: [2535200, 'Lanki'], mile: [2760954, 'Mile'], cameragod: [4974088, 'Cameragod'], ewong: [16859546, 'e wong'] };
export const tournamentsPast = [
  { name: 'Nordic Catch Cup II', year: 2024, url: 'https://wybin.xyz/nordic-catch-cup-2/home', bracket: 'https://challonge.com/NCC_2', hosts: [[10786819, 'rinkiha'], p.cyceph],
    top: [[12863098, 'Veeti'], [1490757, 'YERTI'], p.kaguya] },
  { name: 'Nordic Duo Catch Cup', year: 2023, note: '2v2', url: 'https://wybin.xyz/ndcc/home', bracket: 'https://challonge.com/NDCC', hosts: [p.ash, p.cyceph, p.ewong, [10415976, 'Mashiro Mama']],
    top: [{ team: ':frickyoucat:', players: [p.ash, [6069462, 'Phob'], p.kaguya] }, { team: 'cbt kittens :3', players: [p.jonne, [11635773, 'Carrotline'], p.benita] }, { team: 'Pineapple Pizza', players: [p.mile, [3157472, '-Filow-']] }] },
  { name: 'Nordic 4 Digit Catch Cup', year: 2023, url: 'https://wybin.xyz/n4cc/home', bracket: 'https://challonge.com/N4CC', hosts: [p.ash, p.jonne, p.cyceph, [9966768, 'LaviSorrow'], p.ewong],
    top: [[12567935, 'AnApple7'], p.lanki, [1352257, '-Anchor-']] },
  { name: 'Nordic Catch Cup', year: 2023, url: 'https://wybin.xyz/nordiccatchcup/home', bracket: 'https://challonge.com/NordicCC', hosts: [p.ash, p.cyceph, p.jonne],
    top: [p.kaguya, [7385701, 'Paku-'], [6109660, 'Tohtori G-piste']] },
  { name: 'Norwegian Championship', year: 2018, url: 'https://osu.ppy.sh/community/forums/topics/697113?n=1', bracket: 'https://ctbnorge.challonge.com/6rak6d5t', hosts: [p.benita],
    top: [p.mile, [3400701, 'Vanilla-'], [3970664, 'Groex']] },
  { name: 'Skandi Tournament', year: 2017, note: '2v2', url: 'https://osu.ppy.sh/community/forums/topics/570296?n=1', bracket: 'https://challonge.com/OCS2017', hosts: [[1894511, 'Yukiteru Amano']],
    top: [{ team: 'Setomi and his pet girlfriend', players: [[2205929, 'Setomi79'], p.benita] }, { team: 'Fruktkoolingarna', players: [[1894511, 'Yukiteru Amano'], [4452911, 'Aceon']] }, { players: [[6109660, 'Tohtori G-piste'], [4222176, 'Kurtsi']] }] },
  { name: 'Norwegian Championship', year: 2017, url: 'https://osu.ppy.sh/community/forums/topics/550060?n=1', hosts: [p.benita, p.kiwi],
    top: [[...p.kiwi, 'Kiwi-P'], p.benita, p.cameragod] },
  { name: 'Norwegian Championship', year: 2016, url: 'https://osu.ppy.sh/community/forums/topics/417111?n=1', bracket: 'https://challonge.com/cnm2016', hosts: [p.benita, p.kiwi],
    top: [[...p.kiwi, 'Kiwi-P'], p.mile, p.lanki] },
  { name: 'Norwegian Championship', year: 2015, url: 'https://challonge.com/ctbnm2015', hosts: [],
    top: [[...p.kiwi, 'K i u i'], p.mile, p.cameragod] },
];

// Bounties, on /bounties and Challenges. Two prizes on one map are two bounties.
// Bounty managers add and change them on /bounties (api/_bounties.js). What they save is in the database under the same id, and wins over what is here.
// goal: what to do for it, in a few words. prize: what you get, and also: a few words under it, if any, like a second prize. since: when it was put up.
// Only when needed: by: [osu! id, name] of who pays, or a list of those, when it isn't just the one below. ends: the deadline, which its timer counts down to.
// won: [osu! id, name, score id, when] moves it to Done, and so does the deadline. Others who won it with them go last, as [osu! id, name]. loved: in place of ranked; leave both out for a map that is neither.
// more: anything else to know, only shown on its own page (/bounties/<id>). Line breaks are kept, and https links can be clicked.
// Without a map: title and about in place of everything about the map, and url if there's more to read.
export const bounties = {
  by: p.cyceph,
  maps: [
    { id: 1, map: 3889606, set: 1888620, artist: 'trung-nova', title: 'Howl in the Night Sky', diff: "Jemzuu vs. Rocma's BroXen XroniXle", sr: 9.54, len: 345, ranked: '2023-01-01', since: '2025-12-08T20:43+01:00', goal: 'First FC, without HT or EZ', prize: '24 months', also: 'supporter or $52' },
    { id: 2, map: 4020375, set: 1943533, artist: 'Camellia', title: 'NIGHTMARE CITY', diff: "RUSTYY & ROCMA'S PARANOIA", sr: 8.97, len: 417, ranked: '2023-06-29', since: '2025-12-08T20:43+01:00', goal: 'First FC, without HT or EZ', prize: '24 months', also: 'supporter or $52' },
    { id: 3, map: 4185911, set: 2011570, artist: 'Halv vs. kuro', title: 'Evreka', diff: 'Chronosync', sr: 9.25, len: 333, ranked: '2023-07-09', since: '2025-12-08T20:43+01:00', goal: 'First FC, without HT or EZ', prize: '24 months', also: 'supporter or $52', won: [12863098, 'Veeti', 6269289326, '2026-02-23T19:43:53Z'] },
    { id: 4, map: 4238479, set: 1970965, artist: 'Winterhorde', title: 'Worms of Soul', diff: 'Terminus', sr: 9.59, len: 329, ranked: '2023-11-16', since: '2025-12-08T20:43+01:00', goal: 'First FC, without HT or EZ', prize: '24 months', also: 'supporter or $52' },
    { id: 5, map: 3910122, set: 1897184, artist: 'sasakure.UK', title: 'AMARA (The Great Intelligence)', diff: 'Master', sr: 6.24, len: 185, ranked: '2024-01-19', since: '2025-12-08T20:43+01:00', goal: 'First FC, without HT or EZ', prize: '12 months', also: 'supporter or $26' },
    { id: 6, map: 2275604, set: 1088296, artist: 'Hatsuki Yura', title: 'Lunicode', diff: 'The Living Clock', sr: 5.18, len: 164, ranked: '2023-08-09', since: '2025-12-04T17:18+01:00', goal: 'First FC', prize: '12 months', also: 'supporter or equivalent', won: [6069462, 'Phob', 5848914315, '2025-12-04T23:04:52Z'] },
    { id: 7, map: 2275604, set: 1088296, artist: 'Hatsuki Yura', title: 'Lunicode', diff: 'The Living Clock', sr: 5.18, len: 164, ranked: '2023-08-09', since: '2025-12-04T17:18+01:00', ends: '2025-12-31T23:59Z', goal: '#1 on the map at the end of 2025', prize: '24 months', also: 'supporter or equivalent', won: [6069462, 'Phob', 5848914315, '2025-12-31T23:59Z'] },
    { id: 8, map: 933017, set: 432720, artist: 'Tatsh', title: 'IMAGE -MATERIAL- <Version 0>', diff: 'Envision', sr: 7.83, len: 421, ranked: '2016-08-04', since: '2024-05-02T10:17+02:00', goal: 'FC with less than 90% accuracy, with NM, HD or HR', prize: '2 months', also: 'supporter', won: [6069462, 'Phob', 2766438402, '2024-05-02T17:54:40Z'] },
    { id: 9, map: 3033155, set: 1478459, artist: 'Camellia', title: 'KillerBeast', diff: 'KrakenBerserker', sr: 8.12, len: 240, ranked: '2024-01-19', since: '2024-05-01T16:47+02:00', goal: 'First FC, without HT', prize: '1 month', also: 'supporter', by: [[11109479, 'Rakety'], p.cyceph], won: [6069462, 'Phob', 2760850987, '2024-05-01T15:53:01Z'] },
    { id: 10, map: 1513180, set: 716193, artist: 'King Krule', title: 'Dum Surfer', diff: "Don't Suffer", sr: 3.85, len: 237, ranked: '2018-03-19', since: '2023-12-26T23:00+01:00', goal: 'First FC with HDDT', prize: '3 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [6069462, 'Phob', 1962189259, '2023-12-26T22:25:39Z'] },
    { id: 11, map: 1387764, set: 654747, artist: 'toby fox', title: 'Another Medium', diff: 'DelugeX', sr: 5.91, len: 141, loved: '2018-02-04', since: '2023-12-26T23:00+01:00', goal: 'First to take #1 with HR', prize: '6 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [4365562, 'rostld', 1962265928, '2023-12-26T23:49:26Z'] },
    { id: 12, map: 1146150, set: 217667, artist: 'Wizet, Nexon', title: 'Various BGM', diff: 'Fantasia', sr: 10.38, len: 149, loved: '2017-10-02', since: '2023-12-26T23:00+01:00', goal: 'First FC with EZDT', prize: '6 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [6069462, 'Phob', 1962191498, '2023-12-26T22:41:56Z'] },
    { id: 13, map: 659870, set: 293335, artist: 'Blank Banshee', title: 'WAVESTEP', diff: '...', sr: 4.06, len: 140, loved: '2018-01-02', since: '2023-12-26T23:00+01:00', goal: 'First FC with NM', prize: '24 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [12567935, 'AnApple7', 2953197812, '2024-06-06T18:45:12Z'] },
    { id: 14, map: 2343238, set: 1121344, artist: 'Chroma', title: 'Hoshi ga Furanai Machi', diff: 'Wish', sr: 7.27, len: 339, ranked: '2020-05-06', since: '2024-03-24T19:40+01:00', goal: 'First FC with HDHR', prize: '12 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph] },
    { id: 15, map: 1528842, set: 724034, artist: 'Various Artists', title: 'Alternator Compilation', diff: 'Marathon', sr: 5.29, len: 1647, ranked: '2019-01-13', since: '2024-03-24T19:40+01:00', goal: 'As many misses as the last 3 digits of your user ID', prize: '4 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [24032082, 'Imanari', 2562244928, '2024-03-24T20:40:54Z'] },
    { id: 16, title: 'Supporter giveaway', about: 'Any ranked or loved map', since: '2024-03-24T19:40+01:00', goal: 'Same miss count and max combo', prize: '2 months', also: 'supporter', by: [[8611935, 'Stats-Kun'], p.cyceph], won: [14254962, 'ti gnida', 2561659729, '2024-03-24T18:42:46Z'] },
    { id: 17, map: 582801, set: 253969, artist: 'Halozy', title: 'Genryuu Kaiko', diff: 'Distorted Scythe', sr: 8.66, len: 302, ranked: '2015-02-24', since: '2024-05-01T17:38+02:00', goal: 'First FC with DT, HDDT or NFDT', prize: '12 months', also: 'supporter', by: [5308330, '[Robin]'], won: [3885626, 'Motion', 3543844864, '2024-09-19T13:46:26Z'] },
    { id: 18, map: 2258980, set: 983900, artist: 'Camellia', title: 'Light It Up', diff: 'Leave the Lights On', sr: 8.29, len: 362, ranked: '2020-02-09', since: '2024-04-17T18:40:12+02:00', goal: 'First pass with HR, without HT or NF', prize: '12 months', also: 'supporter', by: [5308330, '[Robin]'], won: [3885626, 'Motion', 2760382440, '2024-05-01T14:21:42Z'] },
    { id: 19, map: 1131956, set: 534385, artist: 'Comedian Harmonists', title: 'Stille Nacht, Heilige Nacht', diff: 'Normal', sr: 0.86, len: 74, ranked: '2016-12-25', since: '2023-12-24T20:18+01:00', goal: 'FC with the lowest accuracy, without HT or RX', prize: '6 months', also: 'supporter, 3 each', by: [6508754, 'Edgar_Figaro'], won: [6069462, 'Phob', 0, '2023-12-26T16:08+01:00', [23326745, 'Kyako']] },
    { id: 20, map: 2684716, set: 1293035, artist: 'Noisia', title: 'Running Blind', diff: "Team South Korea's Overdose", sr: 6.31, len: 319, ranked: '2020-11-13', since: '2026-10-29T11:34+01:00', goal: 'First FC with HR and 100% accuracy', prize: '12 months', also: 'supporter', by: [5308330, '[Robin]'], won: [7547506, 'qwhj79', 7790346788, '2026-10-29T11:02:47Z'] },
    { id: 21, map: 4142775, set: 1741767, artist: '455-38B', title: 'G e n g a o z o (Delay Ver.)', diff: 'Neverending Nightmare', sr: 7.94, len: 177, loved: '2023-06-05', since: '2026-07-09T00:00+02:00', goal: 'First SS with NM', prize: '6 months', also: 'supporter', by: [36580100, '-aon'] },
    { id: 22, map: 2038, set: 385, artist: 'Marilyn Manson', title: 'This is Halloween', diff: 'Insane', sr: 4.24, len: 180, ranked: '2007-12-12', since: '2026-06-21T00:00+02:00', goal: 'First FC with DTHR', prize: '12 months', also: 'supporter', by: [20291833, 'konro'], won: [12863098, 'Veeti', 6922937739, '2026-06-21T09:23:29Z'] },
    { id: 23, map: 5678393, set: 2556362, artist: 'Aphex Twin', title: 'Vordhosbn', diff: 'Beaf33Mik', sr: 5.44, len: 271, ranked: '2026-06-30', since: '2026-07-01T00:00+02:00', goal: 'First FC with HD or EZHD', prize: '12 months', also: 'supporter or equivalent', by: [4863096, 'Malai'], won: [6069462, 'Phob', 6989924388, '2026-07-01T14:35:59Z'] },
    { id: 24, map: 5678393, set: 2556362, artist: 'Aphex Twin', title: 'Vordhosbn', diff: 'Beaf33Mik', sr: 6.35, len: 271, ranked: '2026-06-30', since: '2026-07-01T00:00+02:00', goal: 'First FC with HR or HDHR', prize: '18 months', also: 'supporter or equivalent', by: [4863096, 'Malai'], won: [7547506, 'qwhj79', 7081590649, '2026-07-15T10:38:28Z'] },
    { id: 25, map: 5004951, set: 2332516, artist: 'katagiri', title: 'Palace of Melancholia', diff: 'Dismantle', sr: 8.66, len: 344, ranked: '2026-02-04', since: '2026-05-23T23:19+02:00', goal: 'First FC, without HT or EZ', prize: '6 months', also: 'supporter', more: 'The score must be submitted on Bancho. One player can win both the first FC and the first SS.', by: [14123038, 'Daydreamer'] },
    { id: 26, map: 5004951, set: 2332516, artist: 'katagiri', title: 'Palace of Melancholia', diff: 'Dismantle', sr: 8.66, len: 344, ranked: '2026-02-04', since: '2026-05-23T23:19+02:00', goal: 'First SS, without HT or EZ', prize: '6 months', also: 'supporter', more: 'The score must be submitted on Bancho. One player can win both the first FC and the first SS.', by: [14123038, 'Daydreamer'] },
    { id: 27, map: 5730866, set: 2573892, artist: 'Lorna Shore', title: "Pain Remains II: After All I've Done, I'll Disappear", diff: 'Erasure', sr: 8.5, len: 322, since: '2026-07-16T21:26+02:00', goal: 'First FC with NM', prize: '$45', more: 'The map is in the graveyard, so osu! doesn’t keep scores on it. Save your replay.', by: [26271291, 'Downbeat'] },
    { id: 28, map: 5730866, set: 2573892, artist: 'Lorna Shore', title: "Pain Remains II: After All I've Done, I'll Disappear", diff: 'Erasure', sr: 9.45, len: 322, since: '2026-07-16T21:26+02:00', goal: 'First pass with HR and 10 misses or fewer', prize: '$80', more: 'The map is in the graveyard, so osu! doesn’t keep scores on it. Save your replay.', by: [26271291, 'Downbeat'] },
    { id: 29, map: 5678393, set: 2556362, artist: 'Aphex Twin', title: 'Vordhosbn', diff: 'Beaf33Mik', sr: 5.44, len: 271, ranked: '2026-06-30', since: '2026-07-01T00:00+02:00', goal: 'First SS, without HT or EZ', prize: '4 months', also: 'supporter or equivalent', by: [4863096, 'Malai'], won: [7547506, 'qwhj79', 7081590649, '2026-07-15T10:38:28Z'] },
  ],
};
// The first one from the form had the time it was added as its number. It has a short one now, and its old link still works
export const renumbered = { 1798815799039: 101 };
const short = saved => ({ ...Object.fromEntries(Object.entries(renumbered).filter(([old]) => old in saved).map(([old, id]) => [id, saved[old] && { ...saved[old], id }])), ...Object.fromEntries(Object.entries(saved).filter(([id]) => !(id in renumbered))) });
// The number for a new one from the form: 101 and up, so never one that is used here, nor one that was removed
export const nextBounty = (saved = {}) => Math.max(100, ...Object.keys(short(saved)).map(Number).filter(id => id < 1e6)) + 1;
export const bountiesNow = (all = {}, saved = short(all)) => [...Object.values(saved).filter(b => b && !bounties.maps.some(x => x.id === b.id)).sort((a, b) => b.id - a.id), ...bounties.maps.map(b => b.id in saved ? saved[b.id] : b).filter(Boolean)];
export const payers = ({ by = bounties.by }) => Array.isArray(by[0]) ? by : [by];
export const winners = ({ won: [id, name, , , ...more] }) => [[id, name], ...more];
export const firstFc = b => /^first fc\b/i.test(b.goal);
export const bountyOver = (b, now = Date.now()) => !!b.won || new Date(b.ends) < now;
export const openNow = saved => bountiesNow(saved).filter(b => !bountyOver(b)).sort((a, b) => new Date(b.since) - new Date(a.since)); // newest first
export const overAt = b => +new Date(b.won?.[3] ?? b.ends);
export const overNow = saved => bountiesNow(saved).filter(b => bountyOver(b)).sort((a, b) => overAt(b) - overAt(a)); // the latest first
// What osu! charges for that many months of supporter, in dollars. The ones it doesn't sell, like 3, cost what the cheapest way to get them does
const PRICES = [[1, 4], [2, 8], [4, 12], [6, 16], [12, 26], [18, 39], [24, 52]];
const priceOf = months => { const cost = [0]; for (let i = 1; i <= months; i++) cost[i] = Math.min(...PRICES.map(([m, usd]) => usd + cost[Math.max(0, i - m)])); return cost[months]; };
// What a reward is worth in dollars, also when it was supporter: some winners take the money instead. Only what is certain, so "$15 (or $20)" is 15 and "$1 to $50" nothing
const worth = b => priceOf(+/^(\d{1,3}) months?\b/.exec(b.prize)?.[1] || 0) || +/^(?:\$(\d+)|(\d+)\$)(?![\d.,]|\s*(?:to|-|–))/.exec(b.prize)?.slice(1).find(Boolean) || 0;
// Who has won, earned and put up the most: { id, name, count, dollars, place }. Winners share a reward, and what they earned settles a tie
export function bountyStats(saved) {
  const all = bountiesNow(saved), won = all.filter(b => b.won), richest = (a, b) => b.dollars - a.dollars;
  const ranked = (list, better) => [...list].sort(better).map((x, _, top) => ({ ...x, place: 1 + top.filter(y => better(y, x) < 0).length }));
  const count = (list, who) => {
    const by = new Map();
    for (const b of list) for (const [id, name] of who(b)) {
      const x = by.get(id) ?? { id, name, count: 0, dollars: 0 };
      by.set(id, { ...x, count: x.count + 1, dollars: x.dollars + worth(b) / who(b).length });
    }
    return [...by.values()];
  };
  const best = count(won, winners), most = (a, b) => b.count - a.count;
  return { won: won.length, dollars: won.reduce((a, b) => a + worth(b), 0), byTime: won.sort((a, b) => overAt(a) - new Date(a.since) - overAt(b) + +new Date(b.since)),
    winners: ranked(best, (a, b) => most(a, b) || richest(a, b)), earners: ranked(best.filter(x => x.dollars), richest), payers: ranked(count(all, payers), most) };
}

// A tournament's name on wyBin. Its mappools and results are in site/data/cups.json, saved by tools/cups.mjs
export const cupSlug = t => t.url.match(/^https:\/\/wybin\.xyz\/([^/]+)/)?.[1];

// The optional extra votes next to the yearly top 10 (api/ballot.js), the same as in the 2023 thread. Don't change a key once people have voted.
export const specialists = { nm: 'Best NM player', hd: 'Best HD player', hr: 'Best HR player', dt: 'Best DT player', fl: 'Best FL player', tournament: 'Best tournament player', convert: 'Best convert player', spinner: 'Best spinner player', improved: 'Most improved player' };

// Players who have passed away: the last yearly vote they are part of, and what the page says when someone picks them after that
export const remembered = { 7297777: { last: 2026, text: 'Ash passed away in 2026 and is dearly missed. His scores and his story are on his profile.' } };

// Top players as voted by the community on the osu! forums, newest first. top: [place, osu! id, name]; 0 when there is no profile to link.
// Only 2022 has published results (the video). The rest are counted from the votes in the thread with its own points: no votes for yourself,
// no joke lists, nothing after the deadline, equal points share a place. The 2016 Swedish thread set no points, so first place got 5 and fifth got 1.
export const topLists = [
  { name: 'Top 10 Nordic players', year: 2023, url: 'https://osu.ppy.sh/community/forums/topics/1852320?n=1', votes: 18,
    top: [[1, 12863098, 'Veeti'], [2, 7297777, 'Ash Ketchum'], [3, 5351518, '-Kaguya'], [4, 1490757, 'YERTI'], [5, 3970664, 'Groex'], [6, 4974088, 'Cameragod'], [7, 7024526, 'ES Jonne'], [8, 12740132, 'JonZku'], [9, 20340480, 'Shameimaru'], [10, 7385701, 'Paku-']] },
  { name: 'Top 10 Nordic players', year: 2022, url: 'https://osu.ppy.sh/community/forums/topics/1684032?n=1', video: 'https://www.youtube.com/watch?v=nhVWJc3FodM',
    top: [[1, 4974088, 'Cameragod'], [2, 7297777, 'Ash Ketchum'], [3, 3970664, 'Groex'], [4, 12863098, 'Veeti'], [5, 5351518, '-Kaguya'], [6, 5302804, 'Nikolai'], [7, 12740132, 'JonZku'], [8, 985360, 'DataPata'], [9, 4586304, 'CyCeph'], [10, 1490757, 'YERTI']] },
  { name: 'Top 10 Norwegian players', year: 2016, url: 'https://osu.ppy.sh/community/forums/topics/527501?n=1', votes: 15,
    top: [[1, 4974088, 'Cameragod'], [2, 1794766, '1794766'], [3, 2819676, 'Azeidith'], [4, 3414261, 'Lona-'], [5, 3970664, 'Groex'], [5, 2760954, 'Mile'], [7, 4023183, 'Benita'], [8, 4405764, 'Wehus'], [9, 3400701, 'Vanilla-'], [10, 4586304, 'CyCeph']] },
  { name: 'Top 5 Swedish players', year: 2016, url: 'https://osu.ppy.sh/community/forums/topics/424520?n=1', votes: 7,
    top: [[1, 1894511, 'Yukiteru Amano'], [1, 2205929, 'Setomi79'], [3, 3555166, 'Toggeni'], [4, 4452911, 'Aceon'], [5, 2231396, 'Negri'], [5, 0, 'Verosan']] },
  { name: 'Top 7 Norwegian players', year: 2015, note: 'November', url: 'https://osu.ppy.sh/community/forums/topics/382076?n=1', votes: 22,
    top: [[1, 3414261, 'Lona-'], [2, 4023183, 'Benita'], [3, 2760954, 'Mile'], [4, 3400701, 'Vanilla-'], [5, 1794766, '1794766'], [6, 4405764, 'Wehus'], [7, 4974088, 'Cameragod']] },
  { name: 'Top 10 Norwegian players', year: 2015, note: 'February', url: 'https://osu.ppy.sh/community/forums/topics/295501?n=1', votes: 21,
    top: [[1, 2819676, 'Azeidith'], [2, 2760954, 'Mile'], [3, 3414261, 'Lona-'], [4, 2535200, 'Lanki'], [5, 1794766, '1794766'], [6, 4023183, 'Benita'], [7, 4974088, 'Cameragod'], [8, 4405764, 'Wehus'], [9, 0, 'jtor'], [10, 3400701, 'Vanilla-']] },
  { name: 'Top 10 Scandinavian players', year: 2014, url: 'https://osu.ppy.sh/community/forums/topics/295637?n=1', votes: 8,
    top: [[1, 1894511, 'Yukiteru Amano'], [2, 2819676, 'Azeidith'], [3, 2205929, 'Setomi79'], [4, 0, 'Lavale'], [5, 2563435, 'Captain'], [6, 264729, 'MrSake'], [7, 2231396, 'Negri'], [7, 1490757, 'YERTI'], [9, 1993041, 'walterx8'], [10, 0, 'Verosan']] },
];
