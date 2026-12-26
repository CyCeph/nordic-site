# Nordic Catch

The osu!catch leaderboard for Norway, Sweden, Finland, Denmark, Iceland, the Faroe Islands, Greenland and Åland, and for Svalbard and Bouvet Island once someone there plays osu!catch.

Run it locally with `npm run dev` (Node 22, nothing to install), then open http://localhost:4173. It reads your settings from `.env`; copy `.env.example` to start one.

## Going live

1. **osu! key.** One of you opens osu! → Settings → OAuth → New OAuth Application.
   Callback URL: `https://YOUR-SITE/api/callback`. You get a client ID and a secret.
2. **Hosting.** Put this folder in a GitHub repo and import it in Vercel. Set these environment variables there:

   | Name | Value |
   |---|---|
   | `OSU_CLIENT_ID`, `OSU_CLIENT_SECRET` | from step 1 |
   | `SESSION_SECRET` | 32 or more random characters |
   | `SITE_URL` | `https://YOUR-SITE` |
   | `INVITES` | `{"NO":"https://discord.gg/…","SE":"https://discord.gg/…"}` (leave out countries without a server; `"NORDIC"` is the osu!catch nordic server, shown first) |

3. **Fresh data.** Add `OSU_CLIENT_ID` and `OSU_CLIENT_SECRET` as repository secrets on GitHub too.
   The "Refresh osu! data" action then updates the leaderboard, and Vercel publishes it. It is set to run four times a day, but GitHub often starts it hours late and skips one, so count on about three.

Never put the secret or the invite links in the code.

## Changing things

- **Admin page** (`#/admin`, linked in the header for admins): a notice on every page and how the site is doing, roles (admin, event organizer, moderator), swapping a weekly map, the speedmapping round, tournaments coming up, and Discord invites. The owner is `owners` in `site/events.js`; only the owner can add or remove admins. Moderators see the page too, without roles and Discord invites. The server reads roles from nordic-events on every request, so a change counts at once. Invites saved here win over the `INVITES` setting. The data refresh reads `/api/site` so passes on a swapped map count.
- **Speedmapping:** admins and event organizers run the round under “Manage round” on the Events page. Nordic players and people who mapped in an earlier round join there by themselves. Anyone else can ask to join, and organizers and moderators let them in or say no under “Manage round”; that counts for that round only. Only those who take part can suggest a song and vote. The site shows only the counts, never who voted for what. A new round starts with everything closed. In order:
  1. Set the date and open sign-ups and song suggestions. Organizers can add any number of songs, also while suggestions are closed.
  2. Close suggestions and open voting. Both can be open at once too.
  3. Fill in the winning song, which closes both, and paste the link to the starter file when mapping starts.
  4. When the set is on osu!, paste its link under “Finish the round”, check who mapped each difficulty and finish. The round moves to Earlier rounds and the next one opens by itself. “Reopen” takes that back.

  Rounds 1 to 4 are in `site/events.js`. Later ones are in the `settings` table of nordic-events, under `finished:5` and so on, so there is nothing to edit or deploy.
