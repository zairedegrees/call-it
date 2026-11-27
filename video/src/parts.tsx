import type { CSSProperties, ReactNode } from 'react'
import { AbsoluteFill, Easing, Img, Loop, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { FG, FONT, FPS, MONO, clips, sec } from './plan'

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
// 0 to 1 from the second `at`: fast, then settling.
export const rise = (frame: number, at: number, frames = 18) => interpolate(frame, [sec(at), sec(at) + frames], [0, 1], { ...clamp, easing: Easing.out(Easing.exp) })

// The film's type: a block that comes up from behind its own baseline. strong: the words set heavier.
export const Words = ({ text, at = 0, size = 60, strong = '', style }: { text: string; at?: number; size?: number; strong?: string; style?: CSSProperties }) => {
  const t = rise(useCurrentFrame(), at)
  const heavy = Number(style?.fontWeight ?? 300) >= 400 ? 700 : 500
  const set = strong.split(' ')
  return (
    <div style={{ fontFamily: FONT, fontSize: size, fontWeight: 300, letterSpacing: '-0.025em', lineHeight: 1.1, color: FG, overflow: 'hidden', padding: '0.06em 0 0.14em', ...style }}>
      <div style={{ transform: `translateY(${(1 - t) * 112}%)` }}>
        {text.split(' ').map((word, i) => <span key={i} style={{ fontWeight: set.includes(word.replace(/[.,?!:"]/g, '')) ? heavy : undefined }}>{word} </span>)}
      </div>
    </div>
  )
}

// One lens of Even G2 (the round frame) as the wearer's eye has it, and the display in its upper half. Pixels of the 1920x1080 frame.
export const LENS = { left: 415, top: 40, width: 1090, height: 1000, borderRadius: '50% 50% 50% 50% / 40% 40% 60% 60%' }
export const HUD = { left: 560, top: 300, width: 800, scale: 800 / 576 }

// The captured screens of the app, shown as light added to the scene. shots: [second it appears, file name in public/hud].
// spots: [from, to, first row, last row] of the 288-row display: for that time, those rows stay lit and the rest dims.
const FLICKER = [0, 0.9, 0.2, 1, 0.5, 1]
const FADE = 6
type Screens = { shots?: [number, string][]; spots?: [number, number, number, number][] }
const Hud = ({ shots = [], spots = [] }: Screens) => {
  const frame = useCurrentFrame()
  const i = shots.findLastIndex(([at]) => frame >= sec(at))
  if (i < 0) return null
  const since = frame - sec(shots[i][0])
  const turn = i === 0 ? FLICKER[since] ?? 1 : Math.min(1, since / FADE) // the display flickers on; after that one screen dissolves into the next
  const screen = (name: string, power: number) => [[26, 0.3], [0, 1]].map(([blur, opacity]) => (
    <Img key={name + blur} src={staticFile(`hud/${name}.png`)} style={{ position: 'absolute', left: HUD.left, top: HUD.top, width: HUD.width, filter: blur ? `blur(${blur}px)` : undefined, opacity: opacity * power, mixBlendMode: 'screen' }} />
  ))
  const spot = spots.find(([from, to]) => frame >= sec(from) && frame < sec(to))
  const dim = spot ? 1 - 0.74 * Math.min(1, (frame - sec(spot[0])) / FADE, (sec(spot[1]) - frame) / FADE) : 1
  const [y0, y1] = spot ? [HUD.top + spot[2] * HUD.scale, HUD.top + spot[3] * HUD.scale] : [0, 0]
  const mask = spot ? `linear-gradient(180deg, rgba(0,0,0,${dim}) ${y0 - 10}px, #000 ${y0}px, #000 ${y1}px, rgba(0,0,0,${dim}) ${y1 + 10}px)` : undefined
  return (
    <AbsoluteFill style={{ mixBlendMode: 'screen', maskImage: mask, WebkitMaskImage: mask }}>
      {i > 0 && turn < 1 && screen(shots[i - 1][1], 1 - turn)}
      {screen(shots[i][1], turn)}
    </AbsoluteFill>
  )
}

// What stands in for a clip that is not in public/footage yet: its name on black.
const Standin = ({ name }: { name: string }) => (
  <AbsoluteFill style={{ background: '#101011', padding: 48, fontFamily: MONO, fontSize: 22, color: 'rgba(255,255,255,0.45)' }}>stand-in for public/footage/{name}.mp4</AbsoluteFill>
)

// from, to: the seconds of the clip that are used. pause: [second of the scene, seconds] while another shot covers this one; the clip then resumes where it stopped.
type Take = { from?: number; to?: number; dim?: number; pause?: [number, number] }
export const Footage = ({ name, from = 0, to, dim = 0.7, pause }: { name: string } & Take) => {
  const clip = clips[`footage/${name}`]
  if (!clip) return <Standin name={name} />
  const video = (start: number) => <OffthreadVideo src={staticFile(clip.file)} muted trimBefore={sec(start)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: `brightness(${dim}) saturate(0.92)` }} />
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {pause
        ? <><Sequence durationInFrames={sec(pause[0])}>{video(from)}</Sequence><Sequence from={sec(pause[0] + pause[1])}>{video(from + pause[0])}</Sequence></>
        : <Loop durationInFrames={Math.max(1, Math.floor(((to ?? clip.seconds) - from) * FPS) - 1)}>{video(from)}</Loop>}
    </AbsoluteFill>
  )
}

// A scene seen through one lens of the glasses: sharp inside the glass, soft and darker past the frame, the display on top.
// push: [from second, to second, scale then, scale after]: the camera moves in on the display. children: the edit's own captions, which do not move.
const lens: CSSProperties = { position: 'absolute', left: LENS.left, top: LENS.top, width: LENS.width, height: LENS.height, borderRadius: LENS.borderRadius }
const piece: CSSProperties = { position: 'absolute', background: 'rgba(20,21,23,0.96)' } // the frame is out of focus: too near for the eye
export const Pov = ({ clip, shots, spots, push = [0, 4, 1.1, 1.3], children, ...take }: { clip: string; push?: [number, number, number, number]; children?: ReactNode } & Screens & Take) => {
  const scale = interpolate(useCurrentFrame(), [sec(push[0]), sec(push[1])], [push[2], push[3]], { ...clamp, easing: Easing.inOut(Easing.cubic) })
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: `${HUD.left + HUD.width / 2}px ${HUD.top + HUD.width / 4}px` }}>
        <AbsoluteFill style={{ filter: 'blur(10px) brightness(0.5)', transform: 'scale(1.05)' }}><Footage name={clip} {...take} /></AbsoluteFill>
        <div style={{ ...lens, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: -LENS.left, top: -LENS.top, width: 1920, height: 1080 }}><Footage name={clip} {...take} /></div>
          <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 44%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.4) 100%), linear-gradient(118deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0) 22%)' }} />
        </div>
        <div style={{ filter: 'blur(11px)' }}>
          <div style={{ ...lens, boxShadow: '0 0 0 62px rgba(20,21,23,0.96)' }} />
          <div style={{ ...piece, left: -60, top: 236, width: 440, height: 76, borderRadius: 38, transform: 'rotate(-5deg)' }} />
          <div style={{ ...piece, left: 1640, top: 196, width: 360, height: 84, borderRadius: 20 }} />
          <div style={{ ...piece, left: 1528, top: 204, width: 150, height: 66, borderRadius: 12, background: '#5a5d61' }} />
        </div>
        <div style={{ ...lens, boxSizing: 'border-box', border: '1.5px solid rgba(255,255,255,0.22)' }} />
        <Hud shots={shots} spots={spots} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.74) 0%, rgba(0,0,0,0) 30%)' }} />
      {children}
      <div style={{ position: 'absolute', right: 44, bottom: 34, fontFamily: FONT, fontSize: 21, color: 'rgba(255,255,255,0.6)' }}>Real app screens from the Even Hub simulator · composited over generated footage</div>
    </AbsoluteFill>
  )
}

