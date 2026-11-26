# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **The wearer**: someone wearing Even Realities G2 glasses who belongs to a Telegram group of friends. Two situations carry equal weight (confirmed 2026-11-24):
  - away from the group, busy with something else, while a friend asks a question in Telegram and it lands on the glasses;
  - with the friends in person, when someone says something bold and the wearer holds the temple, says a few words and picks the question.
- **Their job**: answer a question with one gesture. See what Polymarket says, answer yes or no, let the group answer.
- **The group**: the other members of the Telegram group, without glasses. They ask questions with `/call`, read the card the bot posts, answer yes or no with one button, and follow the league.
- **One vocabulary, in plain words** (decided 2026-11-25, replacing the two modes asked for on 2026-11-24). Whoever wants the market's own numbers gets them behind the card's Details button.

## Product Purpose

Call It (named 2026-11-26): a prediction league inside a Telegram group, played on real Polymarket odds with play money. The glasses are the controller.

It is being built as a submission to the "Heads Up: Even Realities Hackathon" (DoraHacks), due 2026-11-29 20:59 Paris time. Success for now means that submission. What the project becomes after the hackathon is not decided.

## Positioning

A friend asks, the glasses answer in one swipe, and the group takes sides on the card in Telegram.

A scan of the 113 competing builds on 2026-11-26 (111 readable, by their descriptions plus six READMEs) found none with social or multiplayer prediction and none where a Telegram group bets. Twenty-three show a prediction market on G2, all single-player; one already does voice to market to solo paper bet. Outside the hackathon, the nearest idea is Oddsey, a play-money league on Polymarket odds in iMessage, without glasses; Telegram bots with group leaderboards exist for real money on other markets. The Even Hub catalogue, searched the same day (288 apps seen through its search, which returns six results per query): no result for "polymarket" or "prediction market"; about a dozen crypto and stock tickers, two casino odds aids, seven Telegram clients for reading and sending messages, and no game played by a group.

## Operating Context

- **Glasses**: a 576 x 288 monochrome green display in the wearer's field of view. Input is tap, swipe up or down, hold and release, and double tap to leave. No keyboard. A microphone is available. On a question, a swipe answers and bets (up: yes, down: no, each shown with what it pays) and a tap skips; the answer waits 3 seconds for a tap that undoes it. In a list, a swipe chooses and a tap opens. A hold listens.
- **Phone**: the Even app hosts the web page; its panel mirrors the glasses and lets the wearer type the few words instead of saying them.
- **Telegram**: a bot in the group. `/call` and a few words gets up to three Polymarket questions as buttons; a tap on one sends it to the glasses; the wearer's answer turns that message into the card, with buttons Yes, No and Details. Also `/glasses` and `/league`.
- **Polymarket**: public read-only API for search and prices.
- **Simulator only**: development and the demo run in the Even Hub simulator. No physical G2 and no R1 ring are on hand.
- **Hackathon**: tracks 01 Messaging & News and 02 Crypto & DeFi, and the Best Telegram prize. Judging weights as read on 2026-11-25: usefulness on G2 30 %, read and write 25 %, technical execution 20 %, UX for display and voice 15 %, business potential and safety 10 %. To submit: a public repository with a README (setup, what existed before Nov 23), a demo video of at most 3 minutes, a short description. Demo Day is 2026-12-03.

## Capabilities and Constraints

Working today:

- a question is picked by a person, never guessed: in Telegram from the three the bot offers, or on the glasses from the three found for a few spoken or typed words;
- the wearer answers with one swipe, for a fixed stake of $10 of play money, at Polymarket's price of that moment;
- the bot posts the card; group members answer yes or no, each for the same stake;
- standings are marked to market, and questions settle when the market closes;
- speech-to-text runs on the server's machine (whisper-server); a hold with nobody speaking is caught before it reaches it.

Rules that bind all future work:

- Play money and read-only data only. Never hold user funds, never give financial advice, never commit API keys (hackathon rules).
- No third-party API key beyond the Telegram bot's own token (decided 2026-11-25).
- No guessing of what a sentence means (decided 2026-11-25): free-text matching, by rules or by a language model, was built, measured and removed. People pick.
- Respect the privacy of the people whose messages are shown.
- Interface copy is currently in English.

Terms in use: question, league, "Polymarket says", "Yes", "No" (or the outcome's own name), "play money", "profit". Before the swipe each answer shows what it pays ("+$62 if it happens"); a bet is then said as "You: Yes" on the glasses and "No, $10, $27 profit if it doesn't happen" on the card. Never "odds", "to win", cents or shares outside Details: first-time readers stumbled on each. Until 2026-11-26 the answer was "more likely / less likely than 74%": the wearer, after playing it in the simulator, found it not intuitive at all, since the question calls for a yes or a no. "Paper money" reads as banknotes to people who have never traded.

Not decided or not working yet:

- Even's docs say a tap followed by a long press opens the glasses' own menu, which could collide with a tap then a hold to listen. Untested on hardware.
- Speech-to-text has only been fed a synthetic voice and short recordings in the simulator. The loudness check for a silent hold is untuned for G2 microphones.
- The three questions offered are ranked by shared words and trading volume: the right one is not always among them, and then the words have to be said again.
- The same question can be answered twice by the wearer, as two cards.
- Where the league server is hosted for a packaged build.
- Whether the drawn glasses screens are fast enough over Bluetooth on real G2.

## Evidence on Hand

- A working build in the simulator: `src/` for the glasses and phone, `server/` for the Telegram bot and the league.
- Blind reads of the glasses screens by readers with no context. The question screen with one swipe scored 4 out of 5 for a two-second glance (2026-11-25), and its reader got the question, the 74 %, both swipes, the tap and the play money right. The screen it replaces, a probability dial with a computed stake, scored 2 out of 5 with four readers in four wordings. That read was of the "more likely / less likely" wording: the Yes / No screen that replaced it on 2026-11-26 has not been read blind. Remaining remarks: the loss case is not stated, "the group" is not explained, a tap opens in a list and skips on a question.
- Free-text matching, measured 2026-11-25 before it was removed (right market first / a wrong one first / nothing offered, on 40 claims written by a reader who had not seen it): 24 / 16 / 0 with a local language model, 10 / 6 / 24 by key words with a floor. The code is in commit `c1d1d21`.
- The competitor scan above. Its full report is not stored in the repo.
- A sweep of studies and vendor guidelines on display glasses (2026-11-24, 68 findings, each source reopened by a second reader). What it supports: text of at least 0.6 degrees, content low and centred, few elements per screen, swipes far more reliable than taps while walking. It found no study of a monochrome green HUD, of glance duration on such glasses, or of how a payout should be worded.

Absent, and not to be invented: testing on physical glasses, real users, testimonials, usage numbers, any real-money result.

## Product Principles

1. **One gesture answers.** Yes or no, with what each pays in sight: nothing to size, nothing to set.
2. **People pick, nothing guesses.** A question comes from a list a person chose in, on the phone or on the glasses.
3. **The group is the game.** An answer only counts once the group can see it and answer it.
4. **Two situations, one set of screens.** Each glasses screen has to work in a glance of a few seconds while doing something else, and in the middle of a live conversation.
5. **Play money, said plainly.** Real percentages with their source named, and never a hint that the money is real.
