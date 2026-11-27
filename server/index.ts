// League server: Telegram group bot + event feed for the glasses. Run with `npm run server`.
// ponytail: one wearer, one group, JSON file, long polling. Add pairing codes, a database and a webhook to host it for strangers.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, settle, sideName, STAKE, standings, worth, type Call, type League, type Position, type Quote, type Side } from '../src/league.ts'
import { answerWord, betLine, details, pct, profit, resolved, tight, what } from '../src/words.ts'
import { findMarkets, type Market } from '../src/polymarket.ts'
import { transcribe } from './speech.ts'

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

const money = (n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n)}`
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

// Markets a test run has closed itself, with the outcome it named (/dev/close, dry run only).
const closed = new Map<string, Side>()
// ponytail: a closed market counts as resolved to its leading outcome; read umaResolutionStatus if disputes ever matter
async function quote(marketId: string): Promise<Quote & { last: number; ends: string; volume: number }> {
  const m = await (await fetch(`${GAMMA}/markets/${marketId}`)).json()
  const yes = Number(JSON.parse(m.outcomePrices ?? '[0.5]')[0])
  return {
    bid: m.bestBid ?? 0, ask: m.bestAsk ?? 1, outcome: closed.get(marketId) ?? (m.closed ? (yes > 0.5 ? 'YES' : 'NO') : undefined),
    last: yes, ends: (m.endDate ?? '').slice(0, 10), volume: m.volume24hr ?? 0,
  }
}

// The questions a search offered, kept so a button only has to carry an id.
const offered = new Map<string, Market>()
async function search(words: string) {
  const found = await findMarkets(words)
  for (const m of found) offered.set(m.id, m)
  return found
}
const asking = (m: Market) => `${m.question}\nPolymarket says ${pct(m.prob)}${what(m.outcomes)}.`

// The card is one message for the whole group, in plain words. Market numbers live behind Details.
const sentence = (c: Call) => (c.question ?? c.title).replace('\n> ', ': ') // calls stored before questions were kept have a title only
function card(c: Call) {
  const line = (p: Position) => !c.outcome ? betLine(p, c.outcomes)
    : `${answerWord(p.side, c.outcomes)}, ${p.side === c.outcome ? `won $${profit(p)}` : `lost $${p.stake}`}`
  return [
    `${c.by ? `${c.by} asked` : `${wearerName()} asks`}: ${sentence(c)}`,
    `Polymarket said ${pct(c.marketProb)}${what(c.outcomes)}.`,
    '',
    ...c.positions.map(p => `${p.name}: ${line(p)}`),
    '',
    c.outcome ? `${resolved(c.outcome, c.outcomes)}.` : 'Play money, real Polymarket percentages. What do you say?',
  ].join('\n')
}
const buttons = (c: Call) => (c.outcome ? { inline_keyboard: [] } : {
  inline_keyboard: [
    [{ text: answerWord('YES', c.outcomes), callback_data: `y:${c.id}` }, { text: answerWord('NO', c.outcomes), callback_data: `n:${c.id}` }],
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
      push('settled', { question: sentence(c), text: resolved(outcome, c.outcomes), pnl: mine ? (mine.side === outcome ? Number(profit(mine)) : -mine.stake) : null })
    }
  }
  return standings(league, quotes)
}
const board = (rows: Awaited<ReturnType<typeof table>>) =>
  rows.length ? ['League (play money)', ...rows.map((r, i) => `${i + 1}. ${r.name}  ${money(r.pnl)}`)].join('\n') : 'No positions yet.'

async function snapshot() {
  const rows = await table()
  const rank = rows.findIndex(r => r.player === wearerId())
  return {
    rank: rank + 1, of: rows.length, pnl: rows[rank]?.pnl ?? 0, open: league.calls.filter(c => !c.outcome).length,
    rows: rows.slice(0, 5).map(r => ({ name: r.name, pnl: r.pnl, me: r.player === wearerId() })),
  }
}

const clients = new Set<ServerResponse>()
const push = (type: string, data: unknown) => { for (const res of clients) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`) }
const pushState = async () => push('state', await snapshot())

// /call and a few words: the bot offers up to three questions, and whoever taps one sends it to the glasses.
async function called(chatId: number, from: string, words: string) {
  if (!words) return void await tg('sendMessage', { chat_id: chatId, text: 'Add a few words after /call, like /call arsenal league.' })
  const found = await search(words)
  if (!found.length) return void await tg('sendMessage', { chat_id: chatId, text: `No Polymarket question found for "${words}". Try other words.` })
  await tg('sendMessage', {
    chat_id: chatId, text: `${from}, which question?`,
    reply_markup: { inline_keyboard: found.map(m => [{ text: `${m.title} · ${pct(m.prob)}${what(m.outcomes)}`, callback_data: `q:${m.id}` }]) },
  })
  return found
}

