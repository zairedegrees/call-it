import { rank, type GammaEvent } from './polymarket.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}
let id = 0
const market = (question: string, item = '', more: object = {}) =>
  ({ id: String(++id), question, groupItemTitle: item, bestBid: 0.5, bestAsk: 0.52, volume24hr: 1000, endDate: '2027-06-01T00:00:00Z', active: true, ...more })
const event = (title: string, markets: ReturnType<typeof market>[]): GammaEvent => ({ id: title, title, markets })
const titles = (words: string, events: GammaEvent[]) => rank(words, events).map(m => m.title)

const epl = event('EPL: 2027 Champion', [market('Will Chelsea win the league?', 'Chelsea', { volume24hr: 900_000 }), market('Will Arsenal win the league?', 'Arsenal')])
const top2 = event('EPL: Top 2 Finishers', [market('Will Arsenal finish in the top 2?', 'Arsenal')])
check('the words pick the question, and its own item counts most', titles('arsenal league', [epl, top2])[0] === 'EPL: 2027 Champion: Arsenal')
check('a question carries a short title and its full sentence', rank('arsenal league', [epl])[0].question === 'Will Arsenal win the league?')
check('a question that shares no word is not offered', titles('arsenal', [event('Fed Decision in December?', [market('No change?', 'No change')])]).length === 0)

const ladder = event('What price will Bitcoin hit in 2026?', [market('Will Bitcoin dip to $45,000?', '↓ 45,000', { volume24hr: 500_000 }), market('Will Bitcoin dip to $40,000?', '↓ 40,000'), market('Will Bitcoin reach $100,000?', '↑ 100,000')])
check('a number picks the threshold, however it is written', titles('bitcoin 40k', [ladder])[0].endsWith('↓ 40,000'))
check('at most two questions of one event are offered', titles('bitcoin', [ladder, epl]).length === 2)
check('a name the microphone cut short still lands', titles('barcelona saba', [event('Sabah FK vs. FC Barcelona', [market('Will Sabah FK win?', 'Sabah FK')])]).length === 1)

const game = event('Eagles vs. Cowboys', [market('Eagles Team Total: O/U 19.5', 'Eagles O/U 19.5', { sportsMarketType: 'team_totals', volume24hr: 90_000 }), market('Eagles vs. Cowboys', '', { outcomes: '["Eagles","Cowboys"]', sportsMarketType: 'moneyline' })])
check('a game is offered, its side bets are not', titles('eagles cowboys', [game]).join() === 'Eagles vs. Cowboys')
check('a question with no real price is not offered', titles('arsenal', [event('Arsenal vs. Chelsea', [market('Will Arsenal win?', 'Arsenal', { bestBid: 0.02, bestAsk: 0.73 })])]).length === 0)
check('a question priced at all or nothing is not offered', titles('arsenal', [event('Arsenal vs. Chelsea', [market('Will Arsenal win?', 'Arsenal', { bestBid: 0.998, bestAsk: 0.999 })])]).length === 0)
console.log('polymarket.ts ok')
