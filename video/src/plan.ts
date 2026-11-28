import manifest from './manifest.json'

export const FPS = 30
// Two surfaces: paper cards (title, phone, proof) and footage seen through the glass. Green is the light of the glasses' display and nothing else: it is baked into the captured screens.
export const BG = '#efeeea'
export const FG = '#121213'
export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif'
export const MONO = '"SF Mono", ui-monospace, Menlo, monospace'

type Clip = { file: string; seconds: number }
export const clips = manifest as Record<string, Clip | undefined>
export const sec = (s: number) => Math.round(s * FPS)

// Seconds each scene holds, cut on its voice line (public/vo/<n>.*). A longer line stretches its scene.
const HOLD = [7.5, 5.5, 10.3, 14.4, 9.6, 7.4, 11.2, 10.4, 6]
export const scenes = HOLD.map((hold, i) => {
  const voice = clips[`vo/${i + 1}`]
  return { voice, frames: sec(Math.max(hold, voice ? voice.seconds + 1 : 0)) }
})
export const TOTAL = scenes.reduce((n, s) => n + s.frames, 0)
