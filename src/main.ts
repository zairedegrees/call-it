import {
  waitForEvenAppBridge, TextContainerProperty, ImageContainerProperty, CreateStartUpPageContainer, RebuildPageContainer,
  TextContainerUpgrade, ImageRawDataUpdate, OsEventTypeList, StartUpPageCreateResult,
} from '@evenrealities/even_hub_sdk'
import type { Market } from './polymarket.ts'
import { STAKE, type Position, type Side } from './league.ts'
import { answerWord, gainLine, money, offerLine, pct, verdict, what } from './words.ts'

// The glasses do two things. Answer a question with one swipe: yes or no, each shown with what it pays.
// And find a question: hold, say a few words, pick one of three. Everything else happens in the Telegram group.
// pair: these glasses are not linked to a group yet, and show the code that links them.
type Mode = 'pair' | 'idle' | 'listening' | 'busy' | 'choices' | 'question' | 'sending' | 'sent' | 'message'
type Question = { market: Market; from: string; messageId?: number } // from: who asked in the group, empty when found by voice
// The four things the drawn band in the middle of the screen can show.
// sub holds up to three lines. result: a bet of the wearer's that settled; its rank comes with the standings that follow.
type Card = { big: string; sub?: string; result?: { won: boolean; label: string; amount: string; rank?: string } }
type Ask = { title: string; says: string; unit: string; answers: { name: string; gain: string }[] } // answers: swipe up, then swipe down
type List = { list: { text: string; right: string }[]; at: number }
type Standing = { rank: number; of: number; pnl: number; open: number; rows: { rank?: number; name: string; pnl: number; me: boolean }[]; last?: string }
type Screen = { top: string; hero: Card | Ask | List | Standing; hint: string }

const GRACE_MS = 3000 // a swipe posts to the group, and a stray touch is a swipe too: the answer waits this long for an undo
const LINGER_MS = 10_000 // a confirmation or a notice closes by itself
// The league server: this machine in development. In a build: the one named at build time, else the public Call It server.
const LEAGUE = (import.meta.env.VITE_LEAGUE_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:8787' : 'https://callit.tail25f966.ts.net')
const W = 576
const H = 200
const PAD = 6
const TEXTS = ['top', 'hint']
// The band is four image containers, since the SDK caps one at 288 x 144. Each is [x, y, height] inside the band.
const TILES = [[0, 0, 56], [288, 0, 56], [0, 56, 144], [288, 56, 144]]

let mode: Mode = 'pair'
let standing: Standing | undefined // league table pushed by the server
let note: Card = { big: 'Looking for the league...' } // what a busy screen, a notice or the pairing screen says
let heard = '' // the words the choices were found for
let choices: Market[] = []
let at = 0
let asked: Question | undefined // the question on screen
const inbox: Question[] = [] // questions from the group that arrived while the wearer was busy with another screen
let side: Side = 'YES'
let placed: Position | undefined
let posted = false
let latest = '' // the last thing that happened, kept on the standings once its notice has closed
let timer: number | undefined
let posting = false // the answer has left: an undo would be a lie
let took = 0 // when a question last took the place of a screen that a tap closes
let pcm: Uint8Array[] = []

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s)

