import { tight } from './words.ts'

export type Market = { id: string; title: string; outcomes: string[]; bid: number; ask: number; prob: number; ends: string }

type GammaMarket = {
  id: string; question: string; groupItemTitle?: string; bestBid?: number; bestAsk?: number; outcomes?: string
  outcomePrices?: string; volume24hr?: number; endDate?: string; active?: boolean; closed?: boolean; sportsMarketType?: string
}
// asked: the single words whose own search brought the event back
export type GammaEvent = { id: string; title: string; markets?: GammaMarket[]; asked?: string[] }

const API = 'https://gamma-api.polymarket.com/public-search'
const DAY = 86_400_000
// A market is only offered when it holds at least this share of what the claim said: below it, the honest answer is "no market on that".
const FLOOR = 0.6

// Words that say nothing about which market is meant. Words for "when" are read by `due` instead.
const STOP = new Set((
  'a an the i you he she it we they them his her its my me your our their im ive id ill youll think that this these those will would wont is are be been being was were ' +
  'am isn aren wasn weren don doesn didn wouldn couldn shouldn hasn haven ain ll ve re do does did done has have had can could should shall might must going gonna gotta go goes get gets got take takes taking make makes win wins winning won beat ' +
  'beats beating lose loses losing to of in on for by at as and or but if so than then not no never ever still just even also too very really quite again another ' +
  'from with without about into over under out off before after during until till at some any all both each more most much many few there here now when ' +
  'what who which how why yes yeah nah ok okay well uh um euh hmm like mean say says said tell telling told know feel see watch look mark words word calling call bet ' +
  'trust convinced sure easy problem contest close point way thing whole stuff one side job things ' +
  'tonight today tomorrow week weekend month year end night vs fc cf fk sk sc ac afc osc ' +
  'je tu il elle on nous vous ils elles le la les un une des de du d l au aux ce cet cette ces mon ma mes ton ta tes son sa ses que qui quoi dont ou et mais donc car ' +
  'ne pas plus jamais est sont sera seront etait ete etre a ont aura avoir va vont vais fait faire en dans pour par sur sous avec sans chez vers avant apres pendant ' +
  'encore deja tres trop bien tout tous toute toutes comme si y ca c j n s t m qu pense crois dis sais vois sur certain tranquille fond gagner gagne battre bat ' +
  'soir demain aujourd hui semaine mois annee an fin'
).split(' '))

