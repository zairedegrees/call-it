import { rank, words, type GammaEvent } from './polymarket.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}
const now = new Date('2026-11-25T16:00:00Z')
const tonight = '2026-11-25T20:00:00Z'
let id = 0
const market = (question: string, item = '', more: object = {}) =>
  ({ id: String(++id), question, groupItemTitle: item, bestBid: 0.5, bestAsk: 0.52, volume24hr: 1000, endDate: '2027-06-01T00:00:00Z', active: true, ...more })
const event = (title: string, markets: ReturnType<typeof market>[]): GammaEvent => ({ id: title, title, markets })
const game = (a: string, b: string) => event(`${a} vs. ${b}`, [
  market(`Will ${a} win?`, a, { endDate: tonight }), market(`Will ${b} win?`, b, { endDate: tonight }),
  market(`Will ${a} vs. ${b} end in a draw?`, `Draw (${a} vs. ${b})`, { endDate: tonight }),
])
const first = (claim: string, events: GammaEvent[]) => rank(claim, events, now)[0]?.title.split('\n> ').pop()

const barca = game('Sabah FK', 'FC Barcelona')
const champions = event('UEFA Champions League: 2027 Champion', [market('Will Barcelona win?', 'Barcelona', { volume24hr: 900_000 }), market('Will Roma win?', 'Roma')])
check('the team named first is the one meant', first('Barcelona are beating Sabah tonight', [barca]) === 'FC Barcelona' && first('Sabah will shock Barcelona', [barca]) === 'Sabah FK')
check('a draw is found when it is said', first('that Barcelona Sabah game ends in a draw', [barca]) === 'Draw (Sabah FK vs. FC Barcelona)')
check('"tonight" prefers the game over the season', first('Barcelona are beating Sabah tonight', [champions, barca]) === 'FC Barcelona')
check('a shorthand is read as the full name', first('psg should beat roma tonight', [game('Paris Saint-Germain FC', 'AS Roma')]) === 'Paris Saint-Germain FC')

const nba = event('Heat vs. 76ers', [market('Heat vs. 76ers', '', { outcomes: '["Heat","76ers"]', endDate: tonight })])
const title = event('NBA: 2027 Champion', [market('Will the Miami Heat win?', 'Miami Heat'), market('Will the Philadelphia 76ers win?', 'Philadelphia 76ers')])
check('cities stand for their teams', first('Miami takes down Philly tonight, easy', [title, nba]) === 'Heat vs. 76ers')
check('a city and its team are one word, not two', words('miami heat win it all').length === 2)

const ladder = event('What price will Bitcoin hit in 2026?', [market('Will Bitcoin dip to $45,000?', '↓ 45,000', { volume24hr: 500_000 }), market('Will Bitcoin dip to $40,000?', '↓ 40,000')])
check('a number picks the threshold', first('bitcoin will crash to 40k before the end of the year', [ladder]) === '↓ 40,000')
check('a decimal stays one number', first('h100 rentals above $2.60 in january', [event('H100 average rental price in January 2027?', [market('Above $2.70?', 'Above $2.70'), market('Above $2.60?', 'Above $2.60')])]) === 'Above $2.60')
check('a misheard name still lands', first('barcelona are beating saba tonight', [game('Persib Bandung', 'FC Seoul'), barca]) === 'FC Barcelona')

const daily = event('Bitcoin Up or Down on November 25?', [market('Bitcoin Up or Down on November 25?', '', { outcomes: '["Up","Down"]', endDate: tonight })])
check('"today" is read as the date in the title', first('bitcoin up or down today', [ladder, daily]) === 'Bitcoin Up or Down on November 25?')
const side = event('Eagles vs. Cowboys', [market('Eagles Team Total: O/U 19.5', 'Eagles O/U 19.5', { sportsMarketType: 'team_totals', volume24hr: 90_000 }), market('Eagles vs. Cowboys', '', { outcomes: '["Eagles","Cowboys"]', sportsMarketType: 'moneyline' })])
check('the game itself comes before its side bets', first('the eagles will beat the cowboys', [side]) === 'Eagles vs. Cowboys')

const maps = event('PGL Major Singapore 2026: Most Played Map', [market('Will Nuke be the most played map?', 'Nuke')])
check('half a claim is not a match: better nothing than a wrong question', rank('Trump will nuke', [maps], now).length === 0)
check('a market with no real price is not offered', rank('psg should beat roma', [event('Paris Saint-Germain FC vs. AS Roma', [market('Will PSG win?', 'Paris Saint-Germain FC', { bestBid: 0.02, bestAsk: 0.73 })])], now).length === 0)

const many = event('Next Prime Minister of Spain?', ['A', 'B', 'C', 'D'].map(n => market(`Will ${n} be the next Prime Minister of Spain?`, n)))
check('at most two markets of one event are offered', rank('next prime minister of spain', [many, barca], now).filter(m => m.title.startsWith('Next Prime')).length === 2)
console.log('polymarket.ts ok')
