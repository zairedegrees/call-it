// Saves the glasses' screen as a transparent, tinted PNG each time it changes, while someone plays for real.
// Read-only: it never sends an input to the simulator. Usage: node watch-hud.mjs [automation port] [folder]
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const SIM = `http://127.0.0.1:${process.argv[2] ?? 9898}`
const OUT = process.argv[3] ?? 'public/hud-take'
mkdirSync(OUT, { recursive: true })
let seen = ''
let n = 0
for (;;) {
  try {
    const { entries } = await (await fetch(`${SIM}/api/console`)).json()
    const last = entries.findLast(e => e.message.startsWith('view '))?.message
    if (last && last !== seen) {
      seen = last
      await new Promise(r => setTimeout(r, 400)) // the drawn band reaches the display a moment after the view is logged
      const file = `${OUT}/${String(++n).padStart(2, '0')}-${JSON.parse(last.slice(5)).mode}.png`
      writeFileSync(file, Buffer.from(await (await fetch(`${SIM}/api/screenshot/glasses`)).arrayBuffer()))
      // same tint as the other stills: the simulator's PNG is pure green with the intensity in alpha
      execFileSync('python3', ['-c', `from PIL import Image; im=Image.open('${file}').convert('RGBA'); Image.merge('RGBA',[Image.new('L',im.size,v) for v in (46,255,70)]+[im.getchannel('A')]).save('${file}')`])
      console.log(new Date().toISOString().slice(11, 19), file)
    }
  } catch { /* simulator not up yet */ }
  await new Promise(r => setTimeout(r, 250))
}
