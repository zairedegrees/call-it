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

// Whisper writes sounds in brackets: those are not part of the claim. Neither is an answer without a single letter.
export async function transcribe(wav: Buffer, engine: string) {
  if (!spoken(wav)) return ''
  const form = new FormData()
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'claim.wav')
  form.append('response_format', 'json')
  const res = await fetch(`${engine}/inference`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`speech-to-text ${res.status}`)
  const text = String((await res.json()).text ?? '').replace(/[[(][^\])]*[\])]/g, '').replace(/\s+/g, ' ').trim()
  return /[\p{L}\p{N}]/u.test(text) ? text : ''
}
