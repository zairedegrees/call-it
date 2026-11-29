// League server: one Telegram bot for any number of groups, and the event feed of the glasses paired with each. Run with `npm run server`.
// ponytail: one process, one JSON file, long polling, one wearer per group. Past a few hundred groups: a database and a webhook.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'
import { cashOf, join, settle, sideName, STAKE, standings, worth, type Call, type League, type Position, type Quote, type Side } from '../src/league.ts'
import { answerWord, betLine, details, money, pct, profit, purse, resolved, tight, what } from '../src/words.ts'
import { findMarkets, type Market } from '../src/polymarket.ts'
import { transcribe } from './speech.ts'

try { process.loadEnvFile('.env.local') } catch { /* no env file: dry run */ }
const TOKEN = process.env.TELEGRAM_BOT_TOKEN
const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.LEAGUE_HOST ?? '127.0.0.1' // this machine only; 0.0.0.0 lets a phone on the same network reach it
const FILE = process.env.LEAGUE_FILE ?? '.data/league.json'
const GAMMA = 'https://gamma-api.polymarket.com'
const STT = process.env.STT_URL ?? 'http://127.0.0.1:8178' // whisper-server, started by `npm run stt`
const TRANSLATE = process.env.STT_TRANSLATE === '1' // words said in another language are searched in English: needs a full Whisper model

// One league per Telegram chat. key: the secret of the glasses paired with it, which is all that lets an app act for its wearer.
// unseen: results that settled while those glasses were closed, shown when they open.
type Group = League & { chatId: number; wearer: string; key?: string; unseen?: unknown[] }
const leagues = new Map<number, Group>()
try {
  const stored = JSON.parse(readFileSync(FILE, 'utf8'))
  // a file written when a server held a single league is that league, bare
  for (const l of stored.leagues ?? [stored]) if (l.chatId != null && l.wearer) leagues.set(l.chatId, l)
} catch (e) {
  // no file: a first run. A file that cannot be read stops the server: starting empty would write over every league.
  if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
}
// written beside the file, then put in its place: a crash in the middle leaves the last good one
const save = () => {
  mkdirSync(dirname(FILE), { recursive: true })
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ leagues: [...leagues.values()] }, null, 2))
  renameSync(`${FILE}.tmp`, FILE)
}
const paired = (key?: string) => (key ? [...leagues.values()].find(l => l.key === key) : undefined)
const wearerName = (l: Group) => l.names[l.wearer] ?? 'Glasses'
// A Map that forgets its oldest entry instead of growing for ever.
const room = <K, V>(m: Map<K, V>, most = 5000) => { while (m.size >= most) m.delete(m.keys().next().value!); return m }

// Never log the request URL: it carries the bot token.
async function tg(method: string, body: object): Promise<any> {
  if (!TOKEN) { console.log(`[dry run] ${method} ${JSON.stringify(body)}`); return method === 'getUpdates' ? [] : { message_id: 1 } }
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(method === 'getUpdates' ? 40_000 : 15_000),
  })
  const data = await res.json()
  if (!data.ok) console.error(`telegram ${method} failed: ${data.description}`)
  return data.result
}
const BOT: string | undefined = TOKEN ? (await tg('getMe', {}))?.username : undefined

// Markets a test run has closed itself, with the outcome it named (/dev/close).
const closed = new Map<string, Side>()
// A closed market settles once its price says who won: 1 or 0. Closed but still priced in between, it waits.
// ponytail: one that ends at 50/50 or is voided never settles here; read umaResolutionStatus and refund when that matters
async function quote(marketId: string): Promise<Quote & { last: number; ends: string; volume: number }> {
  const m = await (await fetch(`${GAMMA}/markets/${encodeURIComponent(marketId)}`, { signal: AbortSignal.timeout(8000) })).json()
  const yes = Number(JSON.parse(m.outcomePrices ?? '[0.5]')[0])
  return {
    bid: m.bestBid ?? 0, ask: m.bestAsk ?? 1, outcome: closed.get(marketId) ?? (m.closed ? (yes >= 0.99 ? 'YES' : yes <= 0.01 ? 'NO' : undefined) : undefined),
    last: yes, ends: (m.endDate ?? '').slice(0, 10), volume: m.volume24hr ?? 0,
  }
}

