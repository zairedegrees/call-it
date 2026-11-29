import { answerWord, betLine, details, ends, gainLine, money, offerLine, purse, resolved, verdict, what } from './words.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}

// What the glasses and the card must never say: a price in cents, shares, the book, a side shouted the way a market writes it.
const JARGON = /\d\s?c\b|\bsh\b|\bshares?\b|\bbid\b|\bask\b|@|\bpaper\b|\bodds\b|\b(YES|NO)\b/
const now = new Date('2026-11-24T12:00:00Z')
const less = { side: 'NO' as const, price: 0.27, stake: 10, shares: 10 / 0.27 } // bought at 27c: $37.04 back if it does not happen
const more = { side: 'YES' as const, price: 0.74, stake: 10, shares: 10 / 0.74 }
const teams = ['Heat', '76ers']

check('the answer is the question\'s own word', answerWord('NO') === 'No' && answerWord('YES') === 'Yes' && answerWord('NO', teams) === '76ers')
check('before the swipe each answer shows what it pays', offerLine('YES', { bid: 0.137, ask: 0.138 }, 10) === '+$62 if it happens' && offerLine('NO', { bid: 0.137, ask: 0.138 }, 10) === "+$2 if it doesn't happen")
check('a named outcome needs no condition, a side without a price says so', offerLine('NO', { bid: 0.73, ask: 0.74 }, 10, teams) === '+$27' && offerLine('YES', { bid: 0, ask: 1 }, 10) === 'no price right now')
check('the gain names the money, the profit and what has to happen', gainLine(less) === "$10 play money, $27 profit if it doesn't happen")
check('a card line says the answer, the stake, the profit and the condition', betLine(more) === 'Yes, $10, $4 profit if it happens' && betLine(less) === "No, $10, $27 profit if it doesn't happen")
check('on a question with named outcomes the name is the answer', betLine(less, teams) === '76ers, $10, $27 profit' && gainLine(less, teams) === "$10 play money, $27 profit if it's 76ers" && what(teams) === ' Heat')
check('a profit under a dollar keeps its cents', gainLine({ side: 'YES', stake: 10, shares: 10 / 0.97 }).includes('$0.31 profit'))
check('the standings sign a profit and a loss, and leave zero bare', money(4) === '+$4' && money(-10) === '-$10' && money(0) === '$0')
check('a purse says what is left and what is open', purse('Leo', 990, 1) === 'Leo: $990 of play money left, 1 open bet.' && purse('Nora', 1000, 0).endsWith('0 open bets.'))
check('a resolution in plain words', resolved('NO') === "It didn't happen" && resolved('YES') === 'It happened' && resolved('NO', teams) === "It's 76ers")
check('a settled bet gets a word of its own, won or lost', verdict(true) === 'You called it' && verdict(false) === 'Not this time')
for (const said of [answerWord('NO'), offerLine('YES', { bid: 0.5, ask: 0.51 }, 10), gainLine(less), betLine(more), betLine(less, teams), resolved('NO'), resolved('YES', teams), verdict(true), verdict(false)])
  check(`plain words only: ${said}`, !JARGON.test(said))

check('an end date is short, with the year only when it is another one', ends('2026-12-10', now) === 'Dec 10' && ends('2027-05-30', now) === 'May 30, 2027' && ends('', now) === '')
const book = { bid: 0.73, ask: 0.74, last: 0.735, ends: '2027-05-30', volume: 228_000 }
const mine = { side: 'NO' as const, shares: 37.04, price: 0.27, worth: 9.63 }
check('Details gives the market\'s own numbers', details({ ...book, mine }, now) === 'YES 74c / NO 27c\nbid 73c / ask 74c · ends May 30, 2027\n24h volume $228K\nYou: NO 37.04 sh @ 27c, worth $9.63 now')
check('Details says so when the presser has no bet', details(book, now).endsWith('You are not in on this one.'))
check('Details without a live book says so', details({ ...book, bid: 0, ask: 1 }, now).includes('last 73.5c, no live book'))
check('Details fits Telegram\'s 200 characters', details({ ...book, outcomes: ['Paris Saint-Germain', 'Manchester City'], mine }, now).length <= 200)
console.log('words.ts ok')
