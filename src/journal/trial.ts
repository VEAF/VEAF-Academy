/**
 * On the PC of somebody who works on the app, `tools/try_accounts.py` keeps each flight in a file. It says so in the page,
 * and it is the only one: the real server has neither this line nor the address behind it.
 */
import type { Journal } from './format'

const EVERY_MS = 2000
const address = typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name="trial-flights"]')?.content

const waiting = new Map<string, Journal>()
let timer: ReturnType<typeof setTimeout> | undefined

/** `keepalive`: the page is closing. The browser then takes 64 KB at most. */
function send(keepalive = false) {
  timer = undefined
  for (const [id, journal] of waiting) {
    void fetch(`${address}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(journal), keepalive }).catch(() => undefined)
  }
  waiting.clear()
}
export function sendToTrial(journal: Journal): void {
  if (!address) return
  waiting.set(journal.id, journal)
  timer ??= setTimeout(send, EVERY_MS)
}
if (address) window.addEventListener('pagehide', () => send(true))