// The questions a search offered, kept so a button only has to carry an id.
const offered = new Map<string, Market>()
async function search(words: string) {
  const found = await findMarkets(words.slice(0, 200))
  for (const m of found) room(offered).set(m.id, m)
  return found
}
const asking = (m: Market) => `${m.question}\nPolymarket says ${pct(m.prob)}${what(m.outcomes)}.`

// The card is one message for the whole group, in plain words. Market numbers live behind Details.
function card(l: Group, c: Call) {
  const line = (p: Position) => !c.outcome ? betLine(p, c.outcomes)
    : `${answerWord(p.side, c.outcomes)}, ${p.side === c.outcome ? `won $${profit(p)}` : `lost $${p.stake}`}`
  return [
    `${c.by ? `${c.by} asked` : `${wearerName(l)} asks`}: ${c.question}`,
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
const redraw = (l: Group, c: Call) => c.messageId
  ? tg('editMessageText', { chat_id: l.chatId, message_id: c.messageId, text: card(l, c), reply_markup: buttons(c) })
  : undefined

// The glasses that are listening, each with the chat of its league.
const clients = new Map<ServerResponse, number>()
const write = (res: ServerResponse, type: string, data: unknown) => { if (!res.writableEnded) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`) }
const push = (l: Group, type: string, data: unknown) => { for (const [res, chatId] of clients) if (chatId === l.chatId) write(res, type, data) }
const listening = (l: Group) => [...clients.values()].includes(l.chatId)

async function table(l: Group) {
  const quotes: Record<string, Quote> = {}
  // ponytail: every open question of the league is asked again each time. A player's play money caps how many there can be.
  await Promise.all([...new Set(l.calls.filter(c => !c.outcome).map(c => c.marketId))].map(async id => {
    try { quotes[id] = await quote(id) } catch { /* unreachable: standings fall back to cost */ }
  }))
  for (const c of l.calls) {
    const outcome = quotes[c.marketId]?.outcome
    if (outcome && !c.outcome) {
      settle(l, c, outcome)
      const mine = c.positions.find(p => p.player === l.wearer)
      const result = { question: c.question, text: resolved(outcome, c.outcomes), pnl: mine ? (mine.side === outcome ? Number(profit(mine)) : -mine.stake) : null }
      if (!listening(l)) l.unseen = [result] // the glasses show one notice at a time: the latest is the one kept
      save()
      await redraw(l, c)
      // an edited card rings nobody's phone: the result is also said in a message of its own, under the card
      if (c.messageId) await tg('sendMessage', {
        chat_id: l.chatId, reply_parameters: { message_id: c.messageId, allow_sending_without_reply: true },
        text: [`Settled: ${c.question}`, `${resolved(outcome, c.outcomes)}.`, '', ...c.positions.map(p => `${p.name} ${p.side === outcome ? `won $${profit(p)}` : `lost $${p.stake}`}`)].join('\n'),
      })
      push(l, 'settled', result)
    }
  }
  return standings(l, quotes)
}
const board = (rows: Awaited<ReturnType<typeof table>>) =>
  rows.length ? ['League (play money)', ...rows.map((r, i) => `${i + 1}. ${r.name}  ${money(r.pnl)}`)].join('\n') : 'No positions yet.'

async function snapshot(l: Group) {
  const rows = await table(l)
  const rank = rows.findIndex(r => r.player === l.wearer)
  return {
    rank: rank + 1, of: rows.length, pnl: rows[rank]?.pnl ?? 0, open: l.calls.filter(c => !c.outcome).length,
    // five rows at most: the leaders, and the wearer's own row in place of the fifth when they are further down
    rows: (rank < 5 ? rows.slice(0, 5) : [...rows.slice(0, 4), rows[rank]]).map(r => ({ rank: rows.indexOf(r) + 1, name: r.name, pnl: r.pnl, me: r.player === l.wearer })),
  }
}
const pushState = async (l: Group) => push(l, 'state', await snapshot(l))

// Glasses not linked to a group yet: each open connection holds a code, and saying it back in a group with /glasses links them.
// from: who opened the connection, as the proxy in front names them.
const waiting = new Map<string, { key: string; res: ServerResponse; from: string }>()
// ponytail: five wrong codes per chat per ten minutes, in memory. A code is six digits and only lives while its glasses wait.
const misses = new Map<number, number[]>()
const missed = (chatId: number, more = 0) => {
  const recent = [...(misses.get(chatId) ?? []).filter(t => t > Date.now() - 600_000), ...Array(more).fill(Date.now())]
  room(misses).set(chatId, recent)
  return recent.length
}
// ponytail: sixty requests a minute per pair of glasses, counted in memory and forgotten every minute.
const spent = new Map<string, number>()
const over = (key: string) => { spent.set(key, (spent.get(key) ?? 0) + 1); return spent.get(key)! > 60 }

function link(code: string, chatId: number, who: string, name: string) {
  const glasses = waiting.get(code)
  if (!glasses) return false
  waiting.delete(code)
  for (const other of leagues.values()) if (other.key === glasses.key) delete other.key // these glasses leave the group they were in
  for (const [res, id] of clients) if (id === chatId) { clients.delete(res); res.end() } // and the glasses this group had are no longer its own
  const l: Group = leagues.get(chatId) ?? { chatId, wearer: who, names: {}, cash: {}, calls: [] }
  if (l.wearer !== who) delete l.unseen // results kept for the wearer before are not this one's
  Object.assign(l, { wearer: who, key: glasses.key })
  l.names[who] = name
  leagues.set(chatId, l)
  save()
  clients.set(glasses.res, chatId)
  return true
}
// The link ends: the key opens nothing any more, and the glasses go back to showing a code.
function unlink(l: Group) {
  delete l.key
  save()
  for (const [res, id] of clients) if (id === l.chatId) { clients.delete(res); res.end() }
}
const HOWTO = [
  'Call It is a prediction league for this group: real Polymarket percentages, play money.',
  '1. Whoever wears the glasses opens Call It on them. It shows a code.',
  '2. They send /glasses and that code here.',
  '3. Anyone asks with /call and a few words, like /call arsenal league.',
].join('\n')
const NOBODY = 'No glasses are linked to this group yet. The wearer opens Call It on the glasses and sends /glasses with the code it shows.'

// /glasses and the code the glasses show: that group becomes theirs, and whoever sent it is the wearer.
async function glasses(chatId: number, who: string, name: string, code: string) {
  if (missed(chatId) >= 5) return 'Too many wrong codes. Try again in a few minutes.'
  if (!link(code, chatId, who, name)) {
    if (!code) return HOWTO
    missed(chatId, 1)
    return 'That code is not on any glasses right now. Open Call It on the glasses and send the code it shows.'
  }
  await pushState(leagues.get(chatId)!)
  return `${name}'s glasses are in. Ask them something: /call and a few words, like /call arsenal league. To take them out: /unlink.`
}

// /bets: what the one who asks still has at stake, and the play money they have left.
function bets(l: Group, player: string, name: string) {
  const open = l.calls.filter(c => !c.outcome).flatMap(c => c.positions.filter(p => p.player === player).map(p => `${c.question}\n${betLine(p, c.outcomes)}`))
  return [purse(name, cashOf(l, player), open.length), ...open.slice(-10)].join('\n\n')
}

// /call and a few words: the bot offers up to three questions, and whoever taps one sends it to the glasses.
async function called(chatId: number, from: string, words: string) {
  if (!words) return void await tg('sendMessage', { chat_id: chatId, text: 'Add a few words after /call, like /call arsenal league.' })
  const found = await search(words)
  if (!found.length) return void await tg('sendMessage', { chat_id: chatId, text: `No Polymarket question found for "${words.slice(0, 100)}". Try other words.` })
  await tg('sendMessage', {
    chat_id: chatId, text: `${from}, which question?`,
    reply_markup: { inline_keyboard: found.map(m => [{ text: `${m.title} · ${pct(m.prob)}${what(m.outcomes)}`, callback_data: `q:${m.id}` }]) },
  })
  return found
}

// A question that was tapped, kept until the wearer answers or skips it: the glasses then only have to name the message.
const pending = new Map<string, { market: Market; from: string }>()
// The list of questions becomes the question itself, waiting for the wearer; their answer will turn it into the card.
async function picked(l: Group, marketId: string, from: string, messageId?: number) {
  const market = offered.get(marketId)
  if (!market) return 'That list is too old. Send /call again.'
  if (!l.key) return NOBODY
  if (!listening(l)) return `Call It is not open on ${wearerName(l)}'s glasses right now. Try again when it is.` // the list stays: nothing is lost
  if (messageId && pending.has(`${l.chatId}:${messageId}`)) return 'A question from this list is already on its way.' // two taps on one list: the first stands
  // the list may be hours old: the glasses get the percentage of this moment
  const q = await quote(market.id)
  if (q.outcome) return 'That question is closed now. Send /call again.'
  const now: Market = { ...market, bid: q.bid, ask: q.ask, prob: tight(q.bid, q.ask) ? (q.bid + q.ask) / 2 : market.prob }
  if (messageId) {
    room(pending).set(`${l.chatId}:${messageId}`, { market: now, from })
    await tg('editMessageText', { chat_id: l.chatId, message_id: messageId, text: `${from} asks: ${asking(now)}\n\nWaiting for ${wearerName(l)}...` })
  }
  push(l, 'question', { from, market: now, messageId })
  return `Sent to ${wearerName(l)}'s glasses.`
}

// The wearer's answer opens the call, at the price of this very moment. Nothing the glasses send is kept as it came:
// the question is one this server offered, and the message is one it put a question in.
type Answer = { market?: { id?: unknown }; side?: unknown; messageId?: unknown }
async function answer(l: Group, a: Answer) {
  const asked = pending.get(`${l.chatId}:${a.messageId}`)
  if (a.side !== 'YES' && a.side !== 'NO') return { posted: false }
  // gone: not a question this server still holds (it restarted, or the question was answered already). The glasses then drop it.
  if (a.messageId != null && asked?.market.id !== String(a.market?.id)) return { posted: false, gone: true }
  const market = asked?.market ?? offered.get(String(a.market?.id))
  if (!market) return { posted: false, gone: true }
  // taken at once, so the same answer sent twice finds nothing the second time; given back if nothing is bet
  const slot = `${l.chatId}:${a.messageId}`
  pending.delete(slot)
  const back = () => { if (asked) pending.set(slot, asked) }
  const q = await quote(market.id).catch(e => { back(); throw e })
  const call: Call = {
    id: l.calls.length + 1, marketId: market.id, title: market.title, question: market.question, outcomes: market.outcomes,
    by: asked?.from ?? '', marketProb: tight(q.bid, q.ask) ? (q.bid + q.ask) / 2 : market.prob, positions: [],
  }
  const position = join(l, call, l.wearer, wearerName(l), a.side, q, STAKE)
  if (!position) {
    const broke = cashOf(l, l.wearer) < 1
    // out of play money: the question will not be answered, so the group is told instead of left waiting. Otherwise it waits again.
    if (broke && asked) await tg('editMessageText', { chat_id: l.chatId, message_id: Number(a.messageId), text: `${wearerName(l)} is out of play money: ${market.question}` })
    else back()
    return { posted: false, broke }
  }
  l.calls.push(call)
  if (asked) {
    call.messageId = Number(a.messageId)
    await redraw(l, call)
  } else call.messageId = (await tg('sendMessage', { chat_id: l.chatId, text: card(l, call), reply_markup: buttons(call) }))?.message_id
  save()
  await pushState(l)
  return { posted: call.messageId != null, position }
}

async function skipped(l: Group, messageId: unknown) {
  const asked = pending.get(`${l.chatId}:${messageId}`)
  if (!asked) return
  pending.delete(`${l.chatId}:${messageId}`)
  await tg('editMessageText', { chat_id: l.chatId, message_id: Number(messageId), text: `${wearerName(l)} passed on: ${asked.market.question}` })
}

async function counter(l: Group, callId: number, player: string, name: string, side: Side) {
  const call = l.calls.find(c => c.id === callId)
  if (!call) return 'That question is gone.'
  const position = join(l, call, player, name, side, await quote(call.marketId), STAKE)
  if (!position) {
    if (call.outcome) return 'Already resolved.'
    if (call.positions.some(p => p.player === player)) return 'You are already in on this one.'
    return cashOf(l, player) < 1 ? 'You are out of play money.' : 'No price on that side right now.'
  }
  save()
  await redraw(l, call)
  push(l, 'counter', { name, side, answer: answerWord(side, call.outcomes), stake: position.stake, question: call.question, same: side === call.positions[0].side })
  await pushState(l)
  return `You're in: ${betLine(position, call.outcomes)}`
}

// What the Details button shows, to the one person who pressed it.
async function detailsOf(l: Group, callId: number, player: string) {
  const call = l.calls.find(c => c.id === callId)
  if (!call) return 'That question is gone.'
  if (call.outcome) return `Resolved ${sideName(call.outcome, call.outcomes)}.`
  const q = await quote(call.marketId)
  const p = call.positions.find(x => x.player === player)
  return details({ ...q, outcomes: call.outcomes, mine: p && { side: p.side, shares: p.shares, price: p.price, worth: worth(p, q) } })
}

async function handle(u: any) {
  // the bot was added to a chat: say what to do next. It was removed: that chat's glasses are no longer linked.
  const moved = u.my_chat_member
  const now = moved?.new_chat_member?.status
  if (now === 'left' || now === 'kicked') { const gone = leagues.get(moved.chat.id); if (gone?.key) unlink(gone) }
  else if ((now === 'member' || now === 'administrator') && ['left', 'kicked'].includes(moved.old_chat_member?.status)) await tg('sendMessage', { chat_id: moved.chat.id, text: HOWTO })
  const m = u.message
  const l = m && leagues.get(m.chat.id)
  if (l?.key && m.left_chat_member && String(m.left_chat_member.id) === l.wearer) unlink(l) // the wearer left the group
  if (m?.text?.startsWith('/') && !m.from.is_bot) {
    if (over(`chat:${m.chat.id}`)) return // sixty commands a minute per chat: past that, nothing is answered
    const command = m.text.split(/[\s@]/)[0]
    const words = m.text.replace(/^\/\w+(@\w+)?\s*/, '').trim()
    const say = (text: string) => tg('sendMessage', { chat_id: m.chat.id, text })
    const down = async (e: unknown) => { console.error(`${command} failed:`, String(e)); await say('Polymarket is unreachable right now. Try again in a minute.') }
    if (command === '/glasses') await say(await glasses(m.chat.id, String(m.from.id), String(m.from.first_name).slice(0, 64), words.replace(/\D/g, '')))
    else if (command === '/start' || command === '/help') await say(HOWTO)
    else if (command === '/unlink') {
      if (!l?.key) await say(NOBODY)
      else if (String(m.from.id) !== l.wearer) await say(`Only ${wearerName(l)} can take their glasses out.`)
      else { unlink(l); await say('Glasses unlinked. Call It on them now shows a new code.') }
    }
    else if (command === '/league') await say(l ? board(await table(l)) : NOBODY)
    else if (command === '/bets') await say(l ? bets(l, String(m.from.id), String(m.from.first_name).slice(0, 64)) : NOBODY)
    else if (command === '/call') l?.key ? await called(m.chat.id, String(m.from.first_name).slice(0, 64), words).catch(down) : await say(NOBODY)
  }
  const q = u.callback_query
  if (q?.data) {
    const [kind, id] = q.data.split(':')
    const who = String(q.from.id)
    const name = String(q.from.first_name).slice(0, 64)
    const l = leagues.get(q.message?.chat.id)
    // always answer: an unanswered button keeps spinning on the presser's phone
    const text = !l ? NOBODY : await (kind === 'q' ? picked(l, id, name, q.message?.message_id)
      : kind === 'd' ? detailsOf(l, Number(id), who) : counter(l, Number(id), who, name, kind === 'y' ? 'YES' : 'NO'))
      .catch(e => { console.error('button failed:', String(e)); return 'Polymarket is unreachable right now.' })
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 200), show_alert: kind === 'd' })
  }
}

