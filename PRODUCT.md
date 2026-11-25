# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **The wearer**: someone wearing Even Realities G2 glasses who belongs to a Telegram group of friends. Two situations carry equal weight (confirmed 2026-11-24):
  - away from the group, busy with something else, while the group writes in Telegram and a claim lands on the glasses;
  - with the friends in person, when someone says a claim out loud and the wearer holds the temple to capture it.
- **Their job**: put a price on a claim. See what Polymarket says, state their own probability, take a paper position, let the group answer.
- **The group**: the other members of the Telegram group, without glasses. They read the card the bot posts, take the other side or back the wearer with one button, and follow the league.
- **Two levels of fluency, both required** (confirmed 2026-11-24): a power-user mode for people fluent in Polymarket (prices in cents, shares) and a user mode in plain language with no betting jargon.

## Product Purpose

A prediction league inside a Telegram group, played on real Polymarket odds with paper money. The glasses are the controller.

It is being built as a submission to the "Heads Up: Even Realities Hackathon" (DoraHacks), due 2026-11-29 20:59 Paris time. Success for now means that submission. What the project becomes after the hackathon is not decided.

## Positioning

The wearer answers a claim with a number: their own probability, set by gesture. The stake follows from the gap between that number and the market, and the group answers on the card in Telegram.

A scan of the 54 competing builds on 2026-11-24 found none that takes the wearer's probability as input, none with social or multiplayer prediction, and none that brings Polymarket into a Telegram group. Thirteen builds show Polymarket on G2; one already does voice to market to solo paper bet.

## Operating Context

- **Glasses**: a 576 x 288 monochrome green display in the wearer's field of view. Input is tap, swipe up or down, hold and release, and double tap to leave. No keyboard. A microphone is available. Each gesture means one thing on every screen: a tap moves on or closes, a swipe sets the number, a hold acts (listen, place the bet). A tap never spends.
- **Phone**: the Even app hosts the web page; its panel mirrors the glasses and lets the wearer type a claim.
- **Telegram**: a bot in the group posts one card per call with two buttons, and answers `/glasses`, `/league` and `/call`.
- **Polymarket**: public read-only API for search and prices.
- **Simulator only**: development and the demo run in the Even Hub simulator. No physical G2 and no R1 ring are on hand.
- **Hackathon**: tracks 01 Messaging & News and 02 Crypto & DeFi, and the Best Telegram prize. Judging weights as read on 2026-11-24: usefulness on G2 30 %, read and write 25 %, technical execution 20 %, UX for display and voice 15 %, business potential and safety 10 %. The demo video is at most 3 minutes; Demo Day is 2026-12-03.

## Capabilities and Constraints

Working today:

- a claim arrives from the group, is typed on the phone, or is said out loud (hold, speak, release): the league server passes the recording to a local whisper-server;
- a Polymarket market is found from the claim and shown as a gauge, market against wearer. A small language model on the server's machine (Ollama, gemma3:4b) names what the claim means, picks among the candidates and can answer that none fits; without it, the claim's key words alone are used;
- the wearer moves their probability and takes a paper bet sized from the gap;
- the bot posts the card; group members join either side;
- standings are marked to market, and calls settle when the market closes;
- two vocabularies on the same screens: user is the default, pro is switched on from the phone panel or the glasses' own menu and is remembered;
- the Telegram card stays in plain words for everyone, and its Details button shows the market numbers and their own position to whoever presses it.

Rules that bind all future work:

- Paper trading and read-only data only. Never hold user funds, never give financial advice, never commit API keys (hackathon rules).
- No third-party API key beyond the Telegram bot's own token (decided 2026-11-25): speech-to-text (whisper-server) and market matching (Ollama) run on the machine that runs the server.
- Respect the privacy of the people whose messages are shown.
- Interface copy is currently in English.

Terms in use: claim, call, league, "Polymarket says", "you say". In user mode a bet is said as "$32 against Arsenal, $87 profit if it doesn't happen" or "$32 for Arsenal, $11 profit if it happens" ("it" when the market's title has no short item of its own): never YES / NO, "odds", "to win" or "becomes", which first-time readers stumbled on. While a bet is on offer the glasses say what it is a bet on, "$30 says Polymarket is too high" (chosen 2026-11-25): next to "You 64%", "$30 against Arsenal" read as betting against one's own view. Pro mode keeps YES / NO, cents and shares. The money is "play money" in user mode and "paper" in pro mode; "paper money" alone reads as banknotes to people who have never traded.

Not decided or not working yet:

- The product name. `app.json` still carries the template name.
- The glasses' menu on real G2: Even's docs say a tap followed by a long press opens it, which could collide with a tap then a hold to bet. Untested on hardware.
- Market matching still puts a wrong market first more than one time in three, most often a neighbour of the right one (another deadline, threshold or round of the same event), and 4 of 10 claims that have no market still got one.
- Speech-to-text has only been fed a synthetic voice and one short recording in the simulator. A silent hold is caught by a loudness check whose thresholds are untuned for G2 microphones.
- Where the league server is hosted for a packaged build.
- Whether the drawn glasses screens are fast enough over Bluetooth on real G2.

## Evidence on Hand

- A working build in the simulator: `src/` for the glasses and phone, `server/` for the Telegram bot and the league.
- Blind-read tests of the glasses screens by a reader with no context (2026-11-24): every fact was read correctly; the market screen scored 2 to 3 out of 5 for glanceability.
- The competitor scan above. Its full report is not stored in the repo.
- Market matching, measured 2026-11-25 against live Polymarket search, on claims written by readers who had not seen the matcher (right market first / a wrong one first / nothing offered). With the local model: 26 / 14 / 0 on the 40 claims the key-word rules were tuned on, 24 / 16 / 0 on 40 further claims, 27 / 12 / 1 on the first 40 spoken by a synthetic voice and transcribed, and 0 / 4 / 6 on 10 claims that have no market; about 2 s per claim. By key words alone: 20 / 3 / 17, 10 / 6 / 24, 19 / 8 / 13 and 0 / 0 / 10. Before this work: 13 right on the first set, 6 on the second, and something was always offered. The sets age: a claim about tonight's game has no market tomorrow.
- A sweep of studies and vendor guidelines on display glasses (2026-11-24, 68 findings, each source reopened by a second reader). What it supports: a straight gauge to compare two values, text of at least 0.6 degrees, content low and centred, few elements per screen, swipes far more reliable than taps while walking. It found no study of a monochrome green HUD, of glance duration on such glasses, or of how a payout should be worded.

Absent, and not to be invented: testing on physical glasses, real users, testimonials, usage numbers, any real-money result.

## Product Principles

1. **The wearer's number is the input.** Every flow leads to stating a probability, not to picking from a menu.
2. **The group is the game.** A position only counts once the group can see it and answer it.
3. **Two situations, one set of screens.** Each glasses screen has to work in a glance of a few seconds while doing something else, and in the middle of a live conversation.
4. **Two fluencies.** Nothing the plain-language user needs may depend on betting jargon; the power user can still get prices and shares.
5. **Paper, said plainly.** Real odds with their source named, and never a hint that the money is real.