// A word of the claim: what was said and, when Polymarket's titles write it another way, those ways.
type Word = { said: string[]; alts: string[][] }
// ponytail: a hand-kept list of common shorthands. Nicknames outside it and implied subjects ("the incumbent") still miss:
// the upgrade is a language model picking among the candidates, on the server.
const ALIAS: Word[] = (
  // US cities and their NBA / NFL teams
  'atlanta=hawks,falcons|boston=celtics|brooklyn=nets|charlotte=hornets|chicago=bulls,bears|cleveland=cavaliers,browns|dallas=mavericks,cowboys|' +
  'denver=nuggets,broncos|detroit=pistons,lions|golden state=warriors|houston=rockets,texans|indiana=pacers|indianapolis=colts|memphis=grizzlies|' +
  'miami=heat,dolphins|milwaukee=bucks|minnesota=timberwolves,vikings|new orleans=pelicans,saints|new york=knicks|oklahoma city=thunder|okc=thunder|' +
  'orlando=magic|philadelphia=76ers,eagles|philly=76ers,eagles|phoenix=suns|portland=trail blazers|sacramento=kings|san antonio=spurs|toronto=raptors|' +
  'utah=jazz|washington=wizards,commanders|arizona=cardinals|baltimore=ravens|buffalo=bills|carolina=panthers|cincinnati=bengals|green bay=packers|' +
  'jacksonville=jaguars|kansas city=chiefs|kc=chiefs|las vegas=raiders|new england=patriots|pittsburgh=steelers|san francisco=49ers|seattle=seahawks|' +
  'tampa bay=buccaneers|tennessee=titans|niners=49ers|sixers=76ers|cavs=cavaliers|mavs=mavericks|wolves=timberwolves|pats=patriots|bucs=buccaneers|' +
  // football clubs, competitions
  'psg=paris saint germain|barca=barcelona|man united=manchester united|man utd=manchester united|man city=manchester city|atleti=atletico madrid|' +
  'juve=juventus|bayern=munchen|super bowl=pro football champion|premier league=epl|ligue des champions=champions league|coupe du monde=world cup|' +
  'nba finals=nba champion|nba title=nba champion|stanley cup=nhl champion|' +
  // money and politics
  'btc=bitcoin|eth=ethereum|sol=solana|aoc=alexandria ocasio cortez|gop=republican|dems=democratic|democrats=democratic|republicans=republican|' +
  'rate cut=decrease|cut=decrease|cuts=decrease|rate hike=increase|hike=increase|hikes=increase|raise rates=increase|basis points=bps|points de base=bps|' +
  // French for the words market titles use most
  'premier ministre=prime minister|presidentielle=presidential election|espagne=spain|allemagne=germany|etats unis=us|royaume uni=uk|russie=russia|' +
  'taux=rates|hausse=increase|remonter=increase|baisse=decrease|baisser=decrease|cessez le feu=ceasefire|guerre=war|entreprise=company|film=movie|ia=ai|' +
  'prochain=next|prochaine=next|janvier=january|fevrier=february|mars=march|avril=april|mai=may|juin=june|juillet=july|aout=august|' +
  'septembre=september|octobre=october|novembre=november|decembre=december'
).split('|').map(pair => { const [said, written] = pair.split('='); return { said: said.split(' '), alts: written.split(',').map(alt => alt.split(' ')) } })

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’-]/g, ' ')
// 55,000 and 55k are 55000; 2.60 is 2p6 and 3.00 is 3, so a decimal stays one word
const numbers = (s: string) => s.replace(/(\d)[,.](?=\d{3}\b)/g, '$1').replace(/(\d+(?:\.\d+)?) ?k\b/g, (_, n) => String(n * 1000))
  .replace(/(\d+)\.(\d+)/g, (_, whole, part) => whole + (part.replace(/0+$/, '') && `p${part.replace(/0+$/, '')}`)).replace(/(\d)(tn|bn|t|b|m)\b/g, '$1')
const keep = (t: string) => (t.length > 1 || /\d/.test(t)) && !STOP.has(t)
const written = (title: string) => [...new Set(numbers(plain(title)).split(/[^a-z0-9]+/).filter(keep))]

export function words(claim: string): Word[] {
  let text = ` ${numbers(plain(claim)).replace(/[^a-z0-9]+/g, ' ')} `
  ALIAS.forEach((a, i) => { text = text.replaceAll(` ${a.said.join(' ')} `, ` =${i} `) })
  const found = new Map<string, Word>()
  for (const t of text.trim().split(' ')) {
    const w = t[0] === '=' ? ALIAS[Number(t.slice(1))] : keep(t) ? { said: [t], alts: [] } : null
    if (w) found.set(w.said.join(' '), w)
  }
  return [...found.values()]
}
// what to ask Polymarket's search for a word: the way its titles write it
const asks = (w: Word) => (w.alts.length ? w.alts : [w.said]).map(a => a.join(' '))

// The same word, its plural, a longer form of it ("iran", "iranian"), or a name the microphone cut short ("saba" for "sabah").
// Anything with a digit has to be the same: 55000 is not 550000.
const singular = (t: string) => (t.length > 3 && /[a-z]s$/.test(t) && !t.endsWith('ss') ? t.slice(0, -1) : t)
function hit(word: string, other: string) {
  const [a, b] = [singular(word), singular(other)]
  if (a === b || /\d/.test(a + b)) return a === b
  return (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) ||
    (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a)))
}
// How much of a word a text holds: all of what was said, or the best share of one written form ("pro football champion").
const share = (w: Word, text: string[]) => Math.max(
  w.said.every(s => text.some(t => hit(s, t))) ? 1 : 0, ...w.alts.map(alt => alt.filter(s => text.some(t => hit(s, t))).length / alt.length))

