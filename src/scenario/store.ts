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
}
/** `file` or `refused`: this version of the app reads it, or says why not. */
export type KeptScenario = Entry & ({ file: ScenarioFile; refused?: undefined } | { file?: undefined; refused: string })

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

export function keptScenarios(): KeptScenario[] {
  return entries().map((x) => {
    try {
      return { ...x, file: readScenario(x.scenario) }
    } catch (error) {
      if (error instanceof Refused) return { ...x, refused: error.message }
      throw error
    }
  })
}
/** A new one goes first. Says whether it is kept. */
export function keepScenario({ id, scenario, exported }: Entry): boolean {
  const all = entries()
  const entry: Entry = { id, scenario, ...(exported && { exported }) }
  if (all.some((x) => x.id === id)) return write(all.map((x) => (x.id === id ? entry : x)))
  return all.length < MOST_KEPT && write([entry, ...all])
}
export const forgetScenario = (id: string): boolean => write(entries().filter((x) => x.id !== id))
