import { tight } from './words'

export type Market = { id: string; title: string; outcomes: string[]; bid: number; ask: number; prob: number; ends: string }

type GammaMarket = {
  id: string; question: string; groupItemTitle?: string; bestBid?: number; bestAsk?: number; outcomes?: string
  outcomePrices?: string; volume24hr?: number; endDate?: string; active?: boolean; closed?: boolean
}
type GammaEvent = { title: string; markets?: GammaMarket[] }

const API = 'https://gamma-api.polymarket.com/public-search'

const STOP = new Set((
  'a an the i you he she it we they think that will would is are be been going gonna to of in on for by at and or not no never this next year tomorrow today there ' +
  'je tu il elle on nous vous ils le la les un une des de du va vont que qui pas ne jamais est sera et ou en dans pour au aux ce cette demain pense crois'
).split(' '))

export const tokens = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/(\d)[,.](\d{3})\b/g, '$1$2').replace(/(\d+)k\b/g, (_, n) => n + '000')
  .split(/[^a-z0-9]+/).filter(t => t.length > 1 && !STOP.has(t))

const hit = (word: string, text: string[]) => text.some(t => t === word || (word.length >= 5 && t.startsWith(word.slice(0, 5))))

async function search(q: string): Promise<GammaEvent[]> {
  const res = await fetch(`${API}?${new URLSearchParams({ q, limit_per_type: '8', events_status: 'active', keep_closed_markets: '0' })}`)
  if (!res.ok) throw new Error(`Polymarket search ${res.status}`)
  return (await res.json()).events ?? []
}

// ponytail: keyword overlap + volume picks the market; swap in an LLM pick when claims get subtler than names and numbers
export function rank(claim: string, events: GammaEvent[]): Market[] {
  const words = tokens(claim)
  return events.flatMap(e => (e.markets ?? []).filter(m => m.active && !m.closed).map(m => {
    const text = tokens(`${e.title} ${m.question} ${m.groupItemTitle ?? ''}`)
    const bid = m.bestBid ?? 0
    const ask = m.bestAsk ?? 1
    // An empty or very wide book has no real price: show the last traded odds and rank the market down.
    const live = tight(bid, ask)
    const prob = live ? (bid + ask) / 2 : Number(JSON.parse(m.outcomePrices ?? '[0]')[0])
    const settled = prob < 0.02 || prob > 0.98 ? 1 : 0
    return {
      score: words.filter(w => hit(w, text)).length - settled - (live ? 0 : 1) + Math.log10(1 + (m.volume24hr ?? 0)) / 10,
      market: {
        id: m.id, title: m.groupItemTitle ? `${e.title}\n> ${m.groupItemTitle}` : m.question,
        outcomes: JSON.parse(m.outcomes ?? '["Yes","No"]'), bid, ask, prob, ends: (m.endDate ?? '').slice(0, 10),
      },
    }
  })).sort((a, b) => b.score - a.score).slice(0, 5).map(r => r.market)
}

export async function findMarkets(claim: string): Promise<Market[]> {
  const keywords = tokens(claim).join(' ')
  const found = rank(claim, await search(keywords || claim))
  return found.length || keywords === claim ? found : rank(claim, await search(claim))
}
