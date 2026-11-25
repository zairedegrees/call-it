import { betHint, betLine, bookLine, counterLine, details, ends, gainLine, moneyWord, offerLine, resolved, rest, stakeLine, takenLine } from './words.ts'
import { ticket } from './bet.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}

// What the user mode must never say: a price in cents, shares, the book, or the trader's word for play money.
const JARGON = /\d\s?c\b|\bsh\b|\bshares?\b|\bbid\b|\bask\b|@|\bpaper\b/i
const now = new Date('2026-11-24T12:00:00Z')
const no = ticket(0.64, 0.73, 0.74, 1000)! // NO at 27c
const yes = ticket(0.9, 0.73, 0.74, 1000)! // YES at 74c
const teams = ['Manchester City', 'Borussia Dortmund']
const countered = { side: 'YES', stake: 3, price: 0.74, shares: 4.1, same: false, against: 'NO' }

const plain = [
  betLine(no, undefined, false)[0], betLine(yes, teams, false)[0], takenLine(no, undefined, false), moneyWord(false), betHint(false),
  counterLine(countered, false), counterLine({ ...countered, same: true }, false),
  stakeLine(no, undefined, false), resolved('YES', false), resolved('NO', false), resolved('Down', false),
]
for (const s of plain) check(`plain wording has no betting jargon: ${s}`, !JARGON.test(s) && !/\b(YES|NO)\b/.test(s))
const gain = Math.round(no.shares - no.stake)
const epl = 'EPL: 2027 Champion\n> Arsenal'
check('plain bet says which way, the profit and what has to happen', betLine(no, undefined, false)[0] === `$${no.stake} against it, $${gain} profit if it doesn't happen`)
check('plain bet names what it is against when the title has an item', betLine(no, undefined, false, epl)[0] === `$${no.stake} against Arsenal, $${gain} profit if it doesn't happen`)
check('plain bet for', betLine(yes, undefined, false)[0] === `$${yes.stake} for it, $${Math.round(yes.shares - yes.stake)} profit if it happens`)
check('a long item is not squeezed into the bet', stakeLine(no, undefined, false, 'Who wins the House?\n> The Republican Party of the US') === `$${no.stake} against it`)
check('a named outcome is named once', betLine(yes, ['Up', 'Down'], false)[0] === `$${yes.stake} on Up, $${Math.round(yes.shares - yes.stake)} profit if right`)
check('a profit under a dollar keeps its cents', betLine({ side: 'YES', price: 0.74, stake: 1, shares: 1 / 0.74 }, undefined, false)[0] === '$1 for it, $0.35 profit if it happens')
check('a threshold is not a thing to be for or against', betLine(yes, undefined, false, 'Bitcoin above ___ on November 25?\n> 58,000')[0].startsWith(`$${yes.stake} for it,`))
check('plain taken line says the money is not real', takenLine(no, undefined, false) === `$${gain} play-money profit if it doesn't happen`)
check('an offer below the market says the market is too high', offerLine(no) === `$${no.stake} says Polymarket is too high`)
check('an offer above the market says the market is too low', offerLine(yes) === `$${yes.stake} says Polymarket is too low`)
check('under an offer a named outcome is named', gainLine(no, ['Up', 'Down']) === `$${gain} play-money profit if it's Down`)
check('plain counter is the friend\'s own bet', counterLine(countered, false, epl) === '$3 for Arsenal, $1 profit if it happens')
check('the stake alone, both ways of saying it', stakeLine(no, undefined, false) === `$${no.stake} against it` && stakeLine(no, undefined, true, epl) === `$${no.stake} on NO`)
check('the title is not repeated after a stake that named its item', rest(epl, false) === 'EPL: 2027 Champion' && rest(epl, true) === 'EPL: 2027 Champion: Arsenal' && rest('Will it rain?', false) === 'Will it rain?')
check('the hint to bet is a hold in both modes', betHint(false).startsWith('hold:') && betHint(true).startsWith('hold:'))
check('a resolution in plain words and in market words', resolved('NO', false) === "It didn't happen" && resolved('NO', true) === 'Resolved NO')

const [full, short] = betLine(no, undefined, true)
const paid = no.shares.toFixed(2)
check('pro bet gives price, shares and a payout that matches the shares', full === `NO @ 27c  ${paid} sh  $${no.stake} -> $${paid}`)
check('the shorter pro bet drops the shares and keeps the price', !/sh/.test(short) && short.includes('@ 27c') && short.length < full.length)
check('pro taken line still says paper', takenLine(no, undefined, true) === `Paper: ${paid} sh @ 27c, pays $${paid}`)
check('pro counter gives price, shares and whose side it is against', counterLine(countered, true) === '$3 on YES @ 74c, 4.10 sh, against your NO')

check('end date this year', ends('2026-12-05', now) === 'Dec 5')
check('end date another year', ends('2027-05-24', now) === 'May 24, 2027')
check('no end date', ends('', now) === '' && ends('soon', now) === '')

check('tight book, in cents', bookLine({ bid: 0.735, ask: 0.74, last: 0.74, ends: '2027-05-24' }, now) === 'bid 73.5c / ask 74c   ends May 24, 2027')
check('the book says whose it is when outcomes have names', bookLine({ bid: 0.06, ask: 0.08, last: 0.07, ends: '', outcomes: ['Up', 'Down'] }, now) === 'Up bid 6c / ask 8c')
check('empty book is never shown as a spread', bookLine({ bid: 0.001, ask: 0.994, last: 0.74, ends: '' }, now) === 'last 74c, no live book')

const mine = { side: 'NO' as const, shares: 11.11, price: 0.27, worth: 2.96 }
const d = details({ bid: 0.73, ask: 0.74, last: 0.74, ends: '2027-05-24', volume: 1_234_567, mine }, now)
check('details: prices of both sides, book, volume, own position', d === 'YES 74c / NO 27c\nbid 73c / ask 74c · ends May 24, 2027\n24h volume $1.2M\nYou: NO 11.11 sh @ 27c, worth $2.96 now')
check('details without a position', details({ bid: 0.73, ask: 0.74, last: 0.74, ends: '', volume: 0 }, now) === 'YES 74c / NO 27c\nbid 73c / ask 74c\nYou are not in on this one.')
check('details on an empty book', details({ bid: 0, ask: 1, last: 0.5, ends: '', volume: 0 }, now).startsWith('last 50c, no live book'))
const worst = details({
  outcomes: teams, bid: 0.4995, ask: 0.5005, last: 0.5, ends: '2027-12-31', volume: 987_654_321,
  mine: { side: 'YES', shares: 12345.67, price: 0.5005, worth: 6172.84 },
}, now)
check(`details fit Telegram's 200 characters at worst (${worst.length})`, worst.length <= 200 && worst.endsWith('now'))

console.log('words.ts ok')
