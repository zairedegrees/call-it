// Lists what is in public/ (footage, voice) with its duration, so the edit can time itself on the files present.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'

const list = dir => (existsSync(`public/${dir}`) ? readdirSync(`public/${dir}`).filter(f => !f.startsWith('.')) : [])
// Throws without ffprobe or without a duration: a clip counted as zero seconds would render frozen on its first frame.
const seconds = file => {
  const s = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString())
  if (!s) throw new Error(`no duration for ${file}`)
  return s
}
const clips = {}
for (const dir of ['footage', 'vo']) for (const f of list(dir)) clips[`${dir}/${f.replace(/\.[^.]+$/, '')}`] = { file: `${dir}/${f}`, seconds: seconds(`public/${dir}/${f}`) }
writeFileSync('src/manifest.json', `${JSON.stringify(clips, null, 2)}\n`)
console.log(`${Object.keys(clips).length} media file(s) found`)
