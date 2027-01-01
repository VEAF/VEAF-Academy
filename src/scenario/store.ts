/** The scenarios that the pilot prepares, kept in this browser only. Each write reads the others again: two tabs do not erase each other. */
import { readScenario, Refused, type ScenarioFile } from './format'

const KEY = 'veaf-academy.scenarios'
/** The browser gives about five million characters to the whole site, and the last flights take a part of them. */
export const MOST_KEPT = 50

/** As it is written. The scenario is read again each time, like a file: the app may have changed since. */
export interface Entry {
  id: string
  scenario: unknown
  /** There is a file that says the same thing. */
  exported?: true
  /** The number of the exercise that it was published as. It may have been withdrawn since. */
  published?: number
}
/** `file` or `refused`: this version of the app reads it, or says why not. */
/** `waits`: the browser did not take it. It lasts as long as the page. */
export type KeptScenario = Entry & { waits?: true } & ({ file: ScenarioFile; refused?: undefined } | { file?: undefined; refused: string })

const isEntry = (x: unknown): x is Entry => typeof x === 'object' && x !== null && 'id' in x && typeof x.id === 'string' && 'scenario' in x
function entries(): Entry[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.filter(isEntry) : []
  } catch {
    return []
  }
}
function write(all: readonly Entry[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
    return true
  } catch {
    return false // Storage blocked or full: the page tells the pilot.
  }
}

/** What the browser did not take: nothing is lost while the page is open. */
const waiting = new Map<string, Entry>()

/** Those that the browser did not take are there too. */
export function keptScenarios(): KeptScenario[] {
  const all = entries()
  const some: (Entry & { waits?: true })[] = [
    ...[...waiting.values()].filter((x) => !all.some((y) => y.id === x.id)).map((x) => ({ ...x, waits: true as const })),
    ...all.map((x) => (waiting.has(x.id) ? { ...waiting.get(x.id)!, waits: true as const } : x)),
  ]
  return some.map((x) => {
    try {
      return { ...x, file: readScenario(x.scenario) }
    } catch (error) {
      if (error instanceof Refused) return { ...x, refused: error.message }
      throw error
    }
  })
}
/** A new one goes first. Says whether it is kept. */
export function keepScenario({ id, scenario, exported, published }: Entry): boolean {
  const all = entries()
  const entry: Entry = { id, scenario, ...(exported && { exported }), ...(published !== undefined && { published }) }
  const isKept = all.some((x) => x.id === id) ? write(all.map((x) => (x.id === id ? entry : x))) : all.length < MOST_KEPT && write([entry, ...all])
  if (isKept) waiting.delete(id)
  else waiting.set(id, entry)
  return isKept
}
export function forgetScenario(id: string): boolean {
  const all = entries()
  if (all.some((x) => x.id === id) && !write(all.filter((x) => x.id !== id))) return false
  waiting.delete(id)
  return true
}
/** Its file says the same thing: only if nobody has changed it since, in another tab. */
export function markExported(id: string, file: ScenarioFile): void {
  const said = JSON.stringify(readScenario(file))
  const now = keptScenarios().find((x) => x.id === id)
  if (now?.file && !now.waits && JSON.stringify(now.file) === said) keepScenario({ id, scenario: now.scenario, exported: true, published: now.published })
}
