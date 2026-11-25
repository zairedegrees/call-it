// League server: Telegram group bot + event feed for the glasses. Run with `npm run server`.
// ponytail: one wearer, one group, JSON file, long polling. Add pairing codes, a database and a webhook to host it for strangers.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cashOf, join, settle, sideName, standings, worth, type Call, type League, type Quote, type Side } from '../src/league.ts'
import { betLine, details, flat, pct, resolved, stakeLine, what } from '../src/words.ts'
import { transcribe } from './speech.ts'
import { pickMarkets, warm } from './pick.ts'

try { process.loadEnvFile('.env.local') } catch { /* no env file: dry run */ }
const TOKEN = process.env.TELEGRAM_BOT_TOKEN
const PORT = Number(process.env.PORT ?? 8787)
const FILE = process.env.LEAGUE_FILE ?? '.data/league.json'
const GAMMA = 'https://gamma-api.polymarket.com'
const STT = process.env.STT_URL ?? 'http://127.0.0.1:8178' // whisper-server, started by `npm run stt`
const GLASSES = 'glasses' // wearer id until someone sends /glasses in the group

const league: League = (() => {
  try { return JSON.parse(readFileSync(FILE, 'utf8')) } catch { return { names: {}, cash: {}, calls: [] } }
})()
const save = () => { mkdirSync('.data', { recursive: true }); writeFileSync(FILE, JSON.stringify(league, null, 2)) }

const money =(n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n)}`
const wearerId = () => league.wearer ?? GLASSES
const wearerName = () => league.names[wearerId()] ?? 'Glasses'

// Never log the request URL: it carries the bot token.
async function tg(method: string, body: object): Promise<any> {
  if (!TOKEN) { console.log(`[dry run] ${method} ${JSON.stringify(body)}`); return method === 'getUpdates' ? [] : { message_id: 1 } }
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!data.ok) console.error(`telegram ${method} failed: ${data.description}`)
  return data.result
}

// ponytail: a closed market counts as resolved to its leading outcome; read umaResolutionStatus if disputes ever matter
async function quote(marketId: string): Promise<Quote & { last: number; ends: string; volume: number }> {
  const m = await (await fetch(`${GAMMA}/markets/${marketId}`)).json()
  const yes = Number(JSON.parse(m.outcomePrices ?? '[0.5]')[0])
  return {
    bid: m.bestBid ?? 0, ask: m.bestAsk ?? 1, outcome: m.closed ? (yes > 0.5 ? 'YES' : 'NO') : undefined,
    last: yes, ends: (m.endDate ?? '').slice(0, 10), volume: m.volume24hr ?? 0,
  }
}

// The card is one message for the whole group: it stays in plain words. Market numbers live behind Details.
function card(c: Call) {
  const line =(p: Call['positions'][number]) => !c.outcome ? betLine(p, c.outcomes, false, c.title)[0]
    : `${stakeLine(p, c.outcomes, false, c.title)}${p.side === c.outcome ? `, won $${Math.round(p.shares - p.stake)}` : ', lost'}`
  return [
    ...(c.claim ? [`${c.by || 'Claim'}: "${c.claim}"`, ''] : []),
    `${wearerName()} says ${pct(c.you)}${what(c.outcomes)}. Polymarket says ${pct(c.marketProb)}.`,
    flat(c.title),
    '',
    ...c.positions.map(p => `${p.name}: ${line(p)}`),
    '',
    c.outcome ? `${resolved(sideName(c.outcome, c.outcomes), false)}.` : 'Play money, real Polymarket percentages.',
  ].join('\n')
}
const buttons = (c: Call) => (c.outcome ? { inline_keyboard: [] } : {
  inline_keyboard: [
    [{ text: 'Take the other side', callback_data: `o:${c.id}` }, { text: `I'm with ${wearerName()}`, callback_data: `s:${c.id}` }],
    [{ text: 'Details', callback_data: `d:${c.id}` }],
  ],
})
const redraw = (c: Call) => c.messageId && league.chatId
  ? tg('editMessageText', { chat_id: league.chatId, message_id: c.messageId, text: card(c), reply_markup: buttons(c) })
  : undefined

