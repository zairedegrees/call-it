import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill, Audio, Img, Sequence, Series, interpolate, staticFile, useCurrentFrame } from 'remotion'
import run from '../public/hud/run.json'
import { Chat, Footage, Phone, Pov, Words, rise, type Msg } from './parts'
import { BG, FG, FONT, MONO, scenes, sec } from './plan'

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
// Everything hangs from one corner: 110 from the left, 104 from the bottom.
const corner: CSSProperties = { position: 'absolute', left: 110, bottom: 104 }
const caption: CSSProperties = { ...corner, width: 1500, color: '#fff', fontWeight: 400, filter: 'drop-shadow(0 2px 20px rgba(0,0,0,0.6))' } // over footage
const quiet = 0.62

// The automated run that gave the glasses' screens also kept what the bot sent (public/hud/run.json). In order:
// the list of questions, the question waiting for the wearer, the card, the card once a friend is in.
type Sent = { body: { text: string; reply_markup?: { inline_keyboard: { text: string }[][] } } }
const [offer, waiting, card, countered]: Sent[] = run.telegram
const keys = (s: Sent) => s.body.reply_markup?.inline_keyboard.map(row => row.map(k => k.text))
const BOT = 'Call It'
const Group = ({ at, messages }: { at: number; messages: Msg[] }) => (
  <>
    <Phone at={at}><Chat title="The League" members="5 members" messages={messages} /></Phone>
    <div style={{ position: 'absolute', left: 110, bottom: 40, fontFamily: FONT, fontSize: 21, color: FG, opacity: 0.55 }}>Chat redrawn · the bot's own messages, from the automated run</div>
  </>
)

const Gone = ({ at, children }: { at: number; children: ReactNode }) => {
  const frame = useCurrentFrame()
  return <div style={{ opacity: interpolate(frame, [sec(at), sec(at) + 8], [1, 0], clamp) }}>{children}</div>
}

// 1. A friend says something bold; the question is already in front of the wearer's eyes.
const Hook = () => (
  <Pov clip="bar" shots={[[2.9, '06-question']]} push={[2.4, 5.4, 1, 1.3]}>
    <Gone at={4.9}><Words text={'"Bitcoin is about to crash."'} at={0.5} size={76} style={caption} /></Gone>
    <Sequence from={sec(5.3)}><Words text="Don't argue. Call it." strong="Call it" size={120} style={caption} /></Sequence>
  </Pov>
)

// What the app is made of, said before its name: Polymarket's and Telegram's own marks (public/marks.svg).
const Marks = ({ height }: { height: number }) => {
  const t = rise(useCurrentFrame(), 0)
  return <Img src={staticFile('marks.svg')} style={{ display: 'block', height, marginBottom: height * 0.2, opacity: t, transform: `translateY(${(1 - t) * 30}px)` }} />
}

// 2. The name.
const Title = () => (
  <AbsoluteFill style={{ background: BG }}>
    <div style={{ ...corner, width: 1500 }}>
      <Marks height={190} />
      <Words text="Call It" strong="It" at={0.3} size={300} style={{ letterSpacing: '-0.04em', lineHeight: 1 }} />
      <Words text="A prediction league in your Telegram group, played from your glasses." at={1} size={46} style={{ marginTop: 26, width: 1000, opacity: quiet }} />
    </div>
  </AbsoluteFill>
)

const Typed = ({ text, at }: { text: string; at: number }) => {
  const frame = useCurrentFrame()
  const shown = Math.max(0, Math.min(text.length, Math.floor((frame - sec(at)) / 2.2)))
  return (
    <div style={{ fontFamily: MONO, fontSize: 92, fontWeight: 500, letterSpacing: '-0.03em', color: FG, height: 120 }}>
      {text.slice(0, shown)}<span style={{ opacity: Math.floor(frame / 8) % 2 ? 0 : 1 }}>▌</span>
    </div>
  )
}