function view(): Screen {
  if (mode === 'question' && asked) return {
    top: asked.from ? `${asked.from} asks` : ' ',
    hero: {
      title: asked.market.question, says: pct(asked.market.prob), unit: what(asked.market.outcomes),
      answers: (['YES', 'NO'] as const).map(s => ({ name: answerWord(s, asked!.market.outcomes), gain: offerLine(s, asked!.market, STAKE, asked!.market.outcomes) })),
    },
    hint: `a swipe bets $${STAKE} play money   tap: skip`, // a first-time reader could not tell whether the swipe already spends
  }
  if (mode === 'sending' && asked) return {
    top: 'Posting to the group...',
    hero: { big: `You: ${answerWord(side, asked.market.outcomes)}`, sub: `$${STAKE} play money\n${asked.market.question}` },
    hint: posting ? ' ' : 'tap: undo',
  }
  if (mode === 'sent' && asked) return {
    top: posted ? 'Posted to the group' : 'Bet placed',
    hero: { big: `You: ${answerWord(side, asked.market.outcomes)}`, sub: `${placed ? gainLine(placed, asked.market.outcomes) : ''}\n${asked.market.question}` },
    hint: 'tap: close',
  }
  if (mode === 'choices') return {
    top: cut(`Heard: ${heard}`, 54),
    hero: { list: [...choices.map(m => ({ text: m.title, right: `${pct(m.prob)}${what(m.outcomes)}` })), { text: 'None of these', right: '' }], at },
    hint: 'swipe: choose   tap: open',
  }
  if (mode === 'listening') return { top: ' ', hero: { big: 'Listening...', sub: 'Say a few words, then release' }, hint: 'release: find the question' }
  if (mode === 'pair') return { top: 'Link these glasses to your group', hero: note, hint: ' ' }
  if (mode === 'busy') return { top: ' ', hero: note, hint: ' ' }
  if (mode === 'message' && note.result) return { top: verdict(note.result.won), hero: note, hint: 'tap: close   hold: find the next question' }
  if (mode === 'message') return { top: ' ', hero: note, hint: 'tap: close' }
  return {
    top: standing ? `Play money league   ${standing.open} open bet${standing.open === 1 ? '' : 's'}` : ' ',
    hero: standing?.rows.length ? { ...standing, last: latest }
      : { big: 'Hold and say a few words', sub: `to find a question, or wait for the group to ask one${latest ? `\n${latest}` : ''}` },
    hint: 'hold: say a few words to find a question',
  }
}

// The band is drawn in the shades of green the wearer should see, so the phone panel can show the same canvas.
// The simulator (matched to the glasses since 0.9.3) shows image level g at brightness 255 * (g / 144) ^ 0.45, in steps of 16:
// SENT inverts that, otherwise every shade above 144 comes out at full brightness and soft edges turn bold.
const SENT = Uint8Array.from({ length: 256 }, (_, seen) => Math.round(9 * (seen / 255) ** (1 / 0.45)) * 16)
const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
const ctx = canvas.getContext('2d', { willReadFrequently: true })!
const ink = (level: number) => { ctx.fillStyle = `rgb(0,${level},0)` }
const type = (px: number, weight = 500) => { ctx.font = `${weight} ${px}px system-ui, sans-serif` }
const clip = (s: string, width: number) => {
  while (s.length > 1 && ctx.measureText(s).width > width) s = `${s.slice(0, -2).trimEnd()}…`
  return s
}
function wrap(text: string, width: number) {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const longer = `${rows[rows.length - 1]} ${word}`
    if (rows.length && ctx.measureText(longer).width <= width) rows[rows.length - 1] = longer
    else rows.push(word)
  }
  return rows
}

function drawCard(c: Card) {
  const subs = c.sub ? c.sub.split('\n').filter(Boolean) : []
  const bottom = H - (subs.length ? 28 * subs.length + 6 : 0)
  subs.forEach((s, i) => { type(21); ink(i ? 170 : 210); ctx.fillText(clip(s, W - 2 * PAD), PAD, H - 10 - 28 * (subs.length - 1 - i)) })
  for (const px of [48, 40, 33, 27, 23]) {
    type(px, 650)
    const lead = px * 1.15
    const all = wrap(c.big, W - 2 * PAD)
    const rows = all.slice(0, Math.floor(bottom / lead))
    if (rows.length < all.length) {
      if (px > 23) continue // try a smaller size before cutting text
      rows[rows.length - 1] = clip(`${rows[rows.length - 1]} ${all[rows.length]}`, W - 2 * PAD)
    }
    ink(255)
    rows.forEach((r, i) => ctx.fillText(r, PAD, (bottom - rows.length * lead) / 2 + lead * i + px * 0.88))
    return
  }
}