// A phone on the card, large enough to read: it runs off the bottom of the frame. Its screen is what the scene draws in it.
export const Phone = ({ at = 0, children }: { at?: number; children?: ReactNode }) => {
  const t = rise(useCurrentFrame(), at, 26)
  return (
    <div style={{ position: 'absolute', left: 1230, top: 64 + (1 - t) * 70, opacity: t }}>
      <div style={{ zoom: 1.32, position: 'relative', width: 440, height: 900, boxSizing: 'border-box', borderRadius: 58, border: '9px solid #1a1a1c', outline: `1px solid ${FG}22`, background: '#e3e2dd', boxShadow: '0 40px 90px rgba(0,0,0,0.32)', overflow: 'hidden' }}>
        {children}
        <div style={{ position: 'absolute', top: 13, left: '50%', width: 116, height: 33, marginLeft: -58, borderRadius: 17, background: '#0b0b0c' }} />
      </div>
    </div>
  )
}

// Telegram's own look, light theme: accent blue, outgoing bubble, wallpaper, secondary grey.
const TG = { blue: '#3390ec', mine: '#e1fec6', tick: '#4fae4e', grey: '#8e8e93', wall: '#cfdbe7', key: 'rgba(37,57,76,0.38)', down: 'rgba(37,57,76,0.86)' }

