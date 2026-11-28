// Polymarket questions for a few words. Nothing is guessed: the three best are offered and a person picks one.
import { tight } from './words.ts'

// title: short, for a button or a list row. question: the full sentence, for the screen that asks it.
export type Market = { id: string; title: string; question: string; outcomes: string[]; bid: number; ask: number; prob: number; ends: string }

type GammaMarket = {
  id: string; question: string; groupItemTitle?: string; bestBid?: number; bestAsk?: number; outcomes?: string
  volume24hr?: number; endDate?: string; active?: boolean; closed?: boolean; sportsMarketType?: string
}
export type GammaEvent = { id: string; title: string; markets?: GammaMarket[] }

const API = 'https://gamma-api.polymarket.com/public-search'

// Words that say nothing about which question is meant.
const STOP = new Set((
  'a an the i you he she it we they his her its my your our their that this will would wont is are be was were do does did has have had can could should ' +
  'going gonna go get win wins beat to of in on for by at as and or but if so not no never still just from with about before after than ' +
  'what who which how yes think say tonight today tomorrow week month year vs fc ' +
  'je tu il elle on nous vous ils le la les un une des de du au aux ce cette que qui et ou ne pas est sera va vont en dans pour par sur avec soir demain'
).split(' '))

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’-]/g, ' ')
// 55,000 and 55k are 55000
const numbers = (s: string) => s.replace(/(\d)[,.](?=\d{3}\b)/g, '$1').replace(/(\d+(?:\.\d+)?) ?k\b/g, (_, n) => String(n * 1000))
export const tokens = (s: string) => [...new Set(numbers(plain(s)).split(/[^a-z0-9]+/).filter(t => (t.length > 1 || /\d/.test(t)) && !STOP.has(t)))]

// The same word, its plural, or a name the microphone cut short ("saba" for "sabah"). A number has to be the same number.
const singular = (t: string) => (t.length > 3 && /[a-z]s$/.test(t) && !t.endsWith('ss') ? t.slice(0, -1) : t)
function hit(word: string, other: string) {
  const [a, b] = [singular(word), singular(other)]
  if (a === b || /\d/.test(a + b)) return a === b
  return (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) ||
    (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a)))
}

async function search(q: string): Promise<GammaEvent[]> {
  const res = await fetch(`${API}?${new URLSearchParams({ q, limit_per_type: '8', events_status: 'active', keep_closed_markets: '0' })}`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`Polymarket search ${res.status}`)
  return (await res.json()).events ?? []
}

// A market's two outcomes. Whatever cannot be read as two names is taken as Yes and No, so one odd market never fails a search.
const names = (json?: string): string[] => {
  try { const o = JSON.parse(json ?? ''); return Array.isArray(o) && o.length >= 2 ? o.map(String) : ['Yes', 'No'] } catch { return ['Yes', 'No'] }
}

// Best first: the words found in the question, counted twice when they are on its own item (the team, the threshold),
// then how much it is traded. Left out: a question nobody can bet on (no real price, or priced at all or nothing),
// and a game's side bets (spreads, totals). At most two questions of one event, so the three offered are not one ladder.
export function rank(words: string, events: GammaEvent[], most = 3): Market[] {
  const said = tokens(words)
  const scored = events.flatMap(e => (e.markets ?? []).filter(m => m.active && !m.closed).map(m => {
    const outcomes = names(m.outcomes)
    const item = tokens(`${m.groupItemTitle ?? ''} ${outcomes[0] === 'Yes' ? '' : outcomes.join(' ')}`)
    const around = tokens(`${e.title} ${m.question}`)
    const found = said.filter(w => [...item, ...around].some(t => hit(w, t))).length
    const bid = m.bestBid ?? 0
    const ask = m.bestAsk ?? 1
    const prob = (bid + ask) / 2
    return {
      event: e.id,
      open: found > 0 && tight(bid, ask) && prob > 0.005 && prob < 0.995 && (m.sportsMarketType ?? 'moneyline') === 'moneyline',
      score: found + said.filter(w => item.some(t => hit(w, t))).length + Math.log10(1 + (m.volume24hr ?? 0)) / 5,
      market: {
        id: m.id, title: m.groupItemTitle ? `${e.title}: ${m.groupItemTitle}` : m.question, question: m.question,
        outcomes, bid, ask, prob, ends: (m.endDate ?? '').slice(0, 10),
      },
    }
  })).filter(r => r.open).sort((a, b) => b.score - a.score)
  return scored.filter((r, i) => scored.slice(0, i).filter(x => x.event === r.event).length < 2).slice(0, most).map(r => r.market)
}

// Polymarket's search answers a name far better than a sentence: it is asked the words together, then the first ones alone.
export async function findMarkets(words: string): Promise<Market[]> {
  const said = tokens(words)
  const asked = said.length ? [...new Set([said.join(' '), ...said.filter(w => w.length > 2 && !/^\d/.test(w)).slice(0, 4)])] : [words]
  const answers = await Promise.allSettled(asked.map(search))
  const failed = answers.find(a => a.status === 'rejected')
  if (failed && answers.every(a => a.status === 'rejected')) throw failed.reason
  const events = new Map<string, GammaEvent>()
  for (const a of answers) for (const e of a.status === 'fulfilled' ? a.value : []) events.set(e.id, e)
  return rank(words, [...events.values()])
}
