export type Ticket = { side: 'YES' | 'NO'; price: number; stake: number; shares: number }

// Quarter Kelly on the wearer's own probability against the price actually paid.
// Null inside the spread, or when the edge is too small to stake $1.
export function ticket(you: number, bid: number, ask: number, bankroll: number): Ticket | null {
  const side = you > ask ? 'YES' : you < bid ? 'NO' : null
  if (!side) return null
  const price = side === 'YES' ? ask : 1 - bid
  const p = side === 'YES' ? you : 1 - you
  const stake = Math.round((bankroll * 0.25 * (p - price)) / (1 - price))
  return stake >= 1 ? { side, price, stake, shares: stake / price } : null
}
