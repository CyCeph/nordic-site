// The speedmapping event: edit this file to announce a round, open or close voting, or add a finished round.
// Used by the page and by api/event.js, so the server knows which round is open and who may take part.

export const next = {
  round: 5,
  date: null,     // when it starts, in UTC: '2027-01-16T18:00Z'. null = not decided yet
  voting: true,   // true = people can suggest songs and vote. false = the list stays up, but closed
  song: null,     // the winner, once picked: 'Artist - Title'
};

// osu! ids that may remove any suggestion: CyCeph and Benita
export const admins = [4586304, 4023183];

// Finished rounds, newest first. maps: [difficulty id, mapper's osu! id, mapper, difficulty, stars], easiest first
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
