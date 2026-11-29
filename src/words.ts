import { priceOf, sideName, type Side } from './league.ts'

// Every phrase that names a bet is said here, in plain words. The glasses and the Telegram bot only place these strings.
// An answer is the question's own: Yes or No, or the outcome's name, for one fixed stake.
// Market numbers (prices in cents, shares, the book) are only said behind the card's Details button.

type Bet = { side: Side; stake: number; shares: number }

export const pct = (p: number) => (p < 0.01 ? '<1%' : p > 0.99 ? '>99%' : `${Math.round(p * 100)}%`)
// A profit or a loss in the standings: "+$4", "-$10", "$0"
export const money = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}$${Math.abs(n)}`
// What /bets opens with: "Leo: $990 of play money left, 1 open bet."
export const purse = (name: string, cash: number, open: number) => `${name}: $${Math.floor(cash)} of play money left, ${open} open bet${open === 1 ? '' : 's'}.`
export const tight = (bid: number, ask: number) => ask - bid <= 0.1 // a wider book has no real price
// On questions that are not Yes/No, the percentage is that of the first outcome: say which.
export const what = (outcomes?: string[]) => (outcomes && outcomes[0] !== 'Yes' ? ` ${sideName('YES', outcomes)}` : '')
// What a right bet adds on top of the stake. It is called "profit": "to win $27" and "becomes $37" each left readers
// unsure whether the stake was included. Under a dollar it keeps its cents.
export const profit = (b: Bet) => (b.shares - b.stake < 1 ? (b.shares - b.stake).toFixed(2) : `${Math.round(b.shares - b.stake)}`)

// An outcome with its own name ("Heat") says what has to happen by itself.
const named = (side: Side, outcomes?: string[]) => sideName(side, outcomes) !== side
// The answer by its name: "Yes", "No", or the outcome's own name
export const answerWord = (side: Side, outcomes?: string[]) => (named(side, outcomes) ? sideName(side, outcomes) : side === 'YES' ? 'Yes' : 'No')
const when = (side: Side, outcomes?: string[]) =>
  named(side, outcomes) ? `if it's ${sideName(side, outcomes)}` : side === 'YES' ? 'if it happens' : "if it doesn't happen"
// What an answer would add, shown next to it before the swipe: "+$62 if it happens"
export const offerLine = (side: Side, book: { bid: number; ask: number }, stake: number, outcomes?: string[]) => {
  const price = priceOf(side, book)
  if (!(price > 0 && price < 1)) return 'no price right now'
  return `+$${profit({ side, stake, shares: stake / price })}${named(side, outcomes) ? '' : ` ${when(side)}`}`
}
// Under the answer once given, with the money named where the amount is: "$10 play money, $27 profit if it doesn't happen"
export const gainLine = (b: Bet, outcomes?: string[]) => `$${b.stake} play money, $${profit(b)} profit ${when(b.side, outcomes)}`
// One player's line on the group's card: "No, $10, $27 profit if it doesn't happen"
export const betLine = (b: Bet, outcomes?: string[]) =>
  `${answerWord(b.side, outcomes)}, $${b.stake}, $${profit(b)} profit${named(b.side, outcomes) ? '' : ` ${when(b.side)}`}`
// Above a bet of the wearer's that settled. The win takes the product's name; the loss stays light.
export const verdict = (won: boolean) => (won ? 'You called it' : 'Not this time')
export const resolved = (side: Side, outcomes?: string[]) => {
  const name = sideName(side, outcomes)
  return name !== side ? `It's ${name}` : side === 'YES' ? 'It happened' : "It didn't happen"
}

const cents = (p: number) => `${+(p * 100).toFixed(1)}c`
// A share pays $1: shares and payout are the same number, shown to the cent so a trader's sums add up.
const sh = (n: number) => `${n.toFixed(2)} sh`

// 'YYYY-MM-DD' -> 'May 24', with the year when it is not this one. Empty when the market has no end date.
export function ends(day: string, now = new Date()) {
  const d = new Date(`${day}T00:00:00Z`)
  if (!day || Number.isNaN(d.getTime())) return ''
  const year = d.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year, timeZone: 'UTC' })
}

// The private window behind the card's Details button, for whoever wants the market's own numbers.
// Telegram shows at most 200 characters there.
type Book = { bid: number; ask: number; last: number; ends: string; outcomes?: string[] }
export type Details = Book & { volume: number; mine?: { side: Side; shares: number; price: number; worth: number } }
export function details(d: Details, now = new Date()) {
  const live = tight(d.bid, d.ask)
  const buy = live ? `${sideName('YES', d.outcomes)} ${cents(d.ask)} / ${sideName('NO', d.outcomes)} ${cents(1 - d.bid)}` : ''
  const book = live ? `${what(d.outcomes).trimStart()}${what(d.outcomes) && ' '}bid ${cents(d.bid)} / ask ${cents(d.ask)}` : `last ${cents(d.last)}, no live book`
  const until = ends(d.ends, now) ? `ends ${ends(d.ends, now)}` : ''
  const volume = d.volume >= 1 ? `24h volume $${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(Math.round(d.volume))}` : ''
  const mine = d.mine
    ? `You: ${sideName(d.mine.side, d.outcomes)} ${sh(d.mine.shares)} @ ${cents(d.mine.price)}, worth $${d.mine.worth.toFixed(2)} now`
    : 'You are not in on this one.'
  const text = (withVolume: boolean) => [buy, [book, until].filter(Boolean).join(' · '), withVolume && volume, mine].filter(Boolean).join('\n')
  return (text(true).length <= 200 ? text(true) : text(false)).slice(0, 200)
}