// 3. Anyone in the group asks.
const TheCall = () => (
  <AbsoluteFill style={{ background: BG }}>
    <div style={{ position: 'absolute', left: 110, top: 150, width: 1060 }}>
      <Typed text={`/call ${run.words}`} at={1.5} />
      <Words text="Anyone in the group asks, in a few words." at={0.4} size={54} style={{ marginTop: 70, opacity: quiet }} />
      <Words text="The bot answers with live Polymarket questions." at={4} size={54} strong="live Polymarket" style={{ marginTop: 14 }} />
    </div>
    <Sequence from={sec(6.9)}><Words text="One tap sends it to your glasses." size={84} strong="One tap" style={{ ...corner, width: 1040 }} /></Sequence>
    <Group at={0.2} messages={[
      { at: 3, from: 'Maya', mine: true, text: `/call ${run.words}` },
      { at: 4.4, until: 7.5, from: BOT, text: offer.body.text, keys: keys(offer), press: [7.2, keys(offer)![0][0]] },
      { at: 7.5, edit: true, from: BOT, text: waiting.body.text },
    ]} />
  </AbsoluteFill>
)

// 4. The question lands on the glasses; one swipe answers. ROWS: [from, to, first row, last row, caption] of the question screen.
const ROWS: [number, number, number, number, string][] = [[2, 3, 46, 88, 'The question.'], [3, 4.3, 106, 164, 'What the market says.'], [4.3, 6.6, 168, 240, 'What each answer pays.']]
const TheAnswer = () => (
  <AbsoluteFill>
    <Pov clip="street" pause={[6.6, 1.6]} shots={[[0.6, '06-question'], [8.3, '09-sending'], [11.3, '10-sent']]} spots={ROWS.map(([from, to, y0, y1]) => [from, to, y0, y1])} push={[0.5, 2, 1, 1.32]}>
      {ROWS.map(([from, to, , , text]) => (
        <Sequence key={text} from={sec(from)} durationInFrames={sec(to - from)}><Words text={text} size={76} style={caption} /></Sequence>
      ))}
      <Sequence from={sec(10.1)}><Words text="$10 of play money, at the real price." at={0.3} size={56} strong="real" style={caption} /></Sequence>
    </Pov>
    <Sequence from={sec(6.6)} durationInFrames={sec(1.6)}>
      <AbsoluteFill>
        <Footage name="gesture" from={4.7} dim={0.85} />
        <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 34%)' }} />
        <Words text="One swipe." at={0.15} size={150} strong="swipe" style={caption} />
      </AbsoluteFill>
    </Sequence>
  </AbsoluteFill>
)

// 5. The answer becomes a card; a friend takes the other side.
const TheGroup = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Sequence durationInFrames={sec(5.6)}>
      <AbsoluteFill>
        <div style={{ ...corner, width: 1040 }}>
          <Words text="Your answer becomes a card in the group." at={0.3} size={96} strong="card" />
          <Words text="Friends take a side with one tap." at={2.6} size={54} style={{ marginTop: 30, opacity: quiet }} />
        </div>
        <Group at={0.1} messages={[
          { at: 0.6, until: 4.3, from: BOT, text: card.body.text, keys: keys(card), press: [4, 'Yes'] },
          { at: 4.3, edit: true, from: BOT, text: countered.body.text, keys: keys(countered) },
        ]} />
      </AbsoluteFill>
    </Sequence>
    <Sequence from={sec(5.6)}><Pov clip="kitchen" from={1} to={8.5} shots={[[0.4, '11-message']]} push={[0, 4, 1.12, 1.3]} /></Sequence>
  </AbsoluteFill>
)

// 6. Friends took sides, so there is a score: the standings, then a bet that settles.
const TheLeague = () => (
  <Pov clip="bar" from={5.2} shots={[[1.5, '14-idle'], [4.4, '13-message']]} push={[1.5, 4.4, 1.1, 1.3]}>
    <Sequence durationInFrames={sec(3)}><Words text="That makes it a league." at={0.2} size={84} strong="league" style={caption} /></Sequence>
    <Sequence from={sec(3.1)}><Words text="Live price. Settles when the market closes." at={0.2} size={56} strong="Live" style={caption} /></Sequence>
    {/* the market on screen is still open: say who closed it */}
    <Sequence from={sec(4.4)}><div style={{ position: 'absolute', right: 44, bottom: 64, fontFamily: FONT, fontSize: 21, color: 'rgba(255,255,255,0.6)' }}>Market closed by a test run for this shot · the real one ends Dec 31, 2026</div></Sequence>
  </Pov>
)

