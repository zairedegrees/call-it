# Call It

A prediction league inside a Telegram group, played with play money on Polymarket's live percentages. Even Realities G2 glasses are the controller: a friend asks, the wearer answers with one swipe, the group takes sides.

Built for the Heads Up: Even Realities Hackathon (Nov 23–29, 2026). Tracks: 01 Messaging & News (Telegram) and 02 Crypto & DeFi (Polymarket).

## How it plays

1. In the group, a friend sends `/call` and a few words, like `/call arsenal league`. The bot answers with up to three open Polymarket questions as buttons.
2. The friend taps one. It appears on the wearer's glasses: the question, and what Polymarket says ("Polymarket says 74%").
3. The wearer swipes up for Yes or down for No. Each answer shows what it would pay ("+$62 if it happens"), and the swipe puts $10 of play money on it at Polymarket's price of the moment. A tap within 3 seconds undoes it.
4. The bot turns the message into a card. Everyone in the group can answer Yes or No with one button, for the same $10, or open "Details" for the market's own numbers.
5. `/league` shows the standings. Open positions are valued at the current price, and a question settles when its market closes.

The wearer can also start a question without the phone: hold the temple, say a few words, pick one of the three questions found.

## On the glasses

| Screen | Gesture | What it does |
|---|---|---|
| Question | swipe up / swipe down | Yes / No, $10 of play money |
| Question | tap | skip |
| Answer on its way | tap | undo (3 seconds) |
| List of questions | swipe, then tap | choose, then open |
| Standings | hold, speak, release | find a question by voice |
| Anywhere | double tap | leave |

The screen is drawn for a 576 × 288 monochrome display: one question, one number, two answers with what each pays.

## Run it

Requires Node 22.6 or later.

```bash
npm install
npm run server     # league server and Telegram bot, port 8787
npm run dev        # the glasses app, port 5173
npm run simulate   # Even Hub simulator on the app
```

Without a Telegram token the server starts in dry run: it prints what it would send and posts nothing. You can play the whole loop from a terminal, through `/dev/` routes that exist only in dry run:

```bash
# a friend calls a question, then picks the first one offered
curl -s localhost:8787/dev/call -H 'content-type: application/json' -d '{"from":"Maya","words":"bitcoin"}'
curl -s localhost:8787/dev/pick -H 'content-type: application/json' -d '{"from":"Maya","marketId":"<id from the list>","messageId":1}'
# swipe in the simulator, then a friend takes the other side
curl -s localhost:8787/dev/counter -H 'content-type: application/json' -d '{"callId":1,"player":"leo","name":"Leo","side":"NO"}'
```

In the phone panel of the simulator, the arrow keys swipe, Enter taps and Space holds. Typing a few words in the panel replaces the microphone.

The league server listens on this machine only. To reach it from a phone on the same network, start it with `LEAGUE_HOST=0.0.0.0` and give the app its address in `VITE_LEAGUE_URL`.

### With a real Telegram group

1. Create a bot with [@BotFather](https://t.me/BotFather) and put its token in `.env.local`, which git ignores:
   ```
   TELEGRAM_BOT_TOKEN=123456:your-token
   ```
2. Add the bot to your group and restart `npm run server`.
3. The person wearing the glasses sends `/glasses` in the group. The first `/glasses` links the server to that group, and the bot ignores every other chat from then on.
4. Anyone sends `/call` and a few words.

### Voice (optional)

Speech-to-text runs on your own machine with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), no account and no key.

```bash
brew install whisper-cpp
mkdir -p .data/stt
curl -L -o .data/stt/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
npm run stt        # whisper-server, port 8178
```

### Tests

```bash
npm test       # the league's arithmetic, the wording, the choice of questions, the silence check
npm run e2e    # the whole loop on a stack of its own: dry-run server, app and simulator, live Polymarket data
```

`npm run e2e` starts its own league server in dry run on port 8788, so nothing is posted to Telegram: it checks the screens of the glasses and the exact messages and buttons the bot would send. The speech check runs when `npm run stt` is up.

## How it is built

| File | Role |
|---|---|
| `src/main.ts` | The glasses app and its phone panel: screens, gestures, microphone. |
| `src/league.ts` | The league's arithmetic: positions, standings, settlement. |
| `src/words.ts` | Every sentence that names a bet, on the glasses and in Telegram. |
| `src/polymarket.ts` | Search on Polymarket's public API and the choice of three questions. |
| `server/index.ts` | Telegram bot (long polling), event stream to the glasses, league state in `.data/league.json`. |
| `server/speech.ts` | Drops a silent recording, passes the rest to the local whisper-server. |

The glasses app talks only to the league server. The server talks to Telegram, to Polymarket's public read-only API and to the local speech-to-text engine.

## Money, keys and privacy

- Play money only. Nothing is bought, no wallet is connected, no funds are held. Percentages are real and read from Polymarket's public API. This is a game, not financial advice.
- The only secret is the Telegram bot token. It stays on the server in `.env.local` and never reaches the app.
- The bot acts on its own commands and button presses. It keeps first names, Telegram user ids and positions in `.data/league.json` on the machine that runs the server.
- The microphone is open only while the wearer holds. The recording goes to the league server, is transcribed on that machine and is not stored.

## Limits

- Developed and tested in the Even Hub simulator only. It has not run on physical G2 glasses: the speed of the drawn screens over Bluetooth and the loudness check on G2 microphones are untested.
- One wearer and one group per server, state in a JSON file, no hosted server. `npm run pack` builds `call-it.ehpk`, but that package looks for the league server on `localhost`: on real glasses it needs `VITE_LEAGUE_URL` set to a public server at build time, and that origin in the `network` permission of `app.json`.
- The three questions offered are ranked by shared words and trading volume. When the right one is not among them, the words have to be said again.
- The wearer can answer the same question twice, as two cards.

## State before Nov 23

Heads Up hackathon rule: say in the README what existed before Nov 23. As of 2026-11-21 this repository contained no app feature, only:

- **Official template**: [`even-realities/evenhub-templates`](https://github.com/even-realities/evenhub-templates), folder `minimal/`, commit `8cb0135` (MIT). Files: `index.html`, `src/main.ts`, `app.json`, `package.json`, `tsconfig.json`, `vite.config.ts` and the template's README. Imported unmodified in the first commit.
- **Dependency bump** (second commit, no code change): SDK `0.0.10` → `0.0.16`, CLI `0.1.x` → `0.2.0`, simulator `0.7.x` → `0.9.5` in `package.json`; `min_sdk_version` aligned and `min_app_version` dropped in `app.json`.
- **Config**: `.gitignore`, and `package-lock.json` generated by `npm install`.
- **Notes**: `NOTES-SDK.md`, reading notes taken from the official Even Hub docs.

Everything else was built during the hackathon (Nov 23–29, 2026).