- **World Cup results:** add each new osu!catch World Cup to `worldCups` in `site/world-cups.js`, and any new names to `cupNames`.
- **Tournament history:** add finished tournaments to `tournamentsPast` in `site/events.js`. If it was on wyBin, also run `node tools/cups.mjs` once and commit `site/data/cups.json`: that saves its mappools and results for the cup page (`#/cup/…`). Wesley, who runs wyBin, said yes to this in December 2026 as long as each tournament is fetched once and kept here, so leave it out of the data refresh. `npm test` says so if one is missing.
- **Nordics in other tournaments:** `site/data/entries.json` has every other osu!catch tournament on wyBin up to 25 December 2026, with the Nordic players in it. It was looked up once, with Wesley's permission for that one time, so ask him before doing it again. Add newer ones to the top of `list` by hand. `signedUpOnly` marks someone who signed up for a team tournament but was never on a team; the page leaves them out. `place` (1 to 3) is a podium, taken from wyBin’s podium or its last matches. Fruit Loops is battle royale, so its placings are only in the osu! lobbies: no Nordic player made the top 3 in 4 or 5. Unknown: Fruit Loops 3 and The Bangers Tournament, which have no final results on wyBin. `cancelled` keeps a tournament off the page, like 4 Digit Catch World Cup 2025.
- **Tournaments to join:** on the 1st and 15th, `.github/workflows/signups.yml` asks wyBin which osu!catch tournaments are coming up and saves the ones that still take sign-ups in `site/data/signups.json`. One with a Nordic country on its country list shows up under Events → Tournaments by itself, with a link to sign up on wyBin. Many hosts don't fill in that list, so the others wait on the Admin page, under Events, until an admin or moderator picks Show or Hide. Each one shows where it stands (sign-ups open, closed, ongoing, ended) and goes away by itself about ten days after its last stage starts. Keep it at twice a month, to go easy on wyBin.
- **Top players by vote:** admins open and close the yearly vote under “Manage the vote” on that tab (`api/ballot.js`). Anyone signed in ranks up to 10 Nordic players: 1st gives 10 points, 10th gives 1. They can also name a player for each specialty (`specialists` in `site/events.js`), where the most votes win. From the 2027 vote on, players without a single osu!catch play that year can't be picked: the data update saves everyone's play count at New Year (`site/data/year-starts.json`) and lists who hasn't played since (`site/data/idle.json`). Results stay hidden, also from admins, until it closes. After that only admins see them, for the results video, until one of them presses “Show the results to everyone”. Opening the vote again hides them again. A notice that links to the vote goes away by itself when it closes. Admins can see who has voted on the Admin page, under Events, but nobody can see on the website who voted for whom. The votes from the osu! forums are in `topLists` in `site/events.js`; the comment there says how they were counted.
- **Colours:** the variables at the top of `site/style.css`.
- **Pages and text:** `site/app.js`, one entry per page under `pages`.

## Good to know