// A bet that settled: the amount in a block, lit when it was won and only outlined when it was lost. Beside it what happened,
// under both the question. The block stays in the left tiles: the rank, which arrives a moment later, only touches the lower right one.
function drawResult(c: Card, r: NonNullable<Card['result']>) {
  const [happened, question = ''] = (c.sub ?? '').split('\n')
  const wide = 276
  const tall = 126
  if (r.won) { ink(255); ctx.fillRect(PAD, 4, wide, tall) }
  else { ctx.strokeStyle = 'rgb(0,130,0)'; ctx.lineWidth = 2; ctx.strokeRect(PAD + 1, 5, wide - 2, tall - 2) }
  type(22, 600); ink(r.won ? 0 : 190); ctx.fillText(r.label, PAD + 16, 36)
  for (const px of [78, 64, 52, 42]) { type(px, r.won ? 750 : 650); if (ctx.measureText(r.amount).width <= wide - 32) break }
  ink(r.won ? 0 : 230); ctx.fillText(clip(r.amount, wide - 32), PAD + 14, 110)
  if (r.won && ctx.measureText(r.amount).width <= wide - 120) { // the call was right: a tick, when the amount leaves it room
    const tx = PAD + wide - 84
    ctx.strokeStyle = '#000'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(tx, 70); ctx.lineTo(tx + 22, 94); ctx.lineTo(tx + 62, 40); ctx.stroke()
  }
  const x = 304
  type(26, 650); ink(r.won ? 255 : 220); ctx.fillText(clip(happened, W - PAD - x), x, 40)
  if (r.rank) { type(20, 600); ink(190); ctx.fillText(r.rank, x, 110) }
  type(21); ink(190)
  const rows = wrap(question, W - 2 * PAD)
  rows.slice(0, 2).forEach((row, i) => ctx.fillText(i === 1 && rows.length > 2 ? clip(`${row} ${rows.slice(2).join(' ')}`, W - 2 * PAD) : row, PAD, 162 + 27 * i))
}

// The question stays inside the top pair of tiles, so nothing else is sent again when only the answer changes.
function drawAsk(q: Ask) {
  type(21, 600); ink(220)
  const rows = wrap(q.title, W - 2 * PAD)
  rows.slice(0, 2).forEach((r, i) => ctx.fillText(i === 1 && rows.length > 2 ? clip(`${r} ${rows.slice(2).join(' ')}`, W - 2 * PAD) : r, PAD, (rows.length > 1 ? 21 : 34) + 25 * i))
  let x = PAD
  for (const [s, px, weight, level] of [['Polymarket says ', 24, 600, 200], [q.says, 52, 700, 255], [q.unit, 24, 600, 200]] as const) {
    type(px, weight); ink(level); ctx.fillText(s, x, 112); x += ctx.measureText(s).width
  }
  // each answer sits next to the gesture that gives it, with the direction drawn and what it pays
  q.answers.forEach((a, i) => {
    const y = 152 + 36 * i
    const dir = i ? 1 : -1
    ink(255); ctx.beginPath(); ctx.moveTo(PAD + 10, y - 8 + 8 * dir); ctx.lineTo(PAD + 2, y - 8 - 6 * dir); ctx.lineTo(PAD + 18, y - 8 - 6 * dir); ctx.fill()
    type(22, 500); ink(190); ctx.fillText(i ? 'swipe down' : 'swipe up', 38, y)
    type(25, 700); ink(255)
    const name = clip(a.name.toUpperCase(), 200)
    ctx.fillText(name, 178, y)
    const x = 178 + ctx.measureText(name).width + 14
    type(21, 500); ink(200); ctx.fillText(clip(a.gain, W - PAD - x), x, y)
  })
}

