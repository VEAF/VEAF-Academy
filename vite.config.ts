import { execFileSync } from 'node:child_process'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

/** The commit, as in the tags of the images. The Dockerfile gives it: there is no Git there. */
function commit(): string {
  if (process.env.COMMIT) return process.env.COMMIT.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return '?'
  }
}

export default defineConfig({
  define: { __COMMIT__: JSON.stringify(commit()) },
  plugins: [vue(), tailwindcss()],
  // The accounts and the voice are services apart, in `server/` and `voice/`. Without these addresses, the app runs without them.
  server: { proxy: Object.fromEntries([['/api', process.env.ACADEMY_ACCOUNTS], ['/voice', process.env.ACADEMY_VOICE]].filter(([, to]) => to)) },
  // Some tests fly dozens of exercises: the machine of the CI is sometimes three times slower than usual.
  // Some tests fly hundreds of flights, and the runner of the CI is slow. A flight that never ends is stopped by `tests/setup.ts`, long before.
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], testTimeout: 180_000 },
})