async function table() {
  const quotes: Record<string, Quote> = {}
  await Promise.all(league.calls.filter(c => !c.outcome).slice(-12).map(async c => {
    try { quotes[c.marketId] = await quote(c.marketId) } catch { /* unreachable: standings fall back to cost */ }
  }))
  for (const c of league.calls) {
    const outcome = quotes[c.marketId]?.outcome
    if (outcome && !c.outcome) {
      settle(league, c, outcome)
      save()
      await redraw(c)
      const mine = c.positions.find(p => p.player === wearerId())
      push('settled', { title: c.title, outcome: sideName(outcome, c.outcomes), pnl: mine ? Math.round((mine.side === outcome ? mine.shares : 0) - mine.stake) : null })
    }
  }
  return standings(league, quotes)
}
const board = (rows: Awaited<ReturnType<typeof table>>) =>
  rows.length ? ['League (play money)',...rows.map((r, i) => `${i + 1}. ${r.name}  ${money(r.pnl)}`)].join('\n') : 'No positions yet.'

async function snapshot() {
  const rows = await table()
  const rank = rows.findIndex(r => r.player === wearerId())
  return {
    rank: rank + 1, of: rows.length, pnl: rows[rank]?.pnl ?? 0, open: league.calls.filter(c => !c.outcome).length,
    cash: Math.round(cashOf(league, wearerId())),
    rows: rows.slice(0, 5).map(r => ({ name: r.name, pnl: r.pnl, me: r.player === wearerId() })),
  }
}

const clients = new Set<ServerResponse>()
const push = (type: string, data: unknown) => { for (const res of clients) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`) }
const pushState = async () => push('state', await snapshot())

type Opening = { claim: string; by: string; you: number; market: { id: string; title: string; outcomes?: string[]; bid: number; ask: number; prob: number }; ticket: { side: Side; stake: number } }
async function open(o: Opening) {
  const call: Call = { id: league.calls.length + 1, marketId: o.market.id, title: o.market.title, outcomes: o.market.outcomes, claim: o.claim, by: o.by, marketProb: o.market.prob, you: o.you, positions: [] }
  if (!join(league, call, wearerId(), wearerName(), o.ticket.side, o.market, o.ticket.stake)) return null
  league.calls.push(call)
  if (league.chatId) call.messageId = (await tg('sendMessage', { chat_id: league.chatId, text: card(call), reply_markup: buttons(call) }))?.message_id
  save()
  await pushState()
  return call
}

async function counter(callId: number, player: string, name: string, same: boolean) {
  const call = league.calls.find(c => c.id === callId)
  if (!call) return 'That call is gone.'
  const opener = call.positions[0]
  const side: Side = same === (opener.side === 'YES') ? 'YES' : 'NO'
  const position = join(league, call, player, name, side, await quote(call.marketId), opener.stake)
  if (!position) {
    if (call.outcome) return 'Already resolved.'
    return call.positions.some(p => p.player === player) ? 'You are already in on this one.' : 'No price on that side right now.'
  }
  save()
  await redraw(call)
  const label = sideName(side, call.outcomes)
  push('counter', { name, side: label, stake: position.stake, price: position.price, shares: position.shares, title: call.title, same, against: sideName(opener.side, call.outcomes) })
  await pushState()
  return `You're in: ${betLine(position, call.outcomes, false, call.title)[0]}`
}

// What the Details button shows, to the one person who pressed it.
async function detailsOf(callId: number, player: string) {
  const call = league.calls.find(c => c.id === callId)
  if (!call) return 'That call is gone.'
  if (call.outcome) return `Resolved ${sideName(call.outcome, call.outcomes)}.`
  const q = await quote(call.marketId)
  const p = call.positions.find(x => x.player === player)
  return details({ ...q, outcomes: call.outcomes, mine: p && { side: p.side, shares: p.shares, price: p.price, worth: worth(p, q) } })
}

