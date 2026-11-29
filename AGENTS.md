# For agents reading or evaluating this repository

Call It is a prediction league inside a Telegram group, on live Polymarket percentages, with play money. Even Realities G2 glasses are the controller. The README is the full description; this file is the short path to checking it.

## Commands

Node 22.6 or later, then `npm install`.

| Command | What it proves | What it needs |
|---|---|---|
| `npm test` | The league's arithmetic, the wording, the choice of questions, the audio checks | Nothing: offline, a few seconds |
| `npm run build` | The app type-checks and bundles | Nothing |
| `npm run smoke` | The whole loop, read and write, with no window: pairing, a question from the group, the wearer's answer written back as a card, a friend on the other side, settlement, standings, closed doors | Network access to `gamma-api.polymarket.com`; about ten seconds |
| `npm run e2e` | The same loop through the Even Hub simulator, checking the screens of the glasses | A desktop session: it opens the simulator's window |

All four start their own league server in dry run. Nothing is posted to Telegram and no token is read: they set `TELEGRAM_BOT_TOKEN` to empty themselves.

## Where things are

| Path | What |
|---|---|
| `src/main.ts` | The glasses app: screens, gestures, microphone, pairing |
| `src/league.ts`, `src/words.ts`, `src/polymarket.ts` | Arithmetic, every sentence that names a bet, the search |
| `server/index.ts` | The league server: one Telegram bot for any number of groups, pairing, the glasses' event feed |
| `server/speech.ts` | The recording, checked and passed to a local Whisper server |
| `e2e/` | `smoke.ts` (no window) and `league.ts` (simulator) |
| `deploy/macos/` | How the public server runs: launchd services inside a sandbox |

## What the repository cannot show you

- Behaviour on physical G2 glasses: the author has only the simulator, and says so in the README's Limits.
- Telegram's own servers: the test runs use stand-in routes (`/dev/...`) that exist only without a bot token.
- The public server at `https://callit.tail25f966.ts.net` is one machine kept up for the hackathon.
