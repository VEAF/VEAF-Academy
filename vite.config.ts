import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // The accounts are a service apart, in `server/`. Without this address, the app runs without them.
  server: { proxy: process.env.ACADEMY_ACCOUNTS ? { '/api': process.env.ACADEMY_ACCOUNTS } : undefined },
  // Some tests fly dozens of exercises: the machine of the CI is sometimes three times slower than usual.
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], testTimeout: 30_000 },
})