async function poll() {
  await tg('setMyCommands', { commands: [
    { command: 'call', description: 'Ask the glasses: /call and a few words' },
    { command: 'league', description: 'The standings' },
    { command: 'bets', description: 'Your open bets and play money' },
    { command: 'glasses', description: 'Link glasses: /glasses and the code they show' },
    { command: 'unlink', description: 'Take the glasses out of this chat' },
  ] })
  for (let offset = 0; ;) {
    try {
      const updates = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query', 'my_chat_member'] })
      if (!updates) throw new Error('Telegram refused getUpdates') // not a loop without a pause
      // One chat's updates stay in order while the others go on beside it. The whole batch is handled before the next
      // is asked for: asking is what tells Telegram these were received.
      const chats = new Map<number, any[]>()
      for (const u of updates) {
        const chat = Number(u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? u.my_chat_member?.chat.id ?? 0)
        chats.set(chat, [...(chats.get(chat) ?? []), u])
      }
      await Promise.all([...chats.values()].map(async batch => { for (const u of batch) await handle(u).catch(e => console.error('update failed:', String(e))) }))
      if (updates.length) offset = updates.at(-1).update_id + 1
    } catch (e) {
      console.error('poll failed:', String(e))
      await new Promise(r => setTimeout(r, 3000))
    }
  }
}

