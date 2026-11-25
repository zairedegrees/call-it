// Market choice with a small language model running on this machine (Ollama), for what key words cannot see:
// nicknames, implied subjects, and whether a market asks the same question as the claim. No API key.
// Without Ollama or the model, the key-word choice of src/polymarket.ts stands.
import { findMarkets, gather, queries, rank, type Market } from '../src/polymarket.ts'
import { flat } from '../src/words.ts'

const LLM = process.env.LLM_URL ?? 'http://127.0.0.1:11434'
const MODEL = process.env.LLM_MODEL ?? 'gemma3:4b'

const SEARCH = `You help find the prediction market that matches something a person just said. Rewrite it as search phrases for the Polymarket website.
- Give 1 to 4 phrases of 1 to 4 words each, in English.
- Replace nicknames and indirect wording with the official name: "the Gunners" is Arsenal, "the greenback" is US dollar, "Big Blue" is IBM, "the Oval Office" is US president.
- Name the subject first, then the event or the measure: "Arsenal Premier League", "Bitcoin price", "Fed decision December", "France presidential election".
- No opinions, no filler words.`

const PICK = (today: string) => `A person made a claim. You get a numbered list of open prediction markets. Choose the markets that ask the same question as the claim: betting on that market, for or against, is betting on whether the claim comes true.
- Same subject and same event. A market about the same person or team but another event does not match: "X will win the league" does not match "X finishes in the top 4".
- The claim may say the opposite of the market's title and still match: a claim that something will not happen matches the market that asks whether it will.
- When the claim gives a date, a deadline or a number, choose the market with that date or number. Today is ${today}.
- When no market asks the claim's question, answer with an empty list. Never choose a market only because it shares a name with the claim.
Answer with the numbers of the matching markets, best first, at most 3.`

// A small model always finds something to choose. Asked about one market at a time, it can say no.
const SAME = `You check whether a prediction market is about the same thing as a claim someone made.
Answer yes when the market asks about the same subject and the same event as the claim, even when the claim uses a nickname or another language, or says the opposite of the market's title. A neighbouring deadline or threshold is still yes.
Answer no when the claim is about a private or everyday matter that no public market covers, or when the market only shares a word or a name with the claim and asks about a different event.
Claim "the Gunners take the title" and market "EPL: 2027 Champion: Arsenal": yes.
Claim "my landlord will raise the rent" and market "Fed rate hike in December?": no.
Claim "Musk will buy a football club" and market "Elon Musk # tweets this week?": no.`

async function ask<T>(system: string, user: string, format: object): Promise<T> {
  const res = await fetch(`${LLM}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      model: MODEL, stream: false, format, keep_alive: '30m', options: { temperature: 0 },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  })
  if (!res.ok) throw new Error(`language model ${res.status}`)
  return JSON.parse((await res.json()).message.content)
}
const list = (of: string) => ({ type: 'object', properties: { [of]: { type: 'array', items: { type: of === 'matches' ? 'integer' : 'string' } } }, required: [of] })

// The model answers with numbers from the list it was shown: keep the ones that exist, once each.
export const chosen = <T>(matches: number[], candidates: T[]) => [...new Set(matches)].map(n => candidates[n - 1]).filter(Boolean)

export async function pickMarkets(claim: string, now = new Date()): Promise<Market[]> {
  try {
    const { searches } = await ask<{ searches: string[] }>(SEARCH, claim, list('searches'))
    const named = searches.filter(s => typeof s === 'string' && s.trim()).slice(0, 4)
    // the model's names are searched too, and count as words of the claim: it is the list of shorthands that needs no upkeep
    const candidates = rank(`${named.join(' ')} ${claim}`, await gather([...queries(claim), ...named]), now, true)
    if (!candidates.length) return []
    const line = (m: Market) => `${flat(m.title)}${m.outcomes[0] === 'Yes' ? '' : ` (${m.outcomes.join(' or ')})`}, closes ${m.ends}`
    const shown = candidates.map((m, i) => `${i + 1}. ${line(m)}`).join('\n')
    const today = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    const { matches } = await ask<{ matches: number[] }>(PICK(today), `Claim: ${claim}\n\nMarkets:\n${shown}`, list('matches'))
    // Measured: asking it to explain itself before answering, or keeping the key-word order among its picks, both did worse.
    const picked = chosen(matches, candidates).slice(0, 3)
    const same = await Promise.all(picked.map(m => ask<{ same: boolean }>(SAME, `Claim: ${claim}\nMarket: ${line(m)}`, { type: 'object', properties: { same: { type: 'boolean' } }, required: ['same'] })))
    return picked.filter((_, i) => same[i].same)
  } catch (e) {
    console.error('no language model answer, key words only:', String(e))
    return findMarkets(claim)
  }
}

// Load the model before the first claim, and say at start which way markets will be chosen.
export const warm = () => ask(SEARCH, 'Arsenal will win the league', list('searches'))
  .then(() => console.log(`markets chosen with ${MODEL} on this machine`), e => console.log(`markets chosen by key words (${MODEL} not reachable: ${String(e)})`))
