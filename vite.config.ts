import { defineConfig } from 'vite'

export default defineConfig({
  // host: true puts the dev server on the local network, for a phone. Never served from there: secrets, git history, the league's state and logs.
  server: { host: true, port: 5173, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**'] } },
  build: { target: 'esnext' },
})
