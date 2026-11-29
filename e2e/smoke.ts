// The whole loop with no window and no Telegram: a dry-run league server, glasses played over their own event feed and routes,
// friends played through the stand-ins. Percentages are Polymarket's, live. Run with `npm run smoke [-- "<words>"]`.
// What it leaves to `npm run e2e`: the screens of the glasses, which need the Even Hub simulator.
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'

const LEAGUE = 'http://127.0.0.1:8789'
const FILE = '.data/smoke-league.json'
const KEY = 'the-smoke-run-glasses-key'
const WORDS = process.argv[2] ?? 'bitcoin'
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

let failed = 0
function check(label: string, ok: unknown, detail?: unknown) {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : `\n      got: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  if (!ok) failed++
}
const post = async (path: string, body: object, key?: string) => {
  const res = await fetch(`${LEAGUE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) })
  return { status: res.status, body: res.ok ? await res.json() : undefined }
}

// The percentages are Polymarket's own: when its public API cannot be reached, the run says so instead of failing halfway.
if (!(await fetch(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(WORDS)}`, { signal: AbortSignal.timeout(10_000) }).then(r => r.ok, () => false))) {
  console.log("Polymarket's public API (gamma-api.polymarket.com) cannot be reached from here, and this run plays on its live percentages.\nNothing was checked. `npm test` and `npm run build` need no network.")
  process.exit(2)
}

// The server, in dry run: every message the bot would send is printed, and kept here.
rmSync(FILE, { force: true })
const telegram: { method: string; body: any }[] = []
const server = spawn(process.execPath, ['--experimental-strip-types', 'server/index.ts'], { env: { ...process.env, TELEGRAM_BOT_TOKEN: '', PORT: '8789', LEAGUE_FILE: FILE }, stdio: ['ignore', 'pipe', 'inherit'] })
let rest = ''
server.stdout.on('data', chunk => {
  const lines = (rest + chunk).split('\n'); rest = lines.pop()!
  for (const line of lines) { const sent = line.match(/^\[dry run\] (\w+) (.*)$/); if (sent) telegram.push({ method: sent[1], body: JSON.parse(sent[2]) }) }
})
process.on('exit', () => { server.kill(); rmSync(FILE, { force: true }) })
for (let i = 0; i < 50 && !(await fetch(LEAGUE).then(() => true, () => false)); i++) await sleep(200)

// The glasses: one long connection, read as the app reads it.
const events: { type: string; data: any }[] = []
const feed = await fetch(`${LEAGUE}/events?key=${KEY}`)
;(async () => {
  let text = ''
  for await (const chunk of feed.body as any) {
    text += Buffer.from(chunk).toString()
    for (let cut; (cut = text.indexOf('\n\n')) >= 0; text = text.slice(cut + 2)) {
      const [, type, data] = text.slice(0, cut).match(/^event: (\w+)\ndata: (.*)$/s) ?? []
      if (type) events.push({ type, data: JSON.parse(data) })
    }
  }
})().catch(() => {})
async function got(type: string, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const at = events.findIndex(e => e.type === type); if (at >= 0) return events.splice(at, 1)[0].data }
  throw new Error(`the glasses never received "${type}"`)
}

try {
  console.log('Linking the glasses')
  const { code } = await got('pair')
  check('glasses that are not linked get a six-digit code', /^\d{6}$/.test(code), code)
  check('and can ask nothing yet', (await post('/search', { words: WORDS }, KEY)).status === 401)
  check('the code, sent in a chat, links them', (await post('/dev/glasses', { code, name: 'Nora' })).body.text.startsWith("Nora's glasses are in"))
  await got('state')

  console.log(`\nRead: a friend asks ("${WORDS}")`)
  const markets = (await post('/dev/call', { from: 'Maya', words: WORDS })).body.markets
  check('Polymarket gives one to three open questions', markets?.length >= 1 && markets.length <= 3, markets)
  check('the bot offers them as buttons', telegram.at(-1)?.body.text === 'Maya, which question?' && telegram.at(-1)!.body.reply_markup.inline_keyboard.length === markets.length, telegram.at(-1))
  await post('/dev/pick', { from: 'Maya', marketId: markets[0].id, messageId: 7 })
  const asked = await got('question')
  check('the glasses receive the question with its live percentage', asked.market.question === markets[0].question && asked.market.prob > 0 && asked.market.prob < 1 && asked.from === 'Maya', asked)

  console.log('\nWrite: the wearer answers, the group takes sides')
  const done = (await post('/answer', { market: { id: asked.market.id }, side: 'NO', messageId: 7 }, KEY)).body
  check('one answer places $10 of play money at the price of the moment', done.posted && done.position.stake === 10 && done.position.price > 0 && done.position.price < 1, done)
  const card = telegram.findLast(t => t.method === 'editMessageText' && t.body.message_id === 7)?.body
  check('the answer is written back to the group as a card with two buttons', card?.text.startsWith('Maya asked: ') && card.text.includes('Nora: ') && card.text.includes('Play money') && card.reply_markup.inline_keyboard[0].length === 2, card)
  check('the same answer sent again bets nothing', (await post('/answer', { market: { id: asked.market.id }, side: 'NO', messageId: 7 }, KEY)).body.gone === true)
  check('a friend takes the other side', (await post('/dev/counter', { callId: 1, player: 'leo', name: 'Leo', side: 'YES' })).body.text.startsWith("You're in: "))
  const against = await got('counter')
  check('and the glasses are told who is against the wearer', against.name === 'Leo' && against.same === false, against)
  check('/bets says what a player has open and has left', (await post('/dev/bets', { player: 'leo', name: 'Leo' })).body.text.startsWith('Leo: $990 of play money left, 1 open bet.'))

  console.log('\nThe market closes')
  await post('/dev/close', { marketId: asked.market.id, outcome: 'NO' }) // the run names the outcome: the real market is still open
  const settled = await got('settled')
  check('the glasses are told what the wearer won', settled.pnl >= 0 && typeof settled.text === 'string', settled)
  check('the group gets the result in a message of its own', telegram.some(t => t.method === 'sendMessage' && t.body.text.startsWith('Settled: ') && t.body.text.includes('Leo lost $10')))
  const board = (await post('/dev/league', {})).body.text
  check('the standings name both players, the winner first', board.indexOf('Nora') > 0 && board.indexOf('Nora') < board.indexOf('Leo'), board)

  console.log('\nDoors')
  check('no key, no answer', (await post('/search', { words: WORDS })).status === 401)
  check('a question the server never offered is refused', (await post('/answer', { market: { id: 'never-offered' }, side: 'YES' }, KEY)).body.gone === true)
  check('another chat sees nothing of this league', (await post('/dev/league', { chatId: 2 })).body.text.startsWith('No glasses are linked'))
} catch (e) {
  console.log(`FAIL  ${(e as Error).message}`); failed++
}
console.log(failed ? `\n${failed} check${failed === 1 ? '' : 's'} failed` : '\nall checks passed')
process.exit(failed ? 1 : 0)