// A body has a size and fifteen seconds to arrive: one that trickles in is cut, and gives its place back.
const bytes = (req: IncomingMessage, max: number) => new Promise<Buffer>((done, fail) => {
  const parts: Buffer[] = []
  let size = 0
  const late = setTimeout(() => { req.destroy(); fail(new Error('body too slow')) }, 15_000)
  req.on('close', () => clearTimeout(late))
  req.on('data', c => { size += c.length; if (size > max) { req.destroy(); fail(new Error('body too large')) } else parts.push(c) })
  req.on('end', () => done(Buffer.concat(parts)))
  req.on('error', fail)
})

// The glasses open one long connection. Paired: their league's events. Not yet: a code to say in a group.
async function events(req: IncomingMessage, res: ServerResponse, key: string) {
  const l = paired(key)
  const from = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim() // empty when nothing stands in front of this server
  if (key.length < 16) return void res.writeHead(400).end()
  // one caller holds a few codes at most, and paired glasses reconnect at a human pace
  if (l ? over(`feed:${key}`) : from && [...waiting.values()].filter(w => w.from === from).length >= 5) return void res.writeHead(429).end()
  // full: the newcomer is refused and asks again by itself. Ending an older connection instead would only make that one come back.
  if (l ? [...clients.values()].filter(id => id === l.chatId).length >= 8 : waiting.size >= 500) return void res.writeHead(503).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  if (l) {
    const kept = l.unseen ?? [] // taken before anything new can settle
    if (l.unseen) { delete l.unseen; save() }
    clients.set(res, l.chatId)
    req.on('close', () => clients.delete(res))
    write(res, 'state', await snapshot(l))
    // a question that was on its way when the glasses went quiet is asked again: glasses that still hold it ignore the second copy
    for (const [key, asked] of pending) if (key.startsWith(`${l.chatId}:`)) write(res, 'question', { ...asked, messageId: Number(key.split(':')[1]) })
    for (const result of kept) write(res, 'settled', result)
    return
  }
  let code: string
  do { code = String(randomInt(1_000_000)).padStart(6, '0') } while (waiting.has(code))
  waiting.set(code, { key, res, from })
  req.on('close', () => { if (waiting.get(code)?.res === res) waiting.delete(code); clients.delete(res) })
  write(res, 'pair', { code, bot: BOT })
}

