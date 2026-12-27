/** The last flights, kept in this browser only. Whatever happens to the storage, the flight goes on. */
import type { Journal } from './format'

const KEY = 'veaf-academy.flights'
export const MOST = 10
/** In characters, for all of them: the browser gives about five million to the whole site. */
export const LARGEST = 1_500_000
/** The flight changes ten times a second: it is written once in a while, and when the page is hidden or closed. */
const EVERY_MS = 5000

const isJournal = (x: unknown): x is Journal => typeof x === 'object' && x !== null && 'id' in x && 'entries' in x && Array.isArray(x.entries)

/** From the newest one. */
export function kept(): Journal[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.filter(isJournal) : []
  } catch {
    return []
  }
}

/** The newest ones that fit: never more than `MOST`, nor longer than `LARGEST` together. */
export function fitting(all: readonly Journal[]): string {
  const texts: string[] = []
  let size = 2
  for (const x of all.slice(0, MOST)) {
    const text = JSON.stringify(x)
    if ((size += text.length + 1) > LARGEST) break
    texts.push(text)
  }
  return `[${texts.join()}]`
}

let waiting: Journal | undefined
let timer: ReturnType<typeof setTimeout> | undefined

export function saveNow(): void {
  clearTimeout(timer)
  timer = undefined
  const journal = waiting
  waiting = undefined
  if (!journal) return
  try {
    localStorage.setItem(KEY, fitting([journal, ...kept().filter((x) => x.id !== journal.id)]))
  } catch {
    // Storage blocked or full: the flight has no journal.
  }
}
export function keep(journal: Journal): void {
  if (waiting && waiting.id !== journal.id) saveNow()
  waiting = journal
  timer ??= setTimeout(saveNow, EVERY_MS)
}
export function forgetFlights(): void {
  clearTimeout(timer)
  timer = waiting = undefined
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept either.
  }
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', saveNow)
