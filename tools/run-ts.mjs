// Runs a TypeScript tool that uses the app's data. Vite does the loading, exactly as in the app.
import { createServer } from 'vite'

const [file, ...args] = process.argv.slice(2)
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true }, logLevel: 'error' })
try {
  const tool = await server.ssrLoadModule(`/${file}`)
  await tool.default(args)
} finally {
  await server.close()
}