function drawList(l: List) {
  const tall = H / l.list.length
  l.list.forEach((r, i) => {
    const on = i === l.at
    const y = tall * i + tall / 2 + 8
    if (on) { ink(255); ctx.fillRect(0, tall * i + 8, 5, tall - 16) }
    type(22, on ? 700 : 500); ink(on ? 255 : i === l.list.length - 1 ? 125 : 170) // the way out is quieter than the questions
    const rw = ctx.measureText(r.right).width
    ctx.fillText(r.right, W - PAD - rw, y)
    // a title too long loses the end of its event, never its own item: that is what tells two rows apart
    const cutAt = r.text.lastIndexOf(': ')
    const tail = cutAt > 0 ? r.text.slice(cutAt) : ''
    const room = W - PAD - rw - 32
    ctx.fillText(ctx.measureText(r.text).width <= room ? r.text : clip(r.text.slice(0, r.text.length - tail.length), room - ctx.measureText(tail).width) + tail, 16, y)
  })
}

function drawBoard(s: Standing) {
  const signed = (n: number) => money(n).replace('-', '\u2212') // a minus as wide as the plus
  type(64, 700); ink(255); ctx.fillText(signed(s.pnl), PAD, 62)
  type(19, 600); ink(200); ctx.fillText(`Play money profit   rank ${s.rank} of ${s.of}`, PAD, 96)
  s.rows.forEach((r, i) => {
    type(20, r.me ? 700 : 500); ink(r.me ? 255 : 180)
    const amount = signed(r.pnl)
    const aw = ctx.measureText(amount).width
    ctx.fillText(clip(`${r.rank ?? i + 1}  ${r.me ? 'You' : r.name}`, 250 - aw), 308, 24 + i * 29)
    ctx.fillText(amount, W - PAD - aw, 24 + i * 29)
  })
  if (s.last) { type(19); ink(170); ctx.fillText(clip(s.last, W - 2 * PAD), PAD, 190) }
}

const bridge = await waitForEvenAppBridge()
const text = (i: number, y: number, h: number, extra: Partial<TextContainerProperty> = {}) => new TextContainerProperty({
  xPosition: 0, yPosition: y, width: W, height: h, borderWidth: 0, paddingLength: PAD,
  containerID: i + 1, containerName: TEXTS[i], content: ' ', isEventCapture: 0, ...extra,
})
// ponytail: the band is images pushed whenever they change, and Even's docs give about 800 ms for a full screen of them.
// If that lags on real G2, move the words back into text containers and keep images for the standings only.
const page = {
  containerTotalNum: 6,
  // the gesture line is the one that teaches: it gets full brightness, the status line above stays dim
  textObject: [text(0, 0, 40, { textColor: 2 }), text(1, 246, 42, { isEventCapture: 1 })],
  imageObject: TILES.map(([x, y, h], i) => new ImageContainerProperty({ xPosition: x, yPosition: 42 + y, width: 288, height: h, containerID: 3 + i, containerName: `band${i}` })),
}
// after a page reload the startup page already exists: rebuild it instead
if (await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)) !== StartUpPageCreateResult.success) {
  console.log('page rebuilt', await bridge.rebuildPageContainer(new RebuildPageContainer(page)))
}
document.getElementById('m-top')!.after(canvas)