// One button under a bot message. press: the second a finger taps it.
const Key = ({ text, press }: { text: string; press?: number }) => {
  const frame = useCurrentFrame()
  const since = press === undefined ? -1 : frame - sec(press)
  const touch = since >= 0 && since < 16 ? since / 16 : null
  return (
    <div style={{ position: 'relative', flex: 1, padding: '9px 10px', borderRadius: 9, background: since >= 0 && since < 10 ? TG.down : TG.key, color: '#fff', fontSize: 16.5, fontWeight: 500, lineHeight: 1.22, textAlign: 'center', textWrap: 'balance' }}>
      {text}
      {touch !== null && <div style={{ position: 'absolute', left: '50%', top: '50%', width: 64, height: 64, margin: -32, borderRadius: 32, background: 'rgba(255,255,255,0.55)', border: '1.5px solid rgba(0,0,0,0.3)', transform: `scale(${0.6 + touch * 0.7})`, opacity: 1 - touch }} />}
    </div>
  )
}

const Avatar = ({ text, colors, size }: { text: string; colors: [string, string]; size: number }) => (
  <div style={{ flexShrink: 0, width: size, height: size, borderRadius: size / 2, background: `linear-gradient(180deg, ${colors[0]}, ${colors[1]})`, color: '#fff', fontSize: size * 0.42, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{text}</div>
)

// The group chat, redrawn as Telegram shows it. at, until: the seconds a message is on screen; an edited message is two entries, the second with `edit`.
// keys: the rows of buttons under it. press: [second, button] of a tap. mine: sent from this phone.
export type Msg = { at: number; until?: number; from: string; text: string; keys?: string[][]; mine?: boolean; edit?: boolean; press?: [number, string] }
export const Chat = ({ title, members, messages }: { title: string; members: string; messages: Msg[] }) => {
  const frame = useCurrentFrame()
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', fontFamily: FONT, color: '#000', background: TG.wall }}>
      <div style={{ background: 'rgba(247,247,247,0.96)', borderBottom: '1px solid rgba(0,0,0,0.16)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 30px 0 38px', fontSize: 17, fontWeight: 600 }}>
          9:41
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2 }}>
            {[5, 8, 11, 14].map(h => <div key={h} style={{ width: 3.5, height: h, borderRadius: 1, background: '#000' }} />)}
            <div style={{ width: 27, height: 13, marginLeft: 6, padding: 1.5, boxSizing: 'border-box', borderRadius: 4, border: '1.2px solid rgba(0,0,0,0.4)' }}><div style={{ height: '100%', borderRadius: 2, background: '#000' }} /></div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 14px 8px' }}>
          <div style={{ width: 13, height: 13, margin: '0 19px 0 8px', borderLeft: `3px solid ${TG.blue}`, borderBottom: `3px solid ${TG.blue}`, transform: 'rotate(45deg)' }} />
          <div style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ fontSize: 19, fontWeight: 600 }}>{title}</div>
            <div style={{ fontSize: 14.5, color: TG.grey }}>{members}</div>
          </div>
          <Avatar text={title.split(' ').map(w => w[0]).join('')} colors={['#febb5b', '#f68136']} size={40} />
        </div>
      </div>
      <div style={{ flex: 1, padding: '10px 8px' }}>
        <div style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', padding: '3px 11px', borderRadius: 12, background: TG.key, color: '#fff', fontSize: 14, fontWeight: 500 }}>Today</span></div>
        {messages.map((m, i) => {
          if (frame < sec(m.at) || (m.until !== undefined && frame >= sec(m.until))) return null
          const t = m.edit ? 1 : rise(frame, m.at, 12)
          return (
            <div key={i} style={{ display: 'grid', gridTemplateRows: `${t}fr`, opacity: t }}>
              <div style={{ minHeight: 0, overflow: 'hidden', display: 'flex', justifyContent: m.mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 6 }}>
                {!m.mine && <Avatar text={m.from[0]} colors={['#72d5fd', '#2a9ef1']} size={36} />}
                <div style={{ maxWidth: m.mine ? '78%' : 348, paddingTop: 8 }}>
                  <div style={{ padding: '7px 12px 8px', borderRadius: m.mine ? '18px 18px 6px 18px' : '18px 18px 18px 6px', background: m.mine ? TG.mine : '#fff', boxShadow: '0 1px 1px rgba(0,0,0,0.13)', fontSize: 20.5, lineHeight: 1.28, whiteSpace: 'pre-wrap', position: 'relative' }}>
                    {!m.mine && <div style={{ fontSize: 16.5, fontWeight: 600, color: TG.blue, marginBottom: 1 }}>{m.from}</div>}
                    {m.text}
                    <span style={{ display: 'inline-block', width: m.mine ? 70 : 46 }} />
                    <span style={{ position: 'absolute', right: 12, bottom: 6, fontSize: 13, color: m.mine ? TG.tick : TG.grey }}>9:41{m.mine && ' ✓✓'}</span>
                  </div>
                  {m.keys?.map((row, r) => (
                    <div key={r} style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                      {row.map(key => <Key key={key} text={key} press={m.press?.[1] === key ? m.press[0] : undefined} />)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
