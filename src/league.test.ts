import { cashOf, join, settle, standings, START, type Call, type League } from './league.ts'

const check = (label: string, ok: boolean) => { if (!ok) throw new Error(`FAIL ${label}`) }
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

const league: League = { names: {}, cash: {}, calls: [] }
const call: Call = { id: 1, marketId: 'm', title: 'Arsenal', claim: 'Arsenal wins', by: 'Lea', marketProb: 0.735, you: 0.64, positions: [] }
league.calls.push(call)
const book = { bid: 0.73, ask: 0.74 }

const naz = join(league, call, 'naz', 'Naz', 'NO', book, 29)!
check('NO is bought at 1 - bid', near(naz.price, 0.27) && naz.stake === 29 && near(naz.shares, 29 / 0.27))
check('stake leaves the bankroll', cashOf(league, 'naz') === START - 29)
check('one position per player per call', join(league, call, 'naz', 'Naz', 'YES', book, 29) === null)

const lea = join(league, call, 'lea', 'Lea', 'YES', book, 29)!
check('the other side is bought at the ask', near(lea.price, 0.74))

const flat = standings(league, { m: book })
check('crossing the spread costs both players a little', flat.every(s => s.pnl <= 0))

const moved = standings(league, { m: { bid: 0.59, ask: 0.6 } })
check('NO leads when the price falls', moved[0].player === 'naz' && moved[0].pnl > 0 && moved[1].pnl < 0)

check('no quote values positions at cost', standings(league, {}).every(s => s.pnl === 0))

settle(league, call, 'NO')
check('winner is paid one dollar a share', near(cashOf(league, 'naz'), START - 29 + 29 / 0.27))
check('loser keeps only the remaining cash', cashOf(league, 'lea') === START - 29)
check('settled calls take no new positions', join(league, call, 'tom', 'Tom', 'YES', book, 10) === null)
settle(league, call, 'YES')
check('settling twice pays once', cashOf(league, 'lea') === START - 29)

const broke: League = { names: {}, cash: { z: 0.5 }, calls: [] }
check('cannot stake more than the bankroll holds', join(broke, { ...call, positions: [], outcome: undefined }, 'z', 'Z', 'YES', book, 50) === null)

console.log('league.ts ok')