// A drawn microphone level beside the caption, for the hold: the app's own listening screen needs a real microphone to be captured.
const Listening = () => {
  const frame = useCurrentFrame()
  return (
    <div style={{ ...caption, display: 'flex', alignItems: 'center', gap: 30 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 96 }}>
        {Array.from({ length: 12 }, (_, i) => {
          const level = Math.abs(Math.sin(frame / 3.1 + i * 0.9) * Math.sin(frame / 7 + i * 0.35))
          return <div key={i} style={{ width: 4, height: (10 + 80 * level) * rise(frame, i / 40, 10), borderRadius: 2, background: '#fff' }} />
        })}
      </div>
      <Words text="Hold. Say a few words." at={0.3} size={84} strong="Hold" style={{ color: '#fff', fontWeight: 400 }} />
    </div>
  )
}

// 7. But nobody types in the middle of a match: by voice.
const TheVoice = () => (
  <Pov clip="couch" from={1.2} dim={0.9} shots={[[5.2, '01-choices'], [6.4, '02-choices'], [7, '03-choices'], [8, '04-question']]} push={[4.8, 6.8, 1, 1.3]}>
    <Sequence durationInFrames={sec(2.9)}><Words text="Nobody types a command in the middle of a match." at={0.3} size={56} strong="Nobody" style={caption} /></Sequence>
    <Sequence from={sec(2.9)} durationInFrames={sec(2.2)}><Listening /></Sequence>
    <Sequence from={sec(6.9)}><Words text="Transcribed on our own server. Never stored." at={0.2} size={56} strong="Never stored" style={caption} /></Sequence>
  </Pov>
)

// 8. What it is made of. Each line comes up as the voice says it: [words, the heavier one, the detail, their two seconds].
const MADE: [string, string, string, number, number][] = [
  ['Real odds.', 'Real', 'Live Polymarket prices, read-only', 0.3, 1.2],
  ['Real friends.', 'Real', 'A bot in your own Telegram group', 2.8, 3.2],
  ['Play money.', 'Play', 'No wallet, no funds at risk', 5.5, 7],
]
const Recap = () => {
  const frame = useCurrentFrame()
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ ...corner, width: 1700 }}>
        {MADE.map(([text, strong, detail, at, then]) => (
          <div key={text} style={{ display: 'flex', alignItems: 'baseline', padding: '22px 0', borderTop: `1px solid ${FG}2e`, opacity: rise(frame, at, 14) }}>
            <Words text={text} at={at} size={130} strong={strong} style={{ width: 880 }} />
            <Words text={detail} at={then} size={40} style={{ opacity: quiet }} />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}

// 9. The name again, and where to find it.
const Outro = () => {
  const t = rise(useCurrentFrame(), 2.6)
  return (
    <AbsoluteFill style={{ background: BG }}>
      <div style={{ ...corner, width: 1600 }}>
        <Marks height={150} />
        <Words text="Call It" strong="It" at={0.3} size={220} style={{ letterSpacing: '-0.04em', lineHeight: 1 }} />
        <Words text="Your friends talk. You call it." at={1.2} size={64} strong="call it" style={{ marginTop: 16 }} />
        <div style={{ fontFamily: MONO, fontSize: 30, color: FG, marginTop: 70, opacity: t }}>github.com/zairedegrees/call-it</div>
        <div style={{ fontFamily: FONT, fontSize: 26, color: FG, marginTop: 14, opacity: quiet * t }}>Heads Up: Even Realities Hackathon · Messaging & News · Crypto & DeFi</div>
        <div style={{ fontFamily: FONT, fontSize: 22, color: FG, marginTop: 10, opacity: quiet * t }}>An independent project, not affiliated with Polymarket or Telegram</div>
      </div>
    </AbsoluteFill>
  )
}

const SCENES = [Hook, Title, TheCall, TheAnswer, TheGroup, TheLeague, TheVoice, Recap, Outro]

export const Main = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Series>
      {SCENES.map((Scene, i) => (
        <Series.Sequence key={i} durationInFrames={scenes[i].frames}>
          <Scene />
          {scenes[i].voice && <Sequence from={8}><Audio src={staticFile(scenes[i].voice!.file)} /></Sequence>}
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
)
