// The Links page as it came. Once an admin has changed something on /links, the whole list is in the settings table under 'links' (api/_links.js), and this one is no longer shown.
// Under each heading: [name, link, description, [[label, link], …]]. The last one is for links beside the description; the name can then do without one
const first = {
  Leaderboards: [
    ['osu!pepe', 'https://osupepe.com/', 'Rankings and top plays for each mod'],
    ['CTB Leaderboards', 'https://burzacoctb.github.io/CTB%20Mod%20Leaderboards/html/index.html', 'Mods, converts, loved, FCs and passes'],
    ['osu!Stats', 'https://osustats.ppy.sh/', 'Every map where a player is in the top 100'],
    ['Osekai', 'https://osekai.net/', 'Medal solutions, and rankings for medals and badges'],
    ['Skill Rating', 'https://cyceph.github.io/osucatch-Skill-Rating/home', 'Players rated in six skills', [['Sheet', 'https://docs.google.com/spreadsheets/d/1s-ItBZwDzWb_taDPD2L2jrUbNzl4pxjSgXcE5dza4tc/edit']]],
    ['PP Recalculations', 'https://pp.huismetbenen.nl/rankings/players/master_catch', 'Everyone’s pp after the next pp update'],
    ['Top 100 unique scores', 'https://docs.google.com/spreadsheets/d/1CA6KxfYqwWxCwxk3kIc9Bis7QQLBgKYe5ogOTT1uLCo/edit', 'The highest pp plays, by trig0n'],
  ],
  'Videos and streams': [
    ['ctbpol', 'https://www.youtube.com/@ctbpol', 'Replays almost every day: pp records, first FCs, #1s'],
    ['Welcome 2 Catch', 'https://www.youtube.com/@WelcomeToCatch', 'The top 10 pp plays of the week'],
    ['ajia', 'https://www.youtube.com/@ajiactb', 'Documentaries about the top players'],
    ['Inma', 'https://www.youtube.com/@InmaWasHere', 'Introduction to the mode, and own plays'],
    ['Patatita', 'https://www.youtube.com/@Patatitta', 'Short explainers, up to 2024'],
    ['osu!archive', 'https://www.youtube.com/@osugamearchive', 'World Cup matches', [['Live', 'https://www.twitch.tv/osulive']]],
    ['osucatch on Twitch', 'https://www.twitch.tv/directory/all/tags/osucatch', 'Streaming catch? Add the tag osucatch to show up here'],
  ],
  'Your progress': [
    ['osu!complete', 'https://osucomplete.org/', 'How much of ranked, loved and converts you have cleared'],
    ['osu!track', 'https://ameobea.me/osutrack/', 'Graphs of your pp, rank and accuracy'],
    ['osu!daily', 'https://osudaily.net/index.php', 'Your profile day by day, once you sign up'],
    ['osu-tracker', 'https://github.com/respektive/osu-tracker', 'App that counts your stats per session, also for OBS'],
  ],
  Guides: [
    ['osu!catch Resources', 'https://docs.google.com/document/d/1DePhc62MwbCWSsGHZib7kab77-LFi1YpVd32eZlGMkM/edit', 'By Rougoku'],
    ['AR with mods', 'https://www.desmos.com/calculator/naiecu3jdb', '', [['Graph', 'https://www.desmos.com/calculator/naiecu3jdb'], ['Tables', 'https://www.reddit.com/r/osugame/comments/nqr1sy/']]],
    ['How AR and mods affect pp', 'https://www.desmos.com/calculator/nerjlqdtes', ''],
  ],
  Maps: [
    ['Farm List', 'https://track.cyceph.xyz/list', 'Every ranked map and mod, sorted by farm score'],
    ['echosu', 'https://www.echosu.com/', 'Search for maps by tags'],
    ['Map Rank Times', 'https://mapranktimes.vercel.app/', 'When qualified maps get ranked'],
    ['Project Loved', 'https://loved.sh/submissions/fruits', 'Submit and vote for maps'],
    ['Map visualizer', 'https://ctb-vis.vercel.app/', 'Watch a catch map in the browser'],
    ['Batch Beatmap Downloader', 'https://github.com/nzbasic/batch-beatmap-downloader', 'App for downloading many maps at once'],
    ['!bin', 'https://osu.ppy.sh/community/forums/topics/979105?n=1', 'Deletes beatmap videos to free up space'],
  ],
  Tools: [
    ['pp calculator', '', 'On the beatmap pages:', [['Chrome', 'https://chromewebstore.google.com/detail/pp-calculator/eoelpnjffjkdmfhfinfbgiejnbgihpdn'], ['Firefox', 'https://addons.mozilla.org/en-US/firefox/addon/pp-calculator/']]],
    ['R3DRenderer', 'https://r3drenderer.com/', 'Turns a replay into a video'],
    ['osuskinner', 'https://osuskinner.com/', 'Build a skin from separate elements'],
    ['Stream Speed', 'https://ckrisirkc.github.io/osuStreamSpeed.js/newindex.html', 'Check your tapping BPM'],
  ],
  'Profile and friends': [
    ['osu!World', 'https://osuworld.octo.moe/', 'Leaderboards for your region'],
    ['Mutualify', 'https://mutualify.stanr.info/', 'Who added you, if they have logged in there'],
    ['Mutual Map', 'https://mutualmap.vercel.app/', 'Your mutuals on a world map'],
    ['osu!web enhancement', 'https://greasyfork.org/en/scripts/475417-osu-web-enhancement', 'Script with a beatmap filter and better profile pages'],
    ['BBCode Editor', 'https://noelletgs.github.io/osu-bbcode-editor/', 'Live preview while you write'],
    ['OSUWME', 'https://rezzvy.github.io/osuwme/', 'Builds BBCode without writing it'],
  ],
  Tournaments: [
    ['CWC Stats', 'https://osuworldcups.org/cwc', 'Every match, map and score of the World Cup'],
    ['wyBin', 'https://wybin.xyz/', 'Sign-ups, schedules and mappools'],
    ['Beatmap edit consent', 'https://wybin.xyz/osu-dashboard/beatmap-edit-consent', 'For poolers: which mappers allow edits'],
    ['Bounties', 'https://ctbnordic.com/bounties', 'Supporter or money for feats nobody has done yet'],
  ],
};
const links = Object.entries(first).flatMap(([group, list]) => list.map(([name, url, about, more = []]) => ({ group, name, url, about, more }))).map((l, i) => ({ id: i + 1, ...l }));
// The links under one heading always follow each other
export const linksNow = saved => saved ?? links;