// The secret that makes these glasses someone's: made once, kept by the Even app, sent to the league server with every request.
const kept = await Promise.race([bridge.getLocalStorage('key').catch(() => ''), new Promise<string>(r => setTimeout(r, 1500, ''))]) // never wait on storage for good
const KEY = kept || localStorage.getItem('key') || [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')
localStorage.setItem('key', KEY)
bridge.setLocalStorage('key', KEY).catch(() => {})
const auth = { authorization: `Bearer ${KEY}` }

let shown: string[] = []
const sent: Uint8Array[] = []
let queue = Promise.resolve()
const render = () => (queue = queue.then(async () => {
  const s = view()
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if ('list' in s.hero) drawList(s.hero)
  else if ('says' in s.hero) drawAsk(s.hero)
  else if ('rows' in s.hero) drawBoard(s.hero)
  else if (s.hero.result) drawResult(s.hero, s.hero.result)
  else drawCard(s.hero)
  for (const [i, [x, y, h]] of TILES.entries()) {
    const rgba = ctx.getImageData(x, y, 288, h).data
    const gray = new Uint8Array(288 * h)
    for (let p = 0; p < gray.length; p++) gray[p] = SENT[rgba[p * 4 + 1]]
    if (sent[i]?.every((v, p) => v === gray[p])) continue
    sent[i] = gray
    const result = await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: 3 + i, containerName: `band${i}`, imageData: gray }))
    if (String(result) !== 'success') console.error('image update failed', result)
  }
  // The two text lines are set in the glasses' own font: ASCII and Latin-1 with its accented letters, little beyond
  // (the glyph tables Even's design guidelines point to).
  // A Latin letter from further out keeps its base instead of being dropped: "š" is shown as "s".
  const lines = [s.top, s.hint].map(t => t.replace(/[\u0100-\u024f]/g, ch => ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
  for (let i = 0; i < 2; i++) {
    if (lines[i] !== shown[i]) await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: TEXTS[i], content: lines[i] }))
  }
  shown = lines
  document.getElementById('m-top')!.textContent = s.top
  document.getElementById('m-line')!.textContent = s.hint
  console.log('view', JSON.stringify({ mode, side, ...s }))
}).catch(e => console.error('render failed', String(e)))) // one failed draw must not freeze the screen for good

function show(next: Mode, card: Card = { big: '' }) {
  if (next === 'question' && (mode === 'sent' || mode === 'message')) took = Date.now()
  mode = next
  note = card
  clearTimeout(timer)
  if (next === 'sending') timer = window.setTimeout(send, GRACE_MS)
  if (next === 'sent' || next === 'message') timer = window.setTimeout(onward, LINGER_MS)
  render()
}

