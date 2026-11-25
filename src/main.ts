import {
  waitForEvenAppBridge, TextContainerProperty, ImageContainerProperty, CreateStartUpPageContainer, RebuildPageContainer,
  TextContainerUpgrade, ImageRawDataUpdate, OsEventTypeList, StartUpPageCreateResult, MenuContainerProperty, MenuItemProperty,
} from '@evenrealities/even_hub_sdk'
import { findMarkets, type Market } from './polymarket'
import { ticket, type Ticket } from './bet'
import { betHint, betLine, bookLine, counterLine, flat, gainLine, moneyWord, offerLine, pct, resolved, rest, stakeLine, takenLine, what, type Countered } from './words'

// Gestures mean one thing on every screen: a tap moves on or closes, a swipe sets the number, a hold acts (listen, bet).
type Bet = Ticket & { title: string; outcomes?: string[]; you: number; market: number; at: number }
type Mode = 'idle' | 'listening' | 'busy' | 'claim' | 'market' | 'taken' | 'message'
// The three things the drawn band in the middle of the screen can show.
type Card = { big: string; sub?: string } // sub holds up to three lines
// moved: the wearer has set a number of their own. big: what it leads to, fullest wording first.
// small: what to do, or what the bet returns. live: a bet is on offer.
type Gauge = { title: string; market: number; you: number; what: string; moved: boolean; big: string[]; small: string; live: boolean }
type Standing = { rank: number; of: number; pnl: number; cash: number; open: number; rows: { name: string; pnl: number; me: boolean }[]; last?: string }
type Screen = { top: string; hero: Card | Gauge | Standing; hint: string }

const STEP = 0.05
const LINGER_MS = 10_000 // a confirmation or a notice closes by itself. A design choice: no study found backs a duration
const LEAGUE = (import.meta.env.VITE_LEAGUE_URL as string | undefined) ?? 'http://localhost:8787'
const W = 576
const H = 200
const PAD = 6
const TEXTS = ['top', 'hint']
// The band is four image containers, since the SDK caps one at 288 x 144. Each is [x, y, height] inside the band.
// The market's title fills the top pair, so a swipe on the gauge only pushes the bottom pair.
const TILES = [[0, 0, 56], [288, 0, 56], [0, 56, 144], [288, 56, 144]]

const paper: { bankroll: number; bets: Bet[] } = JSON.parse(localStorage.getItem('paper') ?? 'null') ?? { bankroll: 1000, bets: [] }

let mode: Mode = 'idle'
let claim = ''
let from = '' // who made the claim in the group; empty when it was heard or typed
let standing: Standing | undefined // league table pushed by the server
let posted = false
let pro = localStorage.getItem('pro') === '1' // market numbers instead of plain words; see words.ts
let note: () => Card = () => ({ big: '' }) // read at draw time, so a message follows the mode
let markets: Market[] = []
let pick = 0
let you = 0
let moved = false
let linger: number | undefined
let pcm: Uint8Array[] = []
let last: Bet | undefined = paper.bets[paper.bets.length - 1]
// the last thing that happened, kept on the standings once its notice has closed
let latest = () => (last ? `Last: ${stakeLine(last, last.outcomes, pro, last.title)}, ${rest(last.title, pro)}` : '')