// The list of questions becomes the question itself, waiting for the wearer; their answer will turn it into the card.
async function picked(marketId: string, from: string, messageId?: number) {
  const market = offered.get(marketId)
  if (!market) return 'That list is too old. Send /call again.'
  if (messageId && league.chatId) await tg('editMessageText', { chat_id: league.chatId, message_id: messageId, text: `${from} asks: ${asking(market)}\n\nWaiting for ${wearerName()}...` })
  push('question', { from, market, messageId })
  return `Sent to ${wearerName()}'s glasses.`
}

// The wearer's answer opens the call, at the price of this very moment.
type Answer = { market: Market; side: Side; by: string; messageId?: number }
async function answer(a: Answer) {
  const q = await quote(a.market.id)
  const call: Call = {
    id: league.calls.length + 1, marketId: a.market.id, title: a.market.title, question: a.market.question, outcomes: a.market.outcomes,
    by: a.by, marketProb: tight(q.bid, q.ask) ? (q.bid + q.ask) / 2 : a.market.prob, positions: [],
  }
  const position = join(league, call, wearerId(), wearerName(), a.side, q, STAKE)
  if (!position) return { posted: false }
  league.calls.push(call)
  if (league.chatId) {
    call.messageId = a.messageId
    if (a.messageId) await redraw(call)
    else call.messageId = (await tg('sendMessage', { chat_id: league.chatId, text: card(call), reply_markup: buttons(call) }))?.message_id
  }
  save()
  await pushState()
  return { posted: Boolean(league.chatId && call.messageId != null), position }
}

async function counter(callId: number, player: string, name: string, side: Side) {
  const call = league.calls.find(c => c.id === callId)
  if (!call) return 'That question is gone.'
  const position = join(league, call, player, name, side, await quote(call.marketId), STAKE)
  if (!position) {
    if (call.outcome) return 'Already resolved.'
    return call.positions.some(p => p.player === player) ? 'You are already in on this one.' : 'No price on that side right now.'
  }
  save()
  await redraw(call)
  push('counter', { name, side, answer: answerWord(side, call.outcomes), stake: position.stake, question: sentence(call), same: side === call.positions[0].side })
  await pushState()
  return `You're in: ${betLine(position, call.outcomes)}`
}

// What the Details button shows, to the one person who pressed it.
async function detailsOf(callId: number, player: string) {
  const call = league.calls.find(c => c.id === callId)
  if (!call) return 'That question is gone.'
  if (call.outcome) return `Resolved ${sideName(call.outcome, call.outcomes)}.`
  const q = await quote(call.marketId)
  const p = call.positions.find(x => x.player === player)
  return details({ ...q, outcomes: call.outcomes, mine: p && { side: p.side, shares: p.shares, price: p.price, worth: worth(p, q) } })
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
      await tg('sendMessage', { chat_id: m.chat.id, text: `${m.from.first_name}'s glasses are in. Ask them something: /call and a few words, like /call arsenal league.` })
      await pushState()
    } else if (m.chat.id !== league.chatId) return
    else if (command === '/league') await tg('sendMessage', { chat_id: m.chat.id, text: board(await table()) })
    else if (command === '/call') await called(m.chat.id, m.from.first_name, m.text.replace(/^\/call(@\w+)?\s*/, '').trim())
  }
  const q = u.callback_query
  if (q?.data) {
    const [kind, id] = q.data.split(':')
    const who = String(q.from.id)
    // always answer: an unanswered button keeps spinning on the presser's phone
    // cards posted before the buttons said "more" and "less" still carry "same side as the wearer" (s) and "other side" (o)
    const opener = league.calls.find(c => c.id === Number(id))?.positions[0]?.side ?? 'YES'
    const side: Side = kind === 'y' || (kind === 's') === (opener === 'YES') && kind !== 'n' ? 'YES' : 'NO'
    const text = await (kind === 'q' ? picked(id, q.from.first_name, q.message?.message_id)
      : kind === 'd' ? detailsOf(Number(id), who) : counter(Number(id), who, q.from.first_name, side))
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
    if (path === '/search' && req.method === 'POST') out = { markets: await search(String(body.words ?? '')) }
    else if (path === '/answer' && req.method === 'POST') out = await answer(body)
    else if (path === '/skip' && req.method === 'POST') {
      if (body.messageId && league.chatId) await tg('editMessageText', { chat_id: league.chatId, message_id: body.messageId, text: `${wearerName()} passed on: ${body.question}` })
      out = { ok: true }
    } else if (path === '/league') out = { text: board(await table()) }
    // Local stand-ins for Telegram, used to test without a bot token.
    else if (path === '/dev/call' && req.method === 'POST') out = { markets: await called(league.chatId ?? 1, body.from, body.words) }
    else if (path === '/dev/pick' && req.method === 'POST') out = { text: await picked(body.marketId, body.from, body.messageId) }
    else if (path === '/dev/counter' && req.method === 'POST') out = { text: await counter(body.callId, body.player, body.name, body.side) }
    else if (path === '/dev/details' && req.method === 'POST') out = { text: await detailsOf(body.callId, body.player) }
    else if (path === '/dev/close' && req.method === 'POST' && !TOKEN) {
      closed.set(String(body.marketId), body.outcome === 'YES' ? 'YES' : 'NO')
      await pushState()
      out = { ok: true }
    }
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