// When the claim says when, the market that closes then is more likely the one meant: first and last day, counted from today.
// A named day ("today", "friday") is also turned into the words a title uses for it ("November 27").
const DAYS = ['sunday dimanche', 'monday lundi', 'tuesday mardi', 'wednesday mercredi', 'thursday jeudi', 'friday vendredi', 'saturday samedi']
function due(claim: string, now: Date): { days: [number, number]; date?: Word } | null {
  const said = plain(claim)
  const until = (m: number, d: number, y = now.getUTCFullYear()) => Math.round((Date.UTC(y, m, d) - now.getTime()) / DAY)
  const weekday = DAYS.findIndex(names => new RegExp(`\\b(${names.replace(' ', '|')})\\b`).test(said))
  const ahead = /\b(tonight|today|ce soir|aujourd hui)\b/.test(said) ? 0 : /\b(tomorrow|demain)\b/.test(said) ? 1
    : weekday >= 0 ? (weekday - now.getUTCDay() + 7) % 7 : -1
  if (ahead >= 0) {
    const day = new Date(now.getTime() + ahead * DAY)
    return { days: [ahead - 1, ahead + 1], date: { said: [day.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }).toLowerCase(), String(day.getUTCDate())], alts: [] } }
  }
  if (/\b(this week|this weekend|cette semaine|ce week end)\b/.test(said)) return { days: [-1, 7] }
  if (/\b(next year|annee prochaine|an prochain)\b/.test(said)) return { days: [until(11, 31) + 2, until(11, 31) + 366] }
  if (/\b(end of the year|end of this year|year end|new year|fin de l annee|fin d annee)\b/.test(said)) return { days: [until(11, 31) - 2, until(11, 31) + 2] }
  if (/\b(end of the month|end of this month|fin du mois)\b/.test(said)) return { days: [until(now.getUTCMonth() + 1, 0) - 2, until(now.getUTCMonth() + 1, 0) + 2] }
  return null
}

async function search(q: string): Promise<GammaEvent[]> {
  const res = await fetch(`${API}?${new URLSearchParams({ q, limit_per_type: '8', events_status: 'active', keep_closed_markets: '0' })}`)
  if (!res.ok) throw new Error(`Polymarket search ${res.status}`)
  return (await res.json()).events ?? []
}

