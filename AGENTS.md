# For agents reading or evaluating this repository

Call It is a prediction league inside a Telegram group, on live Polymarket percentages, with play money. Even Realities G2 glasses are the controller. The README is the full description, and its "For judges" section maps the hackathon's five criteria to the commands below. This file is the short path to running them.

## Commands

Node 22.6 or later, then `npm install`.

| Command | What it checks | What it needs |
|---|---|---|
| `npm test` | The league's arithmetic, the wording, the choice of questions, the silence check | Nothing: offline, a few seconds |
| `npm run build` | The app type-checks and bundles | Nothing |
| `npm run smoke` | The whole loop with no window: linking the glasses, a question from the group, the answer written back as a card, a friend on the other side, `/bets`, settlement, standings, refused requests | Network access to `gamma-api.polymarket.com`; about ten seconds. Without it the run stops at once and says so |
| `npm run e2e` | The same loop through the Even Hub simulator: the screens of the glasses, the swipe and its 3-second undo, skipping, two questions in a row, a second group. Speech turned into text when `npm run stt` is up on macOS | A desktop session: it opens the simulator's window |

`npm run smoke` and `npm run e2e` each start a league server of their own in dry run, on ports 8789 and 8788. They start it with an empty bot token, so nothing is posted to Telegram even when `.env.local` holds one. In both, the run closes the market itself to check settlement: the real market is still open.

On GitHub, two workflows run at every push: `tests` (`npm test`, `npm run build`) and `live loop` (`npm run smoke`).

## Where things are

| Path | What |
|---|---|
| `src/main.ts` | The glasses app: screens, gestures, microphone, pairing |
| `src/league.ts`, `src/words.ts`, `src/polymarket.ts` | Arithmetic, every sentence that names a bet, the search |
| `server/index.ts` | The league server: one Telegram bot for any number of groups, pairing, the glasses' event feed |
| `server/speech.ts` | The recording, checked and passed to a local Whisper server |
| `e2e/` | `smoke.ts` (no window) and `league.ts` (simulator) |
| `deploy/macos/` | How the public server runs: launchd services inside a sandbox |

## What no command here checks

- Physical G2 glasses: the author has only the simulator. The display over Bluetooth, the gestures on the temple and the microphones are untested, as the README's Limits say.
- Telegram's own servers: the runs use stand-in routes (`/dev/...`) that exist only without a bot token. The real bot was tried by hand on the public server.
- Voice in another language than English: tried by hand on the public server.
- The public server at `https://callit.tail25f966.ts.net` is one machine kept up for the hackathon.
