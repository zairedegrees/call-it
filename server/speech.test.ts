import { canonical, spoken } from './speech.ts'

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAIL ${name}`)
}
const wav = (samples: number[]) => { const b = Buffer.alloc(44 + samples.length * 2); samples.forEach((v, i) => b.writeInt16LE(Math.round(v), 44 + i * 2)); return b }
let seed = 1
const hiss = (level: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return (seed / 2 ** 30 - 1) * level }
const SECOND = 16000
const room = Array.from({ length: 2 * SECOND }, () => hiss(250))
const voice = room.map((v, i) => (i > 0.6 * SECOND && i < 1.4 * SECOND ? v + 4000 * Math.sin(i / 12) : v))

check('silence is not speech', !spoken(wav(new Array(2 * SECOND).fill(0))))
check('steady room noise is not speech', !spoken(wav(room)))
check('a voice over the room is speech', spoken(wav(voice)))
check('a slip of the finger is too short to be speech', !spoken(wav(voice.slice(0.6 * SECOND, 0.8 * SECOND))))
const forged = Buffer.concat([Buffer.from('RIFF\xff\xff\xff\xffjunk'.padEnd(44, 'x'), 'latin1'), wav(voice).subarray(44), Buffer.from([7])])
const fixed = canonical(forged)
check('a recording gets a header written here, whatever came with it', fixed.toString('latin1', 0, 4) === 'RIFF' && fixed.readUInt32LE(40) === voice.length * 2 && fixed.length === 44 + voice.length * 2 && fixed.readUInt32LE(24) === 16000)
check('a recording is cut at one minute', canonical(Buffer.alloc(44 + 3_000_000)).length === 44 + 1_920_000)
console.log('speech.ts ok')
