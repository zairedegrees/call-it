export const START = 1000
export const STAKE = 10 // every answer puts the same amount down: nobody has to size a bet

// YES: the first outcome is bought. NO: the second one is.
export type Side = 'YES' | 'NO'
export type Quote = { bid: number; ask: number; outcome?: Side }
export type Position = { player: string; name: string; side: Side; price: number; stake: number; shares: number }
// by: who asked the question in the group, empty when the wearer found it. marketProb: Polymarket's number when it was answered.
export type Call = {
  id: number; marketId: string; title: string; question?: string; by: string; outcomes?: string[]
  marketProb: number; positions: Position[]; messageId?: number; outcome?: Side
}

// YES/NO are the first and second outcome; markets like "Up or Down" or "PSG vs Inter" show their own names.
export const sideName = (side: Side, outcomes?: string[]) =>
  outcomes && outcomes[0] !== 'Yes' ? (outcomes[side === 'YES' ? 0 : 1] ?? side).slice(0, 14) : side
export type League = { chatId?: number; wearer?: string; names: Record<string, string>; cash: Record<string, number>; calls: Call[] }

export const cashOf = (l: League, player: string) => l.cash[player] ?? START
// What a side costs now: YES is bought at the ask, NO at what is left above the bid.
export const priceOf = (side: Side, q: { bid: number; ask: number }) => (side === 'YES' ? q.ask : 1 - q.bid)

// One position per player per call. Null when the player is already in, the call is settled, or they cannot stake $1.
export function join(l: League, call: Call, player: string, name: string, side: Side, q: Quote, stake: number): Position | null {
  if (call.outcome || call.positions.some(p => p.player === player)) return null
  const price = priceOf(side, q)
  const amount = Math.min(Math.round(stake), Math.floor(cashOf(l, player)))
  if (amount < 1 || price <= 0 || price >= 1) return null
  const position: Position = { player, name, side, price, stake: amount, shares: amount / price }
  l.names[player] = name
  l.cash[player] = cashOf(l, player) - amount
  call.positions.push(position)
  return position
}

// What a position would fetch now: the opposite side of the book, or the payout once resolved.
export const worth = (p: Position, q: Quote) =>
  p.shares * (q.outcome ? (q.outcome === p.side ? 1 : 0) : p.side === 'YES' ? q.bid : 1 - q.ask)

export function settle(l: League, call: Call, outcome: Side) {
  if (call.outcome) return
  call.outcome = outcome
  for (const p of call.positions) if (p.side === outcome) l.cash[p.player] = cashOf(l, p.player) + p.shares
}

export function standings(l: League, quotes: Record<string, Quote>) {
  const total: Record<string, number> = {}
  for (const player of Object.keys(l.names)) total[player] = cashOf(l, player)
  for (const c of l.calls) {
    if (c.outcome) continue
    for (const p of c.positions) {
      const entry = p.side === 'YES' ? p.price : 1 - p.price // no fresh quote: value the position at what was paid
      total[p.player] += worth(p, quotes[c.marketId] ?? { bid: entry, ask: entry })
    }
  }
  return Object.entries(total)
    .map(([player, value]) => ({ player, name: l.names[player], pnl: Math.round(value - START) }))
    .sort((a, b) => b.pnl - a.pnl)
}