// The built app (`npm run build`), so a simulator or a browser can open this server's own address.
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' }
function page(path: string, res: ServerResponse) {
  const file = resolve('dist', `.${path === '/' ? '/index.html' : path}`)
  try {
    if (!file.startsWith(resolve('dist') + sep)) throw new Error('outside dist')
    const body = readFileSync(file) // before any header: a missing file must still be a 404
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}

let hearing = 0 // recordings being transcribed
createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*') // no cookie is ever read here: the key in the header is the only credential
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization')
  if (req.method === 'OPTIONS') return void res.end()
  let path = String(req.url).split('?')[0].slice(0, 80) // never the query: it carries the glasses' key
  try {
    const url = new URL(req.url ?? '/', 'http://localhost') // inside the try: an address that does not parse is one more bad request
    path = url.pathname
    if (path === '/events') return await events(req, res, url.searchParams.get('key') ?? '')
    if (req.method !== 'POST') return page(path, res)
    // Stand-ins for Telegram: only without a bot token (with one, they would post in real groups) and only from this machine.
    // Everything else is for paired glasses.
    const dev = path.startsWith('/dev/')
    const l = dev ? undefined : paired(req.headers.authorization?.replace(/^Bearer /, ''))
    const here = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for']
    if (dev ? TOKEN || !here : !l) return void res.writeHead(dev ? 404 : 401).end()
    if (l && over(l.key!)) return void res.writeHead(429).end()
    res.setHeader('content-type', 'application/json')
    // The glasses send the recording here and never talk to the speech-to-text engine themselves.
    if (path === '/stt') {
      if (hearing >= 4) return void res.writeHead(503).end() // the engine takes one recording at a time: no queue behind it
      hearing++
      try { return void res.end(JSON.stringify({ text: await transcribe(await bytes(req, 2_000_000), STT, TRANSLATE) })) } finally { hearing-- }
    }
    const body = JSON.parse((await bytes(req, 100_000)).toString() || '{}')
    const chatId = Number(body.chatId ?? 1)
    const d = leagues.get(chatId) // the league a stand-in speaks to
    let out: unknown
    if (l && path === '/search') out = { markets: await search(String(body.words ?? '')) }
    else if (l && path === '/answer') out = await answer(l, body)
    else if (l && path === '/skip') { await skipped(l, body.messageId); out = { ok: true } }
    else if (l) return void res.writeHead(404).end()
    else if (path === '/dev/glasses') out = { text: await glasses(chatId, String(body.player ?? 'wearer'), String(body.name ?? 'Nora'), String(body.code ?? '')) }
    else if (path === '/dev/league') out = { text: d ? board(await table(d)) : NOBODY }
    else if (path === '/dev/bets') out = { text: d ? bets(d, String(body.player), String(body.name)) : NOBODY }
    else if (path === '/dev/close' && (body.outcome === 'YES' || body.outcome === 'NO')) {
      closed.set(String(body.marketId), body.outcome)
      if (d) await pushState(d)
      out = { ok: true }
    }
    else if (!d || path === '/dev/close') return void res.writeHead(400).end()
    else if (path === '/dev/call') out = { markets: await called(chatId, body.from, body.words) }
    else if (path === '/dev/pick') out = { text: await picked(d, body.marketId, body.from, body.messageId) }
    else if (path === '/dev/counter') out = { text: await counter(d, body.callId, body.player, body.name, body.side) }
    else if (path === '/dev/details') out = { text: await detailsOf(d, body.callId, body.player) }
    else return void res.writeHead(404).end()
    res.end(JSON.stringify(out))
  } catch (e) {
    console.error(`${path} failed:`, String(e))
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
}).listen(PORT, HOST, () => console.log(`league server on ${HOST}:${PORT}, telegram ${TOKEN ? `live as @${BOT}` : 'dry run (no TELEGRAM_BOT_TOKEN in .env.local)'}`))

// Re-price open calls every minute: settles resolved markets and refreshes the standing on the glasses.
// ponytail: one league after the other, each asking Polymarket again. Share the quotes between leagues when there are many.
let repricing = false
setInterval(async () => {
  spent.clear()
  if (repricing) return
  repricing = true
  for (const l of leagues.values()) await pushState(l).catch(e => console.error('refresh failed:', String(e)))
  repricing = false
}, 60_000)

if (TOKEN) poll()