// Each word of the claim counts once per market, earlier words a little more: the subject comes first when people talk.
// A word found on the market's own item (the team, the threshold, the candidate) counts again. In full for the subject,
// the first word of the claim that names any item at all; by how much of the item it is for the others, or a date item
// ("December 31") would answer every claim that says "December". A draw names both teams: it only counts when a draw was said.
// Then: the market closes when the claim says, it is traded, and it is the game's main market, not a side bet (spread, totals).
// wide: a longer list with no floor, for a reader that can judge the meaning itself (the language model on the server).
export function rank(claim: string, events: GammaEvent[], now = new Date(), wide = false): Market[] {
  const when = due(claim, now)
  const said = [...words(claim), ...(when?.date ? [when.date] : [])]
  const draw = /\b(draw|tie|nul)\b/.test(plain(claim))
  const open = events.flatMap(e => (e.markets ?? []).filter(m => m.active && !m.closed).map(m => {
    const outcomes: string[] = JSON.parse(m.outcomes ?? '["Yes","No"]')
    const item = written(`${m.groupItemTitle ?? ''} ${outcomes[0] === 'Yes' ? '' : outcomes.join(' ')}`)
    return { e, m, outcomes, item: draw || item[0] !== 'draw' ? item : [], around: written(`${e.title} ${m.question}`) }
  }))
  const subject = said.find(w => open.some(c => share(w, c.item) === 1))
  const scored = open.map(({ e, m, outcomes, item, around }) => {
    let score = 0
    let onItem = 0
    let held = 0
    let all = 0
    said.forEach((w, i) => {
      const weight = 2 - i / said.length
      const here = share(w, [...item, ...around])
      if (w !== when?.date) { all += weight; held += weight * here }
      // found nowhere, but Polymarket's own search brought the event back for it: it knows a link the title does not spell out
      score += weight * (here || (asks(w).some(q => e.asked?.includes(q)) ? 0.5 : 0))
      const forms = [...w.said, ...w.alts.flat()]
      const much = w === subject ? 1 : item.filter(t => forms.some(f => hit(f, t))).length / Math.max(1, item.length)
      onItem = Math.max(onItem, weight * share(w, item) * much)
    })
    const bid = m.bestBid ?? 0
    const ask = m.bestAsk ?? 1
    // An empty or very wide book has no real price, so no bet can be sized against it: such a market is not offered.
    const live = tight(bid, ask)
    const prob = (bid + ask) / 2
    const days = m.endDate ? (new Date(m.endDate).getTime() - now.getTime()) / DAY : NaN
    return {
      // priced at all or nothing, a market is over in all but name (an hourly window that has passed, a decided race)
      event: e.id, fits: live && prob > 0.005 && prob < 0.995 && (wide || held >= FLOOR * all),
      score: score + 2 * onItem + (when && days >= when.days[0] && days <= when.days[1] ? 1 : 0) + Math.log10(1 + (m.volume24hr ?? 0)) / 5
        - (prob < 0.02 || prob > 0.98 ? 1 : 0) - ((m.sportsMarketType ?? 'moneyline') === 'moneyline' ? 0 : 2),
      market: {
        id: m.id, title: m.groupItemTitle ? `${e.title}\n> ${m.groupItemTitle}` : m.question,
        outcomes, bid, ask, prob, ends: (m.endDate ?? '').slice(0, 10),
      },
    }
  }).filter(r => r.fits).sort((a, b) => b.score - a.score)
  // at most two markets per event: the tap that says "wrong question" should reach another question
  const [each, most] = wide ? [3, 12] : [2, 5]
  return scored.filter((r, i) => scored.slice(0, i).filter(x => x.event === r.event).length < each).slice(0, most).map(r => r.market)
}

// Polymarket's search answers a name far better than a sentence, so it is asked the key words together, then one by one.
export function queries(claim: string) {
  const said = words(claim)
  // names first, in the order said, then the written forms of shorthands
  const singles = [...said.filter(w => !w.alts.length), ...said.filter(w => w.alts.length)].flatMap(asks).filter(q => q.length > 2 && !/^\d/.test(q)).slice(0, 7)
  return said.length ? [...new Set([said.map(w => w.said.join(' ')).join(' '), ...singles])] : [claim]
}

// Every event the searches bring back, once, each with the searches that found it (the first one, the whole claim, aside).
export async function gather(asked: string[]): Promise<GammaEvent[]> {
  const answers = await Promise.allSettled(asked.map(search))
  const failed = answers.find(a => a.status === 'rejected')
  if (failed && answers.every(a => a.status === 'rejected')) throw failed.reason
  const events = new Map<string, GammaEvent>()
  answers.forEach((a, i) => {
    for (const e of a.status === 'fulfilled' ? a.value : []) {
      const known = events.get(e.id) ?? { ...e, asked: [] }
      if (i > 0 || asked.length === 1) known.asked!.push(asked[i])
      events.set(e.id, known)
    }
  })
  return [...events.values()]
}

// By key words alone: what the glasses do by themselves when no server answers.
export const findMarkets = async (claim: string) => rank(claim, await gather(queries(claim)))
