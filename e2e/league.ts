// End-to-end run of the league on a stack of its own: a dry-run league server (nothing reaches Telegram), the glasses app,
// and the Even Hub simulator driven through its automation API. Percentages are Polymarket's, live. Run with `npm run e2e`.
// What it cannot cover: Telegram's own servers, and the microphone (a hold in the simulator would open the real one).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const LEAGUE = 'http://127.0.0.1:8788'
const APP = 'http://localhost:5185'
const SIM = 'http://127.0.0.1:9899'
const WHISPER = 'http://127.0.0.1:8178'
const FILE = '.data/e2e-league.json'
const WORDS = process.argv[2] ?? 'bitcoin'
const SHOTS = process.env.SHOTS // a folder: every screen the run goes through is saved there as a PNG, background transparent, and, when every check passes, run.json: what the bot would have sent, and the checks

type View = { mode: string; top: string; hint: string; hero: any }
type Sent = { method: string; body: any }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const reach = (url: string) => fetch(url).then(() => true, () => false)
async function json(url: string, body?: object) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

let failed = 0
const checked: { label: string; ok: boolean }[] = []
function check(label: string, ok: unknown, detail?: unknown) {
  checked.push({ label, ok: Boolean(ok) })
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : `\n      got: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  if (!ok) failed++
}

// --- the stack
const children: ChildProcess[] = []
const telegram: Sent[] = [] // everything the bot would have sent
let serverSaid = ''
function start(command: string, args: string[], env: Record<string, string> = {}, onLine: (line: string) => void = () => {}) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(child)
  let rest = ''
  child.stdout!.on('data', chunk => { const lines = (rest + chunk).split('\n'); rest = lines.pop()!; lines.forEach(onLine) })
  child.stderr!.resume()
}
process.on('exit', () => {
  for (const child of children) try { process.kill(-child.pid!) } catch { /* already gone */ }
  rmSync(FILE, { force: true })
})
process.on('SIGINT', () => process.exit(130))

async function up(what: string, url: string, ms = 40_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if (await reach(url)) return
  throw new Error(`${what} did not start`)
}

// --- the glasses, through the simulator
async function views(): Promise<View[]> {
  const { entries } = await json(`${SIM}/api/console`)
  return entries.filter((e: { message: string }) => e.message.startsWith('view ')).map((e: { message: string }) => JSON.parse(e.message.slice(5)))
}
const input = (action: 'up' | 'down' | 'click') => fetch(`${SIM}/api/input`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) }).then(r => r.text())
// nudge: a hidden simulator window freezes the page's timers until an input reaches it. Only pass an input that does nothing on the screens involved.
async function until(what: string, test: (v: View) => boolean, { ms = 20_000, nudge }: { ms?: number; nudge?: 'up' } = {}) {
  const end = Date.now() + ms
  for (let i = 1; Date.now() < end; i++) {
    const last = (await views()).at(-1)
    if (last && test(last)) { await shoot(last); return last }
    if (nudge && i % 5 === 0) await input(nudge)
    await sleep(300)
  }
  throw new Error(`timed out waiting for ${what}; the glasses show ${JSON.stringify((await views()).at(-1))}`)
}
let shots = 0
async function shoot(v: View) {
  if (!SHOTS) return
  await sleep(400) // the drawn band reaches the display a moment after the view is logged
  mkdirSync(SHOTS, { recursive: true })
  writeFileSync(join(SHOTS, `${String(++shots).padStart(2, '0')}-${v.mode}.png`), Buffer.from(await (await fetch(`${SIM}/api/screenshot/glasses`)).arrayBuffer()))
}
const edit = (messageId: number) => telegram.findLast(t => t.method === 'editMessageText' && t.body.message_id === messageId)
async function eventually<T>(read: () => T | undefined, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const got = read(); if (got) return got }
  return read()
}

function silence(seconds: number) {
  const data = Buffer.alloc(seconds * 32_000)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16_000, 24); head.writeUInt32LE(32_000, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}
// A second pair of glasses, held by the run itself in a group of its own: the run can then send a recording the way glasses do.
const KEY = 'the-run-own-glasses-key'
async function ownGlasses() {
  const feed = await fetch(`${LEAGUE}/events?key=${KEY}`)
  const first = new TextDecoder().decode((await feed.body!.getReader().read()).value)
  return (await json(`${LEAGUE}/dev/glasses`, { code: JSON.parse(first.split('data: ')[1]).code, chatId: 3, player: 'sam', name: 'Sam' })).text
}
const heard = async (wav: Buffer) => String((await (await fetch(`${LEAGUE}/stt`, { method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: wav })).json()).text)

async function run() {
  for (const url of [LEAGUE, APP, SIM]) if (await reach(url)) throw new Error(`port ${new URL(url).port} is already in use: stop what runs there first`)

  rmSync(FILE, { force: true }) // no league yet: the run links the glasses itself
  start(process.execPath, ['--experimental-strip-types', 'server/index.ts'], { TELEGRAM_BOT_TOKEN: '', PORT: '8788', LEAGUE_FILE: FILE }, line => {
    if (line.startsWith('league server on')) serverSaid = line
    const sent = line.match(/^\[dry run\] (\w+) (.*)$/)
    if (sent) telegram.push({ method: sent[1], body: JSON.parse(sent[2]) })
  })
  await up('the league server', LEAGUE)
  // The one thing this run must never do is post in a real group.
  if (!serverSaid.includes('dry run')) throw new Error(`the league server is not in dry run: ${serverSaid}`)
  start('node_modules/.bin/vite', ['--port', new URL(APP).port, '--strictPort'], { VITE_LEAGUE_URL: 'http://localhost:8788' })
  await up('the app', APP)
  start('node_modules/.bin/evenhub-simulator', ['--automation-port', '9899', `${APP}/?say=${encodeURIComponent(WORDS)}`])
  await up('the simulator', `${SIM}/api/console`)

  console.log('\nLinking the glasses to a group')
  let v = await until('the code that links the glasses', v => v.mode === 'pair' && /^\/glasses \d{3} \d{3}$/.test(v.hero.big), { ms: 40_000 })
  const code = v.hero.big.replace(/\D/g, '')
  check('the glasses say where to send their code', v.hero.sub.includes('Telegram group'), v.hero)
  const closedDoor = await fetch(`${LEAGUE}/search`, { method: 'POST', headers: { authorization: 'Bearer not-a-key-anyone-holds' }, body: '{"words":"bitcoin"}' })
  check('glasses that are not linked can ask nothing', closedDoor.status === 401, closedDoor.status)
  check('a group without glasses is told how to link them', (await json(`${LEAGUE}/dev/league`, {})).text.startsWith('No glasses are linked'))
  const wrong = (await json(`${LEAGUE}/dev/glasses`, { code: code === '000000' ? '111111' : '000000' })).text
  check('a wrong code links nothing', wrong.startsWith('That code is not on any glasses'), wrong)
  const linked = (await json(`${LEAGUE}/dev/glasses`, { code, player: 'wearer', name: 'Nora' })).text
  check('the right code links the glasses, and the group is told', linked.startsWith("Nora's glasses are in"), linked)

  console.log(`\nFinding a question by words ("${WORDS}")`)
  v = await until('the list of questions', v => v.mode === 'choices', { ms: 40_000 })
  const list: { text: string; right: string }[] = v.hero.list
  check('a few words give up to three questions and a way out', list.length >= 2 && list.length <= 4 && list.at(-1)!.text === 'None of these', list)
  check("each one shows Polymarket's percentage", list.slice(0, -1).every(r => r.right.includes('%')), list)
  await input('down')
  v = await until('the next row in focus', v => v.mode === 'choices' && v.hero.at === 1)
  await input('up')
  await until('the first row in focus', v => v.mode === 'choices' && v.hero.at === 0)
  await input('click')
  v = await until('the question opened from the list', v => v.mode === 'question')
  check("the question shows Polymarket's number and two answers with what each pays",
    v.hero.says.includes('%') && v.hero.answers.length === 2 && v.hero.answers.every((a: { name: string; gain: string }) => a.name && /^\+\$[\d.]+|^no price/.test(a.gain)), v.hero)
  check('it says a swipe bets play money, and how to skip', v.hint.includes('$10 play money') && v.hint.includes('tap: skip'), v.hint)
  await input('click')
  await until('the standings after a skip', v => v.mode === 'idle')
  check('skipping a question found by words posts nothing', telegram.length === 0, telegram)
  check('another group sees nothing of this league', (await json(`${LEAGUE}/dev/league`, { chatId: 2 })).text.startsWith('No glasses are linked'))

  console.log('\nA friend calls a question in the group')
  const { markets } = await json(`${LEAGUE}/dev/call`, { from: 'Maya', words: WORDS })
  check('/call finds one to three questions', markets?.length >= 1 && markets.length <= 3, markets)
  const offer = telegram.findLast(t => t.method === 'sendMessage')
  check('the bot asks which question, one button each',
    offer?.body.text === 'Maya, which question?' && offer.body.reply_markup.inline_keyboard.length === markets.length
    && offer.body.reply_markup.inline_keyboard.every((row: { text: string; callback_data: string }[]) => row[0].callback_data.startsWith('q:') && row[0].text.includes('%')), offer?.body)
  const [first, second, third] = markets
  await json(`${LEAGUE}/dev/pick`, { from: 'Maya', marketId: first.id, messageId: 7 })
  v = await until("the friend's question on the glasses", v => v.mode === 'question' && v.top === 'Maya asks')
  check('the glasses show the question that was picked', v.hero.title === first.question, v.hero.title)
  check('the group sees it waiting for the wearer', edit(7)?.body.text.includes('Waiting for Nora'), edit(7)?.body.text)
  const [yes, no]: string[] = v.hero.answers.map((a: { name: string }) => a.name)

  console.log('\nThe wearer answers')
  const before = telegram.length
  await input('up')
  v = await until('the answer on its way', v => v.mode === 'sending')
  check('the answer is said back, with a way to undo', v.hero.big === `You: ${yes}` && v.hint === 'tap: undo', v)
  await input('click')
  await until('the question again', v => v.mode === 'question')
  check('an answer undone posts nothing', telegram.length === before, telegram.slice(before))
  await input('down')
  await until('the answer on its way', v => v.mode === 'sending')
  v = await until('the bet placed', v => v.mode === 'sent', { nudge: 'up' })
  check('the glasses confirm the answer and what it pays', v.top === 'Posted to the group' && v.hero.big === `You: ${no}` && /^\$10 play money, \$[\d.]+ profit/.test(v.hero.sub), v)
  let card = edit(7)!.body
  check("the card names who asked, Polymarket's number and the wearer's answer",
    card.text.startsWith('Maya asked: ') && /Polymarket said [<>]?\d+%/.test(card.text) && new RegExp(`Nora: ${no}, \\$10, \\$[\\d.]+ profit`).test(card.text), card.text)
  check('the card offers both answers and Details', JSON.stringify(card.reply_markup.inline_keyboard.map((row: { text: string }[]) => row.map(b => b.text))) === JSON.stringify([[yes, no], ['Details']]), card.reply_markup)
  check('the card says it is play money', card.text.includes('Play money'), card.text)

  console.log('\nA friend takes the other side')
  const joined = await json(`${LEAGUE}/dev/counter`, { callId: 1, player: 'leo', name: 'Leo', side: 'YES' })
  check('the friend is told what they get', joined.text.startsWith(`You're in: ${yes}, $10, $`), joined.text)
  v = await until('the notice on the glasses', v => v.mode === 'message')
  check('the wearer learns who is against them, and with which answer', v.hero.big === 'Leo is against you' && v.hero.sub.startsWith(`${yes}, $10 play money`), v.hero)
  card = edit(7)!.body
  check('the card lists both players', card.text.includes('Nora: ') && card.text.includes(`Leo: ${yes}, $10`), card.text)
  check('nobody answers the same question twice', (await json(`${LEAGUE}/dev/counter`, { callId: 1, player: 'leo', name: 'Leo', side: 'NO' })).text === 'You are already in on this one.')
  const details = (await json(`${LEAGUE}/dev/details`, { callId: 1, player: 'leo' })).text
  check("Details fits Telegram's 200 characters and shows the presser's own position", details.length <= 200 && details.includes('You: '), details)
  await input('click')
  v = await until('the standings', v => v.mode === 'idle')
  check('the standings on the glasses list both players', v.hero.rows?.length === 2 && v.hero.rows.some((r: { me: boolean }) => r.me) && v.hero.rows.some((r: { name: string }) => r.name === 'Leo'), v.hero)
  check('they count one open bet', v.top.includes('1 open bet'), v.top)
  const purse = (await json(`${LEAGUE}/dev/bets`, { player: 'leo', name: 'Leo' })).text
  check('/bets tells a player what they have open and what is left', purse.startsWith('Leo: $990 of play money left, 1 open bet.') && purse.includes(`${yes}, $10`), purse)
  const board = (await json(`${LEAGUE}/dev/league`, {})).text
  check('/league names both players', board.includes('Nora') && board.includes('Leo'), board)

  console.log('\nThe market closes')
  await json(`${LEAGUE}/dev/close`, { marketId: first.id, outcome: 'NO' }) // the test names the outcome: the real market is still open
  v = await until('the result on the glasses', v => v.mode === 'message' && v.hero.big.startsWith('You '))
  check('the wearer is told what they won', /^You won \$[\d.]+$/.test(v.hero.big) && v.hero.sub.startsWith(no === 'No' ? "It didn't happen" : `It's ${no}`), v.hero)
  card = edit(7)!.body
  check('the group gets a message of its own when a bet settles', telegram.some(t => t.method === 'sendMessage' && t.body.text.startsWith('Settled: ') && t.body.text.includes('Leo lost $10')), telegram.at(-1)?.body)
  check('the card says how it ended, who won and who lost', new RegExp(`Nora: ${no}, won \\$[\\d.]+`).test(card.text) && card.text.includes(`Leo: ${yes}, lost $10`) && !card.reply_markup.inline_keyboard.length, card)
  await input('click')
  v = await until('the standings', v => v.mode === 'idle')
  check('the standings count the win and the loss', v.hero.pnl >= 0 && v.hero.rows?.[0]?.me && v.hero.rows.find((r: { name: string }) => r.name === 'Leo')?.pnl === -10 && v.top.includes('0 open bets'), { top: v.top, hero: v.hero })

  console.log('\nTwo questions in a row')
  await json(`${LEAGUE}/dev/pick`, { from: 'Maya', marketId: (second ?? first).id, messageId: 8 })
  await until('the next question', v => v.mode === 'question' && v.top === 'Maya asks')
  await json(`${LEAGUE}/dev/pick`, { from: 'Sam', marketId: (third ?? first).id, messageId: 9 })
  await sleep(800)
  check('a question that arrives while another is on screen waits', (await views()).at(-1)!.top === 'Maya asks')
  await input('click')
  await until('the question that waited', v => v.mode === 'question' && v.top === 'Sam asks')
  check('skipping tells the group', (await eventually(() => edit(8)?.body.text.startsWith('Nora passed on: ') || undefined)), edit(8)?.body.text)
  await input('click')
  await until('the standings', v => v.mode === 'idle')

  console.log('\nEdges')
  const none = await json(`${LEAGUE}/dev/call`, { from: 'Maya', words: 'qzxv plomk wrtn' })
  check('words that match nothing say so in the group', !none.markets && telegram.at(-1)?.body.text.startsWith('No Polymarket question found'), telegram.at(-1)?.body)
  check('a list too old to pick from says so', (await json(`${LEAGUE}/dev/pick`, { from: 'Maya', marketId: 'gone', messageId: 10 })).text === 'That list is too old. Send /call again.')
  check('a second group links glasses of its own', (await ownGlasses()).startsWith("Sam's glasses are in"))
  const forged = await (await fetch(`${LEAGUE}/answer`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ market: { id: 'never-offered', title: 'x', question: 'x', outcomes: ['Yes', 'No'] }, side: 'YES' }) })).json()
  check('an answer to a question the server never offered is refused', forged.posted === false, forged)
  check('a silent recording gives no words', await heard(silence(1)) === '')
  if (process.platform === 'darwin' && await reach(WHISPER)) {
    const aiff = join(tmpdir(), 'call-it-e2e.aiff')
    const wav = join(tmpdir(), 'call-it-e2e.wav')
    // macOS's own speech command makes the recording, and it can stall: it gets twenty seconds, and the check is skipped without it
    const made = (() => {
      try {
        execFileSync('say', ['-v', 'Samantha', '-o', aiff, 'bitcoin price this year'], { timeout: 20_000 })
        execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wav], { timeout: 20_000 })
        return true
      } catch { return false }
    })()
    if (made) {
      const words = await heard(readFileSync(wav))
      check('spoken words come back as text', /bitcoin/i.test(words), words)
    } else console.log('skip  spoken words come back as text (the `say` command of macOS did not answer)')
  } else console.log('skip  spoken words come back as text (needs macOS and `npm run stt`)')
}

await run().catch(e => { console.log(`FAIL  ${e.message}`); failed++ })
if (SHOTS && !failed) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, 'run.json'), JSON.stringify({ words: WORDS, telegram, checked }, null, 2)) }
console.log(failed ? `\n${failed} check${failed === 1 ? '' : 's'} failed` : '\nall checks passed')
process.exit(failed ? 1 : 0)
