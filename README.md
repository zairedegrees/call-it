<img src="docs/logo.png" width="140" alt="Call It: Polymarket × Telegram">

# Call It

**Your friends talk. You call it.**

[![tests](https://github.com/zairedegrees/call-it/actions/workflows/tests.yml/badge.svg)](https://github.com/zairedegrees/call-it/actions/workflows/tests.yml) [![live loop](https://github.com/zairedegrees/call-it/actions/workflows/smoke.yml/badge.svg)](https://github.com/zairedegrees/call-it/actions/workflows/smoke.yml)

A prediction league inside a Telegram group, played with play money on Polymarket's live percentages. Even Realities G2 glasses are the controller: a friend asks, the wearer answers with one swipe, the group takes sides.

Built for the Heads Up: Even Realities Hackathon (Nov 23–29, 2026). Tracks: 01 Messaging & News (Telegram) and 02 Crypto & DeFi (Polymarket).

**[Watch the demo (1 min 24 s)](https://youtu.be/rRhtBDJCrMI)**

<a href="https://youtu.be/rRhtBDJCrMI"><img src="https://img.youtube.com/vi/rRhtBDJCrMI/maxresdefault.jpg" width="720" alt="The demo video on YouTube"></a>

In the video, the app screens are real captures from the Even Hub simulator, composited over generated footage.

## Try it in a minute

Nothing to clone and no bot to create: one server runs the league for every group.

1. Add [@CallitEven_bot](https://t.me/CallitEven_bot) to a Telegram group. It says what to do next. To try alone, a private chat with the bot works the same way.
2. Open Call It.
   - Without glasses, in the Even Hub simulator:
     ```bash
     npx @evenrealities/evenhub-simulator https://callit.tail25f966.ts.net
     ```
   - On G2, sideload it through dev mode in the Even app by scanning this code, or take the packaged `call-it.ehpk` from the [latest release](https://github.com/zairedegrees/call-it/releases/latest). Neither has been tried on real glasses (see [Limits](#limits)).

     <img src="docs/qr.png" width="160" alt="QR code of the address above">
3. The glasses show a code. Send `/glasses` and that code in the group: they are linked, and stay linked until the wearer sends `/unlink`.

Then anyone in the group sends `/call` and a few words, like `/call arsenal league`.

In the simulator, click in the phone panel first: the arrow keys swipe, Enter taps and Space holds to speak. Typing a few words in the panel replaces the microphone.

The public server is one small machine, kept up for the hackathon. If it does not answer, [run your own](#run-your-own).

## For judges

One command checks the whole loop with no glasses, no Telegram and no window, on live Polymarket percentages. It takes about ten seconds:

```bash
npm install && npm run smoke
```

GitHub runs it at every push: [see its last run](https://github.com/zairedegrees/call-it/actions/workflows/smoke.yml). It needs Polymarket's public API to answer, and says so when it does not.

| Criterion | In Call It | How it is checked |
|---|---|---|
| Usefulness on G2 · 30% | A bold claim made in the group becomes one question in front of the wearer's eyes, answered without taking the phone out | Shown, not measured: the [video](https://youtu.be/rRhtBDJCrMI), [the screens](#on-the-glasses). Nobody has worn it yet |
| Read and write · 25% | Reads live Polymarket percentages and the group's questions. Writes the wearer's answer back to the group with one swipe, for a fixed $10, with a 3-second undo. A hold and a few words find a question by voice | `npm run smoke`: the question read from Polymarket, the answer written back, the settlement. `npm run e2e`, in the simulator: the swipe, the undo, a question found by a few words |
| Technical execution · 20% | One bot for any number of groups, glasses linked by a code, a public server running now. Unit tests, a check with no window, a full run in the simulator | [Try it in a minute](#try-it-in-a-minute) for the public server; `npm test`, `npm run smoke`, `npm run e2e`. Two groups side by side: `npm run e2e` |
| UX for display and voice · 15% | Drawn for 576 × 288: one question, one number, two answers with what each pays. Plain words, no odds or shares. Voice in the wearer's own language | `npm run e2e` reads the screens in the simulator; `src/words.ts` has its own test. Another language than English: tried by hand on the public server |
| Business potential and safety · 10% | Any group can add the bot and play. Play money only, one secret kept on the server, a key per pair of glasses, a sandbox around the public server | `npm run smoke`, its "Doors" part: no key, an answer to a question never offered, another chat. The rest is to read: [Money, keys and privacy](#money-keys-and-privacy), [`deploy/macos/sandbox.sb`](deploy/macos/sandbox.sb), [Limits](#limits) |

How far each check goes:

- **With no window, at every push** (`npm run smoke`): linking the glasses, a question from the group, the answer written back as a card, a friend on the other side, `/bets`, settlement, standings, refused requests. The run closes the market itself to check settlement: the real one is still open.
- **In the Even Hub simulator, on a desktop** (`npm run e2e`): the screens of the glasses, the swipe and its 3-second undo, skipping, two questions in a row, a second group. The words are typed in the simulator's panel in place of the microphone, and a recording is turned into text by the server when the speech engine is up.
- **By hand only**: voice in another language, and the bot on Telegram's own servers, both on the public server.
- **Not at all**: physical G2 glasses. The display over Bluetooth, the gestures on the temple and the microphones are untested.

## How it plays

1. In the group, a friend sends `/call` and a few words, like `/call arsenal league`. The bot answers with up to three open Polymarket questions as buttons.
2. The friend taps one. It appears on the wearer's glasses: the question, and what Polymarket says ("Polymarket says 74%").
3. The wearer swipes up for Yes or down for No. Each answer shows what it would pay ("+$62 if it happens"), and the swipe puts $10 of play money on it at Polymarket's price of the moment. A tap within 3 seconds undoes it.
4. The bot turns the message into a card. Everyone in the group can answer Yes or No with one button, for the same $10, or open "Details" for the market's own numbers.
5. `/league` shows the standings, and `/bets` what you have open and the play money you have left. Open positions are valued at the current price, and a question settles when its market closes.

The wearer can also start a question without the phone: hold the temple, say a few words, pick one of the three questions found. On the public server the words can be said in another language: they are searched in English.

## In the group

| Command | Who | What it does |
|---|---|---|
| `/call` and a few words | anyone | offers up to three live Polymarket questions |
| `/league` | anyone | the standings, at the current prices |
| `/bets` | anyone | your open bets and the play money you have left |
| `/glasses` and a code | the wearer | links the glasses that show this code to the chat |
| `/unlink` | the wearer | takes the glasses out of the chat |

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

<img src="docs/screens.png" width="760" alt="Four screens of the glasses: a question, the questions found by voice, a won bet, the standings">

Captured from the Even Hub simulator: a question from the group, the questions found by voice, a bet that was won, the standings.

## Run your own

The same code runs on your machine, with your own bot or with none. Requires Node 22.6 or later.

```bash
npm install
npm run server     # league server and Telegram bot, port 8787
npm run dev        # the glasses app, port 5173
npm run simulate   # Even Hub simulator on the app
```

Without a Telegram token the server starts in dry run: it prints what it would send and posts nothing. You can play the whole loop from a terminal, through `/dev/` routes that exist only in dry run:

```bash
# link the glasses: the code is the one they show
curl -s localhost:8787/dev/glasses -H 'content-type: application/json' -d '{"code":"<code on the glasses>"}'
# a friend calls a question, then picks the first one offered
curl -s localhost:8787/dev/call -H 'content-type: application/json' -d '{"from":"Maya","words":"bitcoin"}'
curl -s localhost:8787/dev/pick -H 'content-type: application/json' -d '{"from":"Maya","marketId":"<id from the list>","messageId":1}'
# swipe in the simulator, then a friend takes the other side
curl -s localhost:8787/dev/counter -H 'content-type: application/json' -d '{"callId":1,"player":"leo","name":"Leo","side":"NO"}'
```

The league server listens on this machine only. To reach it from a phone on the same network, start it with `LEAGUE_HOST=0.0.0.0` and give the app its address in `VITE_LEAGUE_URL`.

### With a real Telegram group

1. Create a bot with [@BotFather](https://t.me/BotFather) and put its token in `.env.local`, which git ignores:
   ```
   TELEGRAM_BOT_TOKEN=123456:your-token
   ```
2. Restart `npm run server` and add the bot to your group.
3. The person wearing the glasses sends `/glasses` and the code they show.
4. Anyone sends `/call` and a few words.

One server holds any number of groups, each with its own league and its own pair of glasses.

### Voice (optional)

Speech-to-text runs next to the league server with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), no account and no key.

```bash
brew install whisper-cpp
mkdir -p .data/stt
curl -L -o .data/stt/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
npm run stt        # whisper-server, port 8178
```

To be understood in other languages, use a full model instead of the turbo one (`ggml-large-v3-q5_0.bin`, same address) and start the league server with `STT_TRANSLATE=1`: Whisper then gives the words in English, which is what Polymarket's questions are written in. The public server runs this way.

### Tests

```bash
npm test        # the league's arithmetic, the wording, the choice of questions, the silence check
npm run smoke   # the whole loop with no window: a dry-run server, the glasses and the group played by the run itself
npm run e2e     # the same loop through the simulator, checking the screens: it opens the simulator's window
```

`npm run e2e` starts its own league server in dry run on port 8788, so nothing is posted to Telegram: it checks the screens of the glasses and the exact messages and buttons the bot would send. The speech check runs when `npm run stt` is up.

## How it is built

| File | Role |
|---|---|
| `src/main.ts` | The glasses app and its phone panel: screens, gestures, microphone. |
| `src/league.ts` | The league's arithmetic: positions, standings, settlement. |
| `src/words.ts` | Every sentence that names a bet, on the glasses and in Telegram. |
| `src/polymarket.ts` | Search on Polymarket's public API and the choice of three questions. |
| `server/index.ts` | Telegram bot (long polling) for any number of groups, pairing of the glasses, their event stream, the leagues in `.data/league.json`. |
| `server/speech.ts` | Rewrites the recording's header, drops a silent one, passes the rest to the whisper-server beside it. |
| `e2e/` | The whole loop on a stack of its own: `smoke.ts` with no window, `league.ts` through the simulator. |
| `deploy/macos/` | How the public server runs: two launchd services inside a sandbox. |
| `video/` | The demo film, edited in code with Remotion. |
| `docs/` | The images of this page, and reading notes on the SDK. |

The glasses app talks only to the league server. The server talks to Telegram, to Polymarket's public read-only API and to the local speech-to-text engine.

## Money, keys and privacy

- Play money only. Nothing is bought, no wallet is connected, no funds are held. Percentages are real and read from Polymarket's public API. This is a game, not financial advice.
- The only secret in the code's hands is the Telegram bot token. It stays on the server (in `.env.local` when you run your own) and never reaches the app.
- Each pair of glasses makes a random key and keeps it. The server answers nothing without it, and a key only acts in the group it was linked to with `/glasses`.
- With Telegram's privacy mode, which is the default and how @CallitEven_bot runs, the bot receives commands and button presses, not the group's conversation. The code acts on nothing else. The server keeps first names, Telegram user ids and positions in `.data/league.json`.
- A link ends with `/unlink`, when the bot is removed from the chat, or when the wearer leaves it.
- The microphone is open only while the wearer holds. The recording goes to the league server, is transcribed on that machine by an open model and is not stored. No third-party speech or AI service is called.
- On the public server, both programs run in a macOS sandbox ([`deploy/macos/sandbox.sb`](deploy/macos/sandbox.sb)): they cannot read the owner's home outside their own folder, write anywhere but `.data`, ask the keychain, or read the bot token from the disk.

## Limits

- Developed and tested in the Even Hub simulator only. It has not run on physical G2 glasses: the speed of the drawn screens over Bluetooth and the loudness check on G2 microphones are untested.
- One wearer per group: a member who links their own glasses takes the wearer's place. All leagues are in one JSON file on one machine: enough for a hackathon, not for thousands of groups.
- `npm run pack` builds `call-it.ehpk`, which talks to the public server. For another server, set `VITE_LEAGUE_URL` at build time and put that origin in the `network` permission of `app.json`.
- Once Call It is closed on the glasses, nothing reaches them: the bot then says so in the group and keeps the list of questions.
- The three questions offered are ranked by shared words and trading volume. When the right one is not among them, the words have to be said again.
- The wearer can answer the same question twice, as two cards.

## Feature requests

For the APIs this app is built on: what was missing, and what we did instead.

1. **Even Hub: a full-width image container.** An image container tops out at 288 × 144, so our 576 × 200 screen is four tiles and four `updateImageRawData` calls per change. Ask: one container up to the full display, or one call that updates several tiles together.
2. **Even Hub: an alert while the app is closed.** A question from the group only reaches the glasses while Call It is open; otherwise the bot can only say so in the chat. Ask: a way for a plugin to raise a short, glanceable alert from the background.
3. **Even Hub simulator: a run that needs no person.** It records from a real input device, so an automated run cannot cover a voice flow (a `long_press` opens the developer's microphone), and in 0.9.5 the page's timers stop when the window is hidden. Ask: a flag that plays a WAV file as the microphone, and timers that keep running under `--automation-port`.
4. **Telegram Bot API: an edit that can notify.** When a bet settles, the card is edited, and an edited message rings nobody's phone. We send a second message under the card for that alone. Ask: an option on `editMessageText` to notify the chat.
5. **Polymarket: the winner as a field.** A closed market does not say which outcome won: we read it from the final `outcomePrices`. Ask: an explicit winning outcome on resolved markets in the Gamma API.

## State before Nov 23

Heads Up hackathon rule: say in the README what existed before Nov 23. As of 2026-11-21 this repository contained no app feature, only:

- **Official template**: [`even-realities/evenhub-templates`](https://github.com/even-realities/evenhub-templates), folder `minimal/`, commit `8cb0135` (MIT). Files: `index.html`, `src/main.ts`, `app.json`, `package.json`, `tsconfig.json`, `vite.config.ts` and the template's README. Imported unmodified in the first commit.
- **Dependency bump** (second commit, no code change): SDK `0.0.10` → `0.0.16`, CLI `0.1.x` → `0.2.0`, simulator `0.7.x` → `0.9.5` in `package.json`; `min_sdk_version` aligned and `min_app_version` dropped in `app.json`.
- **Config**: `.gitignore`, and `package-lock.json` generated by `npm install`.
- **Notes**: `docs/NOTES-SDK.md` (then at the root), reading notes in French taken from the official Even Hub docs.

Everything else was built during the hackathon (Nov 23–29, 2026).

## Licence

MIT, see [LICENSE](LICENSE). Call It is an independent project: it is not affiliated with Polymarket, Telegram or Even Realities, whose names and marks belong to them.