const post = (path: string, body: object) => fetch(`${LEAGUE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(body) })
  .then(r => (r.ok ? r.json() : Promise.reject(new Error(`league server ${r.status}`))))

// The next question waiting, or the standings.
function onward() {
  asked = inbox.shift()
  show(asked ? 'question' : 'idle')
}

// A bet the server refused for want of a price leaves its question first in line: closing the notice brings it back.
async function send() {
  const q = asked!
  const answer = side
  posting = true
  render()
  try {
    const done = await post('/answer', { market: q.market, side: answer, messageId: q.messageId })
    placed = done.position
    posted = Boolean(done.posted)
    if (done.gone) return show('message', { big: 'That question is no longer open', sub: 'Ask it again' }) // the server no longer holds it
    if (done.broke) return show('message', { big: 'Out of play money', sub: 'Nothing was bet' })
    if (!placed) { inbox.unshift(q); return show('message', { big: 'No price on that side right now', sub: 'Nothing was bet' }) }
    latest = `Last: ${answerWord(answer, q.market.outcomes)}, ${q.market.title}`
    show('sent')
  } catch {
    // no word back: the bet may be in or not. The question is not asked again, so it cannot be bet twice.
    show('message', { big: 'No answer from the league', sub: 'Check the group: the bet may be in' })
  } finally {
    posting = false
  }
}

function skip() {
  if (asked?.messageId) post('/skip', { messageId: asked.messageId }).catch(() => {})
  onward()
}

async function find(words: string) {
  heard = words.trim()
  if (!heard) return show('message', { big: "Didn't catch that", sub: 'Hold and say a few words' })
  show('busy', { big: 'Asking Polymarket...' })
  try {
    choices = (await post('/search', { words: heard })).markets
  } catch (e) {
    return show('message', { big: 'Polymarket unreachable', sub: String(e) })
  }
  if (!choices.length) return show('message', { big: 'No Polymarket question on that', sub: 'Hold and try other words' })
  at = 0
  show('choices')
}

function wav(chunks: Uint8Array[]) {
  const size = chunks.reduce((n, c) => n + c.length, 0)
  const head = new DataView(new ArrayBuffer(44))
  const str = (at: number, s: string) => [...s].forEach((ch, i) => head.setUint8(at + i, ch.charCodeAt(0)))
  str(0, 'RIFF'); head.setUint32(4, 36 + size, true); str(8, 'WAVEfmt '); head.setUint32(16, 16, true)
  head.setUint16(20, 1, true); head.setUint16(22, 1, true); head.setUint32(24, 16000, true); head.setUint32(28, 32000, true)
  head.setUint16(32, 2, true); head.setUint16(34, 16, true); str(36, 'data'); head.setUint32(40, size, true)
  return new Blob([head, ...chunks] as BlobPart[], { type: 'audio/wav' })
}

async function listen() {
  pcm = []
  show('listening')
  timer = window.setTimeout(release, 15_000) // a release that never arrives must not leave the microphone open
  await bridge.audioControl(true)
}

// the league server passes the recording to its speech-to-text engine
// The finger and the fifteen-second limit can both end a recording: it ends once.
let closing = false
async function release() {
  if (mode !== 'listening' || closing) return
  closing = true
  clearTimeout(timer)
  await bridge.audioControl(false).finally(() => { closing = false })
  show('busy', { big: 'Transcribing...' })
  let words = ''
  try {
    const res = await fetch(`${LEAGUE}/stt`, { method: 'POST', headers: auth, body: wav(pcm) })
    if (!res.ok) throw new Error(`speech-to-text ${res.status}`)
    words = String((await res.json()).text)
  } catch {
    return show('message', { big: 'Speech-to-text is off', sub: 'Type the words in the phone panel' })
  }
  await find(words)
}

function gesture(t: OsEventTypeList) {
  if (t === OsEventTypeList.DOUBLE_CLICK_EVENT) return void bridge.shutDownPageContainer(1)
  // ponytail: on real G2 a tap followed at once by a hold opens the system menu instead; untested here
  if (t === OsEventTypeList.LONG_PRESS_EVENT) {
    // not over a question: it would be lost
    if (mode === 'idle' || mode === 'choices' || mode === 'sent' || mode === 'message') listen()
    return
  }
  if (t === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
    if (mode === 'listening') release()
    return
  }
  const swipe = t === OsEventTypeList.SCROLL_TOP_EVENT ? -1 : t === OsEventTypeList.SCROLL_BOTTOM_EVENT ? 1 : 0
  const tap = t === OsEventTypeList.CLICK_EVENT
  if (mode === 'question') {
    // a question that has just replaced a notice is not skipped by the tap that meant to close the notice
    if (swipe) { side = swipe < 0 ? 'YES' : 'NO'; show('sending') } else if (tap && Date.now() - took > 800) skip()
  } else if (mode === 'sending') {
    if (tap && !posting) show('question')
  } else if (mode === 'choices') {
    if (swipe) { at = (at + swipe + choices.length + 1) % (choices.length + 1); render() }
    else if (tap) { if (choices[at]) { asked = { market: choices[at], from: '' }; show('question') } else onward() }
  } else if (tap && (mode === 'sent' || mode === 'message')) onward()
}

// CLICK_EVENT is 0 and omitted on the wire: default only inside a present envelope
const typeOf = (env?: { eventType?: OsEventTypeList }) => (env ? env.eventType ?? OsEventTypeList.CLICK_EVENT : null)
bridge.onEvenHubEvent(event => {
  const audio = event.audioEvent?.audioPcm
  if (audio) { if (mode === 'listening') pcm.push(audio); return }
  const t = typeOf(event.sysEvent) ?? typeOf(event.textEvent)
  if (t != null) gesture(t)
})

const KEYS: Record<string, OsEventTypeList> = {
  ArrowUp: OsEventTypeList.SCROLL_TOP_EVENT, ArrowDown: OsEventTypeList.SCROLL_BOTTOM_EVENT, Enter: OsEventTypeList.CLICK_EVENT,
}
const typing = (e: Event) => e.target instanceof HTMLInputElement
addEventListener('keydown', e => {
  if (typing(e)) return
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) gesture(OsEventTypeList.LONG_PRESS_EVENT) }
  else if (e.key in KEYS) { e.preventDefault(); gesture(KEYS[e.key]) }
})
addEventListener('keyup', e => { if (e.code === 'Space' && !typing(e)) gesture(OsEventTypeList.LONG_PRESS_RELEASE_EVENT) })
document.getElementById('words-form')!.addEventListener('submit', e => {
  e.preventDefault()
  const input = document.getElementById('words') as HTMLInputElement
  if (mode === 'idle' || mode === 'choices' || mode === 'sent' || mode === 'message') find(input.value) // where a hold would listen
  input.value = ''
  input.blur()
})

// A screen the wearer is not acting on can give way to what the group sends.
const calm = () => mode === 'idle' || mode === 'sent' || mode === 'message'
const handlers: [string, (data: any) => void][] = [] // what each kind of event from the league does
const on = (type: string, fn: (data: any) => void) => handlers.push([type, fn])
const preset = new URLSearchParams(location.search).get('say') // words to look up as soon as the glasses are linked
let linked = false
on('state', s => {
  standing = s
  if (mode === 'message' && note.result && s.of > 1) note.result.rank = `Rank ${s.rank} of ${s.of}`
  if (mode !== 'pair') return void render()
  show('idle')
  if (preset && !linked) find(preset)
  linked = true
})
// Not linked to a group: the server hands out a code, and whoever sends it in a group becomes the wearer there.
on('pair', p => show('pair', {
  big: `/glasses ${p.code.slice(0, 3)} ${p.code.slice(3)}`,
  sub: p.bot ? `Add @${p.bot} to your Telegram group\nthen send this in the group` : 'Send this in your Telegram group',
}))
on('question', (q: Question) => {
  // after a reconnection the server asks again what was on its way: a question already here is not taken twice
  if (q.messageId && [asked, ...inbox].some(x => x?.messageId === q.messageId)) return
  if (calm()) { asked = q; show('question') } else inbox.push(q)
})
// A notice says who is concerned first, closes by itself, and leaves its headline on the standings.
const notice = (big: string, question: string, sub: string, result?: Card['result']) => {
  latest = `${big}: ${question}`
  if (calm()) show('message', { big, sub: `${sub}\n${question}`, result })
}
on('counter', c => notice(`${c.name} is ${c.same ? 'with you' : 'against you'}`, c.question, `${c.answer}, $${c.stake} play money`))
on('settled', s => {
  if (s.pnl == null) return notice(s.text, s.question, s.text)
  const won = s.pnl >= 0
  const label = won ? 'You won' : 'You lost'
  const amount = `$${Math.abs(s.pnl)}`
  notice(`${label} ${amount}`, s.question, s.text, { won, label, amount })
})

// The browser reopens the feed by itself after a network error. An answer that is not a 200 closes it for good: it is then opened again here.
function connect() {
  const feed = new EventSource(`${LEAGUE}/events?key=${KEY}`)
  for (const [type, fn] of handlers) feed.addEventListener(type, e => fn(JSON.parse((e as MessageEvent).data)))
  feed.onerror = () => {
    if (mode === 'pair') show('pair', { big: 'Looking for the league...', sub: LEAGUE })
    if (feed.readyState === EventSource.CLOSED) setTimeout(connect, 5000)
  }
}
connect()
render()
