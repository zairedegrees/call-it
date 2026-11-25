import type { Ticket } from './bet.ts'
import { sideName, type Side } from './league.ts'

// The mode is a dictionary, not a layout. Every phrase that names a bet is said here, in plain words
// (user, the default) or in market numbers (pro). The glasses and the Telegram bot only place these strings.

export const pct = (p: number) => (p < 0.01 ? '<1%' : p > 0.99 ? '>99%' : `${Math.round(p * 100)}%`)
export const flat = (title: string) => title.replace('\n> ', ': ')
// What a right bet adds on top of the stake. The screens call it "profit": "to win $81", "+$81" and "becomes $111"
// each left a reader unsure whether the stake was included. Under a dollar it keeps its cents.
export const profit = (t: { stake: number; shares: number }) => (t.shares - t.stake < 1 ? (t.shares - t.stake).toFixed(2) : `${Math.round(t.shares - t.stake)}`)
export const tight = (bid: number, ask: number) => ask - bid <= 0.1 // a wider book has no real price

// "Paper" is a trader's word, and "paper money" reads as banknotes to everyone else.
export const moneyWord = (pro: boolean) => (pro ? 'Paper' : 'Play money')
// Holding is the only gesture that spends: a tap goes wrong far more often while walking, and wearers report stray touches.
export const betHint = (pro: boolean) => (pro ? 'hold: place this paper bet' : 'hold: place this bet')
// Plain words never say YES or NO: "$32 on NO" left readers asking "no what?". They say what the bet is for or against
// (the title's own item when it is a short name, "it" otherwise: "against 58,000" says nothing) and what has to happen.
const item = (title?: string) => { const it = title?.split('\n> ')[1]; return it && it.length <= 18 && /[a-z]{2}/i.test(it) ? it : '' }
const stance = (side: string, title?: string) => (side === 'YES' ? `for ${item(title) || 'it'}` : side === 'NO' ? `against ${item(title) || 'it'}` : `on ${side}`)
const when = (side: string) => (side === 'YES' ? 'if it happens' : side === 'NO' ? "if it doesn't happen" : 'if right')
export const stakeLine = (t: { side: Side; stake: number }, outcomes: string[] | undefined, pro: boolean, title?: string) => {
  const side = sideName(t.side, outcomes)
  return pro ? `$${t.stake} on ${side}` : `$${t.stake} ${stance(side, title)}`
}
// The bet while it is on offer. Next to "You 64%", "$30 against Arsenal" read as betting against one's own opinion:
// the stake is on the gap with the market, so the line says that. The lines after it say what has to happen.
export const offerLine = (t: { side: Side; stake: number }) => `$${t.stake} says Polymarket is too ${t.side === 'NO' ? 'high' : 'low'}`
// On the glasses the money is called play money right where the amount is. A named outcome is named again here,
// since the offer above it no longer does.
export const gainLine = (t: Ticket, outcomes?: string[]) => {
  const side = sideName(t.side, outcomes)
  return `$${profit(t)} play-money profit ${side === t.side ? when(side) : `if it's ${side}`}`
}
// The part of a title that the stake line has not already said.
export const rest = (title: string, pro: boolean) => (!pro && item(title) ? title.split('\n> ')[0] : flat(title))
export const resolved = (side: string, pro: boolean) =>
  pro ? `Resolved ${side}` : side === 'YES' ? 'It happened' : side === 'NO' ? "It didn't happen" : `It's ${side}`
// On markets that are not Yes/No, the percentages and the book are those of the first outcome: say which.
export const what = (outcomes?: string[]) => (outcomes && outcomes[0] !== 'Yes' ? ` ${sideName('YES', outcomes)}` : '')

const cents = (p: number) => `${+(p * 100).toFixed(1)}c`
// A share pays $1: shares and payout are the same number, shown to the cent so a trader's sums add up.
const sh = (n: number) => `${n.toFixed(2)} sh`
const usd = (n: number) => `$${n.toFixed(2)}`

// 'YYYY-MM-DD' -> 'May 24', with the year when it is not this one. Empty when the market has no end date.
export function ends(day: string, now = new Date()) {
  const d = new Date(`${day}T00:00:00Z`)
  if (!day || Number.isNaN(d.getTime())) return ''
  const year = d.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year, timeZone: 'UTC' })
}

// From fullest to shortest: a screen takes the first that fits. The price is never the part that gets dropped.
export function betLine(t: Ticket, outcomes: string[] | undefined, pro: boolean, title?: string) {
  const side = sideName(t.side, outcomes)
  if (!pro) return [`${stakeLine(t, outcomes, false, title)}, $${profit(t)} profit ${when(side)}`]
  const payout = `$${t.stake} -> ${usd(t.shares)}`
  return [`${side} @ ${cents(t.price)}  ${sh(t.shares)}  ${payout}`, `${side} @ ${cents(t.price)}  ${payout}`]
}

export const takenLine = (t: Ticket, outcomes: string[] | undefined, pro: boolean) =>
  pro ? `Paper: ${sh(t.shares)} @ ${cents(t.price)}, pays ${usd(t.shares)}` : gainLine(t, outcomes)

// The headline already says whether the friend is with the wearer or against them: in plain words the line is just their bet.
export type Countered = { side: string; stake: number; price: number; shares: number; same: boolean; against: string }
export const counterLine = (c: Countered, pro: boolean, title?: string) =>
  pro ? `$${c.stake} on ${c.side} @ ${cents(c.price)}, ${sh(c.shares)}, ${c.same ? 'like you' : `against your ${c.against}`}`
    : `$${c.stake} ${stance(c.side, title)}, $${profit(c)} profit ${when(c.side)}`

type Book = { bid: number; ask: number; last: number; ends: string; outcomes?: string[] }
const quoted = (b: Book) =>
  tight(b.bid, b.ask) ? `${what(b.outcomes).trimStart()}${what(b.outcomes) && ' '}bid ${cents(b.bid)} / ask ${cents(b.ask)}` : `last ${cents(b.last)}, no live book`
const until = (b: Book, now: Date) => (ends(b.ends, now) ? `ends ${ends(b.ends, now)}` : '')

// Pro only: what stands in for the echo of the claim above the gauge.
export const bookLine = (b: Book, now = new Date()) => [quoted(b), until(b, now)].filter(Boolean).join('   ')

// The private window behind the card's Details button. Telegram shows at most 200 characters there.
export type Details = Book & { volume: number; mine?: { side: Side; shares: number; price: number; worth: number } }
export function details(d: Details, now = new Date()) {
  const buy = tight(d.bid, d.ask) ? `${sideName('YES', d.outcomes)} ${cents(d.ask)} / ${sideName('NO', d.outcomes)} ${cents(1 - d.bid)}` : ''
  const volume = d.volume >= 1 ? `24h volume $${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(Math.round(d.volume))}` : ''
  const mine = d.mine
    ? `You: ${sideName(d.mine.side, d.outcomes)} ${sh(d.mine.shares)} @ ${cents(d.mine.price)}, worth $${d.mine.worth.toFixed(2)} now`
    : 'You are not in on this one.'
  const text = (withVolume: boolean) => [buy, [quoted(d), until(d, now)].filter(Boolean).join(' · '), withVolume && volume, mine].filter(Boolean).join('\n')
  return (text(true).length <= 200 ? text(true) : text(false)).slice(0, 200)
}