- Feed shows CatchLog's live top plays and milestones when TURSO_URL and TURSO_READ_TOKEN are set (a read-only token for the Turso database nordic-catch, tables in db/schema.sql). Without them it shows the site's own data. If Turso is down it does too, and says that some of the Feed didn't load. A play says "improved their score" when CatchLog has an earlier one by the same player on the same map from the last 30 days.
- Feed's filters live in the address, like #/feed?show=nordic&pp=500&country=NO, and the ones someone picks are remembered in the browser. A link with filters doesn't change what's remembered. Global and Nordic #1s come from data/firsts.json, made by tools/update.mjs. Admins choose what the Feed shows on the Admin page.
- Each full data refresh also saves one row per player per day to the table daily_stats in nordic-catch (pp, ranks, plays, hours played), for a year summary. It needs the GitHub secret TURSO_WRITE_TOKEN, a write token kept apart from the website's read-only one. Without it the refresh works as before. The country card on the home page reads these rows through `/api/live` to show who gained most pp in the last 30 days (or since the player’s first saved day until there are 30). The rows for 2026-12-01 come from osu!’s December data dump, top 10,000 players only; our own start on 2026-12-20.
- The completion section on Challenges reads `site/data/completion.json`, built by `tools/completion.mjs` after each refresh. It matches osu!'s monthly data dump (the `nordic_clears` table in Turso, filled by the farm list) against the farm list's ranked map list, and only recounts when a new dump is in. Converts come from `nordic_convert_totals`, already counted by the farm list. Between dumps each refresh still checks the osu! leaderboards of the maps left and updates their play counts. `site/data/clears.json`, made with each new dump, has every ranked map and which countries cleared it; it only loads when someone picks a country. Converts work the same way with one file per year, `site/data/converts/`, from the `nordic_convert_sets` table; until the farm list has saved that for a dump, their years can't be picked. The list's country, year and sorting are in the address (`#/challenges?country=NO&year=2022&sort=popular`).
- The home page map uses outlines from [Natural Earth](https://www.naturalearthdata.com/) (public domain), built into `site/data/nordic-map.json` by `tools/make-map.py`.

- Farm picks (profiles) and "Which mods farm best" (map pages) come live from CyCeph's farm list, https://track.cyceph.xyz/api. If that site is down, those two boxes say so and link to it; the rest works.

- The leaderboard holds the top 1,000 per country. It can also be sorted by pp gained (from `/api/live`, top 50 per country), best play and global #1s (players whose top plays we collect), ranked score (top 50 per country) and play count. Top plays are collected for the top 100 per country, and for Nordic players who sign in, whatever their rank.
- `site/data/nordic.json` is loaded on every visit, so it only holds the top 50 and the top plays of the top 25. The other players are in `players.json` and their top plays in `plays.json`, loaded by the pages that need them (`need()` in `site/app.js`).
- Signing in saves a Nordic player's osu! id, name and country in the `members` table of nordic-events (`api/members.js`). Players from other countries are saved in `guests` with their osu! id, name and country, only to see who uses the site. The Admin page shows the totals per country. Nordic players can take their plays off again on their profile. The refresh asks the site for that list, signed with `OSU_CLIENT_SECRET`, so GitHub and Vercel need the same osu! key.
- `STARS_PER_RUN` limits how many star ratings with mods a refresh looks up for `plays.json` (400 by default); the rest follows in later runs.
- Players osu! stops ranking for inactivity stay on our list with their last pp, marked "inactive", as long as that pp is enough for the top 1,000 of their country. The same goes for the ranked score list and its top 50. Ash Ketchum (`ALWAYS` in `tools/update.mjs`, `APART` in `site/app.js`) always stays, with his heart, also if the account is ever removed, and keeps his global #1s as they were on 23 December 2026. Accounts that are removed, or move out of the Nordics, are dropped.
- Only passes set during the week count (Monday to Sunday, UTC), also for someone who passed the map before. The Challenges page lists the earlier weeks in `weekly.json`, up to a year back, but not the ones nobody passed a map in.
- The weekly maps are ranked by pp, and by who got it first when that's equal (`byPp` in `site/events.js`). Passes are read from osu!'s recent plays, which only go back 24 hours, so the refresh has to keep running. They count for the top 25 in each country and for Nordic players who signed in and haven't taken their plays off.
- Any osu! account can sign in and see the invites, not only Nordic ones. Signed out, the page only says which places have a server.
- `npm test` runs the tests in `test/`: signing in, the Admin page, speedmapping rounds, the yearly vote, feedback, and the data refresh. They need no keys and never touch the real databases.
- Star ratings next to a play include its mods (DT, HR, EZ, HT). The refresh asks osu! for each map and mod combination once and keeps the answer in `nordic.json` under `stars`; `site/mods.js` names the combinations. The feed's newly ranked maps come from the same refresh (`ranked`).
- Song voting (`api/event.js`) keeps suggestions and votes in its own Turso database, nordic-events (tables in `db/events.sql`). The host needs `EVENTS_URL` and `EVENTS_TOKEN`, a token that can write to that database only. Without them the page says sign-ups open soon. To try it locally: `node test/turso.mjs 4180`, then start the site with `EVENTS_URL=http://127.0.0.1:4180` and any `EVENTS_TOKEN`.
- After each data refresh, `tools/discord.mjs` can post in two Discord channels. The GitHub secret `DISCORD_WEBHOOK` turns on the new weekly maps on Mondays and a reminder in the last three days before the yearly vote closes, never its results, since those come out in a video. `DISCORD_WEBHOOK_RANKED` turns on newly ranked maps, from the first refresh after you add it. Get each address in Discord: the channel's settings, Integrations, Webhooks, New Webhook, Copy Webhook URL. Anyone with it can post there, so keep it out of the code. Nobody is pinged, and nothing goes out at night. A weekly map swapped after Monday's post isn't changed in Discord. Without the secrets, `node tools/discord.mjs` prints what it would post now.
- The Feedback page (`api/feedback.js`) sends messages to the owner as a Discord DM. It shows up once the host has all four of `EVENTS_URL`, `EVENTS_TOKEN`, `DISCORD_BOT_TOKEN` and `FEEDBACK_TO`:
  1. On <https://discord.com/developers/applications>, make a new application just for this. On its Bot page, press Reset Token and copy the token. It needs no permissions or intents.
  2. On its Installation page, under Default Install Settings, add the `bot` scope to Guild Install and save; without it the link adds only an app, not the bot. Then open the install link and pick Add to Server, for a server you are in, such as a private one. A bot can only DM people it shares a server with.
  3. In that server's privacy settings, allow direct messages.
  4. In Discord's settings, turn on Developer Mode, right-click your own name and pick Copy User ID.
  5. On the host, set `DISCORD_BOT_TOKEN` to the token and `FEEDBACK_TO` to the id, then redeploy.

  Each person can send 3 messages in 24 hours, and everyone together 50 (`LIMIT` and `LIMIT_ALL`), so nobody can flood your DMs. Admins can block someone on the Admin page. The messages themselves are not saved. If one doesn't arrive, the host's log has Discord's error code; 50007 means your privacy settings block the bot.