const money = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}$${Math.abs(n)}`
// stakes are sized on the league's cash when there is a league: it is the balance the pro mode shows
const bank = () => standing?.cash ?? paper.bankroll
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s)

function view(): Screen {
  const funds = standing
    ? `${moneyWord(pro)} league   ${standing.open} open bet${standing.open === 1 ? '' : 's'}${pro ? `   cash $${standing.cash}` : ''}`
    : `${moneyWord(pro)} $${Math.round(paper.bankroll)}   ${paper.bets.length} open`
  const heard = claim ? cut(`${from || 'Heard'}: ${claim}`, 54) : ' '
  if (mode === 'claim') return { top: ' ', hero: { big: `“${claim}”`, sub: `${from}, in the group` }, hint: 'tap: how likely is it?' }
  if (mode === 'listening') return { top: ' ', hero: { big: 'Listening...', sub: 'Release when the claim is made' }, hint: 'release: how likely is it?' }
  if (mode === 'busy') return { top: heard, hero: note(), hint: ' ' }
  if (mode === 'message') return { top: heard, hero: note(), hint: 'tap: close' }
  if (mode === 'taken' && last) return {
    top: posted ? 'Posted to the group' : `${moneyWord(pro)} bet placed`,
    hero: { big: stakeLine(last, last.outcomes, pro, last.title), sub: `${takenLine(last, last.outcomes, pro)}\n${rest(last.title, pro)}` },
    hint: 'tap: close',
  }
  if (mode === 'market') {
    const m = markets[pick]
    const t = ticket(you, m.bid, m.ask, bank())
    const next = pick + 1 >= markets.length ? 'tap: close' : pro ? `tap: other market ${pick + 1}/${markets.length}` : 'tap: wrong question? next'
    return {
      top: pro ? bookLine({ ...m, last: m.prob }) : ' ',
      hero: {
        title: m.title, market: m.prob, you, moved, live: Boolean(t), what: what(m.outcomes),
        big: !t ? [you === m.prob ? 'Nothing to bet' : 'Too close to bet']
          : pro ? betLine(t, m.outcomes, true) : [offerLine(t)],
        small: !moved ? 'And you? Swipe up or down'
          : !t ? (you === m.prob ? 'You say the same as Polymarket' : 'Swipe further away from Polymarket') : pro ? '' : gainLine(t, m.outcomes),
      },
      // in plain words a ready bet shows one gesture only; the tap still skips
      hint: !t ? next : pro ? `${betHint(true)}   ${next}` : betHint(false),
    }
  }
  const before = latest()
  return {
    top: funds,
    hero: standing?.rows.length ? { ...standing, last: before }
      : { big: 'Hold while someone makes a claim', sub: `Release to see how likely it is${before ? `\n${before}` : ''}` },
    hint: 'hold: capture a claim said out loud',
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
  const subs = c.sub ? c.sub.split('\n') : []
  const bottom = H - (subs.length ? 28 * subs.length + 6 : 0)
  const top = 0
  subs.forEach((s, i) => { type(21); ink(i ? 170 : 210); ctx.fillText(clip(s, W - 2 * PAD), PAD, H - 10 - 28 * (subs.length - 1 - i)) })
  for (const px of [48, 40, 33, 27, 23]) {
    type(px, 650)
    const lead = px * 1.15
    const all = wrap(c.big, W - 2 * PAD)
    const rows = all.slice(0, Math.floor((bottom - top) / lead))
    if (rows.length < all.length) {
      if (px > 23) continue // try a smaller size before cutting text
      rows[rows.length - 1] = clip(`${rows[rows.length - 1]} ${all[rows.length]}`, W - 2 * PAD)
    }
    ink(255)
    rows.forEach((r, i) => ctx.fillText(r, PAD, top + (bottom - top - rows.length * lead) / 2 + lead * i + px * 0.88))
    return
  }
}

// One line set in several sizes, each part [text, px, weight, level]. Centred on `on` when given, and kept inside the band.
function run(parts: [string, number, number, number][], baseline: number, on?: number) {
  const widths = parts.map(([s, px, weight]) => { type(px, weight); return ctx.measureText(s).width })
  const total = widths.reduce((sum, w) => sum + w, 0)
  let at = on == null ? PAD : Math.max(PAD, Math.min(W - PAD - total, on - total / 2))
  parts.forEach(([s, px, weight, level], i) => { type(px, weight); ink(level); ctx.fillText(s, at, baseline); at += widths[i] })
}

function drawGauge(g: Gauge) {
  // The title is the subject of everything below, on one line when it fits. It stays inside the top pair of tiles,
  // and everything under it inside the bottom pair.
  type(20, 600); ink(210)
  const rows = wrap(flat(g.title), W - 2 * PAD)
  rows.slice(0, 2).forEach((r, i) => ctx.fillText(i === 1 && rows.length > 2 ? clip(`${r} ${rows[2]}`, W - 2 * PAD) : r, PAD, (rows.length > 1 ? 19 : 20) + 23 * i))
  // The scale has two ends and two marks, nothing else: graduations pull answers towards them, a bar between the marks
  // was read as a third thing, and thin strokes do not survive a soft focus.
  const x = (p: number) => 20 + p * (W - 40)
  const y = 98
  const xm = x(g.market)
  const xy = x(g.you)
  ink(150); ctx.fillRect(20, y - 1, W - 40, 3)
  for (const end of [20, W - 20]) ctx.fillRect(end - 1, y - 7, 3, 15)
  ink(255); ctx.fillRect(xm - 2, y - 14, 5, 29)
  for (const [r, level] of [[14, 0], [11, 255], [5, 0]]) { ink(level); ctx.beginPath(); ctx.arc(xy, y + 0.5, r, 0, 7); ctx.fill() }
  if (g.moved) { // each mark carries its own number, the wearer's above the ring and the market's under its tick: they cannot collide
    run([['You ', 19, 600, 210], [pct(g.you), 28, 700, 255], [g.what, 19, 600, 210]], 77, xy)
    run([[`Polymarket ${pct(g.market)}${g.what}`, 17, 600, 200]], 129, xm)
  }
  // The big line is the point of the screen: the market's answer first, then what the wearer's number leads to.
  // When the wording is too wide: a smaller size first, then the shorter wording, and only then a cut.
  if (!g.moved) run([['Polymarket says ', 22, 600, 200], [pct(g.market), 46, 700, 255], [g.what, 22, 600, 200]], 158)
  else {
    const weight = g.live ? 700 : 500
    const tries = g.big.flatMap(s => [36, 32, 28, 24].slice(g.live ? 0 : 2).map((px): [string, number] => [s, px]))
    const [line, px] = tries.find(([s, size]) => { type(size, weight); return ctx.measureText(s).width <= W - 2 * PAD }) ?? tries[tries.length - 1]
    type(px, weight); ink(g.live ? 255 : 190); ctx.fillText(clip(line, W - 2 * PAD), PAD, 168)
  }
  // under it: what to do, or what the bet returns
  type(g.moved ? 18 : 24, g.moved ? 500 : 600); ink(g.moved ? 200 : 255)
  ctx.fillText(clip(g.small, W - 2 * PAD), PAD, 195)
}

function drawBoard(s: Standing) {
  type(64, 700); ink(255); ctx.fillText(money(s.pnl), PAD, 62)
  type(19, 600); ink(200); ctx.fillText(`${moneyWord(pro)} profit   rank ${s.rank} of ${s.of}`, PAD, 96)
  s.rows.forEach((r, i) => {
    type(20, r.me ? 700 : 500); ink(r.me ? 255 : 180)
    const amount = money(r.pnl)
    const aw = ctx.measureText(amount).width
    ctx.fillText(clip(`${i + 1}  ${r.me ? 'You' : r.name}`, 250 - aw), 308, 24 + i * 29)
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
// If a swipe lags on real G2, shrink the gauge to a thin strip and move the words back into text containers.
const PRO_ITEM = 1
const page = {
  containerTotalNum: 6,
  // the gesture line is the one that teaches: it gets full brightness, the status line above stays dim
  textObject: [text(0, 0, 40, { textColor: 2 }), text(1, 246, 42, { isEventCapture: 1 })],
  imageObject: TILES.map(([x, y, h], i) => new ImageContainerProperty({ xPosition: x, yPosition: 42 + y, width: 288, height: h, containerID: 3 + i, containerName: `band${i}` })),
  // the same switch as on the phone, in the glasses' own menu. Its label is fixed: changing it would mean rebuilding the page.
  menuObject: new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Pro numbers on/off', itemID: PRO_ITEM })] }),
}
// after a page reload the startup page already exists: rebuild it instead
if (await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)) !== StartUpPageCreateResult.success) {
  console.log('page rebuilt', await bridge.rebuildPageContainer(new RebuildPageContainer(page)))
}
document.getElementById('m-top')!.after(canvas)

let shown: string[] = []
const sent: Uint8Array[] = []
let queue = Promise.resolve()
const render = () => (queue = queue.then(async () => {
  const s = view()
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if ('rows' in s.hero) drawBoard(s.hero)
  else if ('market' in s.hero) drawGauge(s.hero)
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
  const lines = [s.top, s.hint]
  for (let i = 0; i < 2; i++) {
    if (lines[i] !== shown[i]) await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: TEXTS[i], content: lines[i] }))
  }
  shown = lines
  document.getElementById('m-top')!.textContent = s.top
  document.getElementById('m-line')!.textContent = s.hint
  document.getElementById('ledger')!.textContent = paper.bets.map(b => `${betLine(b, b.outcomes, pro, b.title)[0]}   ${rest(b.title, pro)}`).join('\n')
  console.log('view', JSON.stringify({ mode, pro, claim, pick, you, ...s }))
}).catch(e => console.error('render failed', String(e)))) // one failed draw must not freeze the screen for good

function show(next: Mode, card: Card | (() => Card) = { big: '' }) {
  mode = next
  note = typeof card === 'function' ? card : () => card
  clearTimeout(linger)
  if (next === 'taken' || next === 'message') linger = window.setTimeout(() => show('idle'), LINGER_MS)
  render()
}

const toggle = document.getElementById('pro') as HTMLInputElement
toggle.checked = pro
function setPro(on: boolean) {
  pro = on
  localStorage.setItem('pro', on ? '1' : '0')
  toggle.checked = on
  render()
}
toggle.addEventListener('change', () => { setPro(toggle.checked); toggle.blur() }) // blur: a focused checkbox would swallow the key shortcuts

function openMarket(i: number) {
  pick = i
  you = markets[i].prob
  moved = false
  show('market')
}

async function handleClaim(text: string, author = '') {
  claim = text.trim()
  from = author
  if (!claim) return show('message', { big: "Didn't catch that", sub: 'Hold and try again' })
  show('busy', { big: 'Asking Polymarket...' })
  try {
    // the league server chooses with its language model; without a server the glasses ask Polymarket themselves, by key words
    markets = await fetch(`${LEAGUE}/markets`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ claim }) })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(r => r.markets as Market[]).catch(() => findMarkets(claim))
  } catch (e) {
    return show('message', { big: 'Polymarket unreachable', sub: String(e) })
  }
  if (!markets.length) return show('message', { big: 'No Polymarket question on that', sub: 'Try again with the name of the team, the person or the price' })
  openMarket(0)
}

function nudge(d: number, step: number) {
  const p = markets[pick].prob
  const next = Math.round((you + d * step) * 100) / 100
  moved = true
  // the market price is a detent: stop on it when a step reaches or crosses it. Never clamp across it on near-settled markets
  you = Math.abs(next - p) < 0.01 || (you - p) * (next - p) < 0 ? p : Math.min(Math.max(0.99, p), Math.max(Math.min(0.01, p), next))
  render()
}

function take() {
  const m = markets[pick]
  const t = ticket(you, m.bid, m.ask, bank())
  if (!t) return
  const bet = last = { ...t, title: m.title, outcomes: m.outcomes, you, market: m.prob, at: Date.now() }
  latest = () => `Last: ${stakeLine(bet, bet.outcomes, pro, bet.title)}, ${rest(bet.title, pro)}`
  paper.bankroll -= t.stake
  paper.bets.push(last)
  localStorage.setItem('paper', JSON.stringify(paper))
  posted = false
  show('taken')
  fetch(`${LEAGUE}/position`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ claim, by: from, you, market: m, ticket: t }),
  }).then(r => r.json()).then(r => { posted = Boolean(r.posted); render() }).catch(() => {}) // the league server is optional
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

// the league server passes the recording to its speech-to-text engine
async function transcribe(chunks: Uint8Array[]) {
  const res = await fetch(`${LEAGUE}/stt`, { method: 'POST', body: wav(chunks) })
  if (!res.ok) throw new Error(`speech-to-text ${res.status}`)
  return String((await res.json()).text)
}

async function listen() {
  pcm = []
  claim = ''
  from = ''
  show('listening')
  await bridge.audioControl(true)
}

async function release() {
  await bridge.audioControl(false)
  show('busy', { big: 'Transcribing...' })
  let heard = ''
  try {
    heard = await transcribe(pcm)
  } catch {
    return show('message', { big: 'Speech-to-text is off', sub: 'Type the claim in the phone panel' })
  }
  await handleClaim(heard)
}

function gesture(t: OsEventTypeList) {
  if (t === OsEventTypeList.DOUBLE_CLICK_EVENT) return void bridge.shutDownPageContainer(1)
  // ponytail: on real G2 a tap followed at once by a hold opens the system menu instead; untested here
  if (t === OsEventTypeList.LONG_PRESS_EVENT) {
    if (mode === 'market') take()
    else if (mode !== 'listening' && mode !== 'busy') listen()
    return
  }
  if (t === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
    if (mode === 'listening') release()
    return
  }
  if (mode === 'market') {
    if (t === OsEventTypeList.SCROLL_TOP_EVENT) nudge(1, STEP)
    else if (t === OsEventTypeList.SCROLL_BOTTOM_EVENT) nudge(-1, STEP)
    else if (t === OsEventTypeList.CLICK_EVENT) pick + 1 < markets.length ? openMarket(pick + 1) : show('idle') // a tap never bets
  } else if (t === OsEventTypeList.CLICK_EVENT && mode === 'claim') handleClaim(claim, from)
  else if (t === OsEventTypeList.CLICK_EVENT && (mode === 'taken' || mode === 'message')) show('idle')
}

// CLICK_EVENT is 0 and omitted on the wire: default only inside a present envelope
const typeOf = (env?: { eventType?: OsEventTypeList }) => (env ? env.eventType ?? OsEventTypeList.CLICK_EVENT : null)
bridge.onEvenHubEvent(event => {
  const audio = event.audioEvent?.audioPcm
  if (audio) { if (mode === 'listening') pcm.push(audio); return }
  if (event.menuItemClickEvent) { if (event.menuItemClickEvent.itemID === PRO_ITEM) setPro(!pro); return }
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
document.getElementById('claim-form')!.addEventListener('submit', e => {
  e.preventDefault()
  const input = document.getElementById('claim') as HTMLInputElement
  handleClaim(input.value)
  input.value = ''
  input.blur()
})
document.getElementById('reset')!.addEventListener('click', () => { localStorage.removeItem('paper'); location.reload() })

const calm = () => mode === 'idle' || mode === 'claim' || mode === 'taken' || mode === 'message'
const feed = new EventSource(`${LEAGUE}/events`)
const on = (type: string, fn: (data: any) => void) => feed.addEventListener(type, e => fn(JSON.parse((e as MessageEvent).data)))
on('state', s => { standing = s; render() })
on('claim', c => { if (calm()) { claim = c.text; from = c.from; show('claim') } })
// A notice says who is concerned first, closes by itself, and leaves its headline on the standings.
const notice = (big: () => string, title: string, sub: () => string) => {
  latest = () => `${big()}: ${flat(title)}`
  if (!calm()) return
  claim = ''
  show('message', () => ({ big: big(), sub: sub() }))
}
on('counter', (c: Countered & { name: string; title: string }) =>
  notice(() => `${c.name} bets ${c.same ? 'with you' : 'against you'}`, c.title, () => `${counterLine(c, pro, c.title)}\n${rest(c.title, pro)}`))
on('settled', s =>
  notice(() => (s.pnl == null ? resolved(s.outcome, pro) : s.pnl >= 0 ? `You won $${s.pnl}` : `You lost $${-s.pnl}`), s.title, () => `${resolved(s.outcome, pro)}\n${flat(s.title)}`))

const preset = new URLSearchParams(location.search).get('claim')
if (preset) handleClaim(preset)
else render()
