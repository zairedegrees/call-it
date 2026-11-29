// Speech-to-text for claims said out loud. The engine is a local whisper-server (`npm run stt`).

// Whisper turns silence and room noise into words ("Thank you."): a recording only goes to it when something stands out from the room.
// ponytail: the loudest 30 ms against the quietest tenth of the recording, by a factor of 3. Both numbers are to tune on real G2 microphones.
export function spoken(wav: Buffer) {
  const loud: number[] = []
  for (let at = 44; at + 960 <= wav.length; at += 960) { // 30 ms of 16 kHz, 16-bit mono, after the WAV header
    let sum = 0
    for (let i = at; i < at + 960; i += 2) sum += wav.readInt16LE(i) ** 2
    loud.push(Math.sqrt(sum / 480))
  }
  loud.sort((a, b) => a - b)
  return loud.length >= 10 && loud[loud.length - 1] > 3 * Math.max(loud[Math.floor(loud.length / 10)], 30)
}

// The engine never reads a header that came from outside: the samples are taken as 16 kHz, 16-bit mono, a minute at most,
// and given a header written here.
export function canonical(wav: Buffer) {
  const pcm = wav.subarray(44, 44 + 1_920_000)
  const size = pcm.length - (pcm.length % 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + size, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16_000, 24); head.writeUInt32LE(32_000, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(size, 40)
  return Buffer.concat([head, pcm.subarray(0, size)])
}

// Whisper writes sounds in brackets: those are not part of the claim. Neither is an answer without a single letter.
// translate: the engine is asked for English whatever the language spoken (a full Whisper model does it, the turbo ones do not).
export async function transcribe(sent: Buffer, engine: string, translate = false) {
  const wav = canonical(sent)
  if (!spoken(wav)) return ''
  const form = new FormData()
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'claim.wav')
  form.append('response_format', 'json')
  if (translate) form.append('translate', 'true')
  const res = await fetch(`${engine}/inference`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`speech-to-text ${res.status}`)
  const text = String((await res.json()).text ?? '').replace(/[[(][^\])]*[\])]/g, '').replace(/\s+/g, ' ').trim()
  return /[\p{L}\p{N}]/u.test(text) ? text : ''
}