function claimed(from: string, raw: string) {
  const text = raw.replace(/^\/call(@\w+)?\s*/, '').trim()
  if (text && !text.startsWith('/')) push('claim', { from, text })
}

async function handle(u: any) {
  const m = u.message
  if (m?.text && !m.from.is_bot) {
    const who = String(m.from.id)
    const command = m.text.split(/[\s@]/)[0]
    if (command === '/glasses') {
      league.wearer = who
      league.chatId = m.chat.id
      league.names[who] = m.from.first_name
      save()
      await tg('sendMessage', { chat_id: m.chat.id, text: `${m.from.first_name}'s glasses are in. Say something bold in here, or /call a claim.` })
      await pushState()
    } else if (m.chat.id !== league.chatId) return
    else if (command === '/league') await tg('sendMessage', { chat_id: m.chat.id, text: board(await table()) })
    else claimed(m.from.first_name, m.text)
  }
  const q = u.callback_query
  if (q?.data) {
    const [kind, id] = q.data.split(':')
    const who = String(q.from.id)
    // always answer: an unanswered button keeps spinning on the presser's phone
    const text = await (kind === 'd' ? detailsOf(Number(id), who) : counter(Number(id), who, q.from.first_name, kind === 's'))
      .catch(e => { console.error('button failed:', String(e)); return 'Polymarket is unreachable right now.' })
    await tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: kind === 'd' })
  }
}

async function poll() {
  for (let offset = 0; ;) {
    try {
      const updates = (await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] })) ?? []
      for (const u of updates) {
        offset = u.update_id + 1
        await handle(u).catch(e => console.error('update failed:', String(e)))
      }
    } catch (e) {
      console.error('poll failed:', String(e))
      await new Promise(r => setTimeout(r, 3000))
    }
  }
}

const bytes = (req: IncomingMessage) => new Promise<Buffer>(resolve => { const parts: Buffer[] = []; req.on('data', c => parts.push(c)); req.on('end', () => resolve(Buffer.concat(parts))) })

createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'content-type')
  if (req.method === 'OPTIONS') return void res.end()
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return void res.write(`event: state\ndata: ${JSON.stringify(await snapshot())}\n\n`)
    }
    // The glasses send the recording here and never talk to the speech-to-text engine themselves.
    if (path === '/stt' && req.method === 'POST') {
      res.setHeader('content-type', 'application/json')
      return void res.end(JSON.stringify({ text: await transcribe(await bytes(req), STT) }))
    }
    const body = req.method === 'POST' ? JSON.parse((await bytes(req)).toString() || '{}') : {}
    let out: unknown
    if (path === '/position' && req.method === 'POST') out = { posted: Boolean((await open(body))?.messageId != null && league.chatId) }
    else if (path === '/markets' && req.method === 'POST') out = { markets: await pickMarkets(String(body.claim ?? '')) }
    else if (path === '/league') out = { text: board(await table()) }
    // Local stand-ins for Telegram, used to test without a bot token.
    else if (path === '/dev/claim' && req.method === 'POST') out = (claimed(body.from, body.text), { ok: true })
    else if (path === '/dev/counter' && req.method === 'POST') out = { text: await counter(body.callId, body.player, body.name, Boolean(body.same)) }
    else if (path === '/dev/details' && req.method === 'POST') out = { text: await detailsOf(body.callId, body.player) }
    else return void res.writeHead(404).end()
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(out))
  } catch (e) {
    console.error(`${path} failed:`, String(e))
    res.writeHead(500).end()
  }
}).listen(PORT, () => console.log(`league server on :${PORT}, telegram ${TOKEN ? 'live' : 'dry run (no TELEGRAM_BOT_TOKEN in .env.local)'}`))

// Re-price open calls every minute: settles resolved markets and refreshes the standing on the glasses.
setInterval(() => pushState().catch(e => console.error('refresh failed:', String(e))), 60_000)

if (TOKEN) poll()
warm()
