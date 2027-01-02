/**
 * The file of a scenario: the situation of a flight, without the help the pilot gets. See « Les scénarios » in `docs/CONCEPTION.md`.
 * Each choice is a value, or is left to the draw: see `draw.ts`. A file comes from anybody, so nothing in it is trusted.
 */
import { aircraft, airfields } from '../data'
import type { Direction } from '../data/schema'
import { directions } from '../exercise/arrival'
import { planeNames, roles, wingmenCounts, type Role, type Wingmen } from '../exercise/scenario'
import { format, ui } from '../ui'

export const FORMAT = 'veaf-academy-scenario'
/** Changes when an old file means something else. A new choice does not need it: absent, it is drawn. */
export const VERSION = 1
/** In characters. A real one has less than a thousand. */
export const LONGEST_FILE = 20_000
export const LONGEST_TITLE = 80
export const LONGEST_ABOUT = 600
/** The numbers of the draws: from 1 to this one. Short enough to be told. */
export const LAST_NUMBER = 999_999
const MOST_VALUES = 50

/** What the pilot comes to do. `departure` and `circuit` begin at the parking: the pilot says which one on the radio. */
export const flights = ['departure', 'circuit', 'arrival', 'ils', 'tacan'] as const
export type FlightKind = (typeof flights)[number]

/** The value of a choice, or how it is drawn. `random`: among everything that exists. */
export type Param<T> = T | { random: true } | { among: T[] } | (T extends number ? { between: [number, number] } : never)

export interface Values {
  aircraft: string
  callsign: string
  flight: FlightKind
  airfield: string
  controlled: boolean
  wingmen: Wingmen
  role: Role
  /** Two aircraft take off at the same time. */
  together: boolean
  /** Where an arrival comes from. */
  from: Direction
  /** The arrival begins on the way back from a mission, with the AWACS. Absent: it does not, as in older files. */
  mission: boolean
  /** By the reporting points, where nobody gives them. */
  points: boolean
  /** In real time, the pilot sets the frequency of the radio. Absent: it is already right, as in older files. */
  radio: boolean
  /** In real time, after a departure, the leader takes the flight to the AWACS, with two radios. Absent: the flight ends when it leaves. */
  handover: boolean
  others: 'none' | 'some'
  /** The other aircraft may make mistakes. */
  mistakes: boolean
  /** The runway in use, by the wind. */
  runway: string
  windFromDeg: number
  windKt: number
  temperatureC: number
  qnhHpa: number
}
export type Name = keyof Values
/** The aircraft and the callsign, when absent, are those of the pilot. Any other choice is then drawn. */
export type Choices = { [N in Name]?: Param<Values[N]> }

export interface ScenarioFile extends Choices {
  format: typeof FORMAT
  version: number
  title?: string
  about?: string
  /** Always this draw: the same flight for everybody. */
  number?: number
}

type Limits = readonly [number, number]
/** What a choice may be. Two numbers: any whole number between them. The exercise may take less: see `draw.ts`. */
const allowed: { [N in Name]: readonly Values[N][] | { whole: Limits } } = {
  aircraft: Object.keys(aircraft),
  callsign: planeNames.map((x) => x.short),
  flight: flights,
  airfield: Object.keys(airfields),
  controlled: [true, false],
  wingmen: wingmenCounts,
  role: roles,
  together: [true, false],
  from: directions,
  mission: [true, false],
  points: [true, false],
  radio: [true, false],
  handover: [true, false],
  others: ['none', 'some'],
  mistakes: [true, false],
  runway: [...new Set(Object.values(airfields).flatMap((x) => [x.runway, x.parallelRunway]).flatMap((x) => x?.value.ends.map((end) => end.name) ?? []))],
  windFromDeg: { whole: [1, 360] },
  windKt: { whole: [0, 60] },
  temperatureC: { whole: [-40, 60] },
  qnhHpa: { whole: [900, 1100] },
}
export const names = Object.keys(allowed) as Name[]
/** What an author may write for this choice: a list, or the limits of a whole number. */
export const valuesOf = (name: Name): readonly unknown[] | undefined => ('whole' in allowed[name] ? undefined : (allowed[name] as readonly unknown[]))
export const limitsOf = (name: Name): Limits | undefined => (allowed[name] as { whole?: Limits }).whole

/** Why a scenario cannot be flown, in words for the pilot. */
export class Refused extends Error {}
const { refused } = ui.scenario
export const refuse = (why: keyof typeof refused, values: Record<string, string | number> = {}): never => {
  throw new Refused(format(refused[why], Object.fromEntries(Object.entries(values).map(([key, x]) => [key, String(x)]))))
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** Something from the file, short enough for a message, without the signs that nobody sees. */
const shown = (x: unknown) => plain(typeof x === 'string' ? x : (JSON.stringify(x) ?? String(x))).slice(0, 40)
/** Without the signs that nobody sees, nor the ends of lines. */
export const plain = (text: string) => text.replace(/[\p{C}\u2028\u2029]/gu, ' ').trim()
export const isWhole = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x)

function accepts(name: Name, x: unknown): boolean {
  const values: readonly unknown[] | { whole: Limits } = allowed[name]
  return 'whole' in values ? isWhole(x) && x >= values.whole[0] && x <= values.whole[1] : values.includes(x)
}

function readParam(name: Name, x: unknown): Param<unknown> {
  const label = ui.scenario.names[name]
  const value = (one: unknown) => (accepts(name, one) ? one : refuse('value', { label, name, value: shown(one) }))
  if (!isObject(x)) return value(x)
  const [how, ...more] = Object.keys(x)
  if (!more.length) {
    if (how === 'random' && x.random === true) return { random: true }
    if (how === 'among' && Array.isArray(x.among) && x.among.length && x.among.length <= MOST_VALUES) return { among: [...new Set(x.among.map(value))] }
    if (how === 'between' && 'whole' in allowed[name] && Array.isArray(x.between) && x.between.length === 2) {
      const [min, max] = x.between.map(value) as [number, number]
      if (min <= max) return { between: [min, max] }
    }
  }
  return refuse('draw', { label, name })
}

function readText(x: unknown, name: 'title' | 'about', most: number): string {
  if (typeof x !== 'string' || x.length > most) return refuse('text', { name, most })
  return plain(x)
}

export const isNumber = (x: unknown): x is number => isWhole(x) && x >= 1 && x <= LAST_NUMBER

/** A scenario from anywhere. Only what is known is copied, value by value. */
export function readScenario(from: unknown): ScenarioFile {
  if (!isObject(from) || from.format !== FORMAT) return refuse('notOne')
  if (!isWhole(from.version) || from.version < 1) return refuse('notOne')
  if (from.version > VERSION) return refuse('newer')
  const file: Record<string, unknown> = { format: FORMAT, version: VERSION }
  for (const [key, x] of Object.entries(from)) {
    if (key === 'format' || key === 'version') continue
    if (key === 'title') file.title = readText(x, key, LONGEST_TITLE)
    else if (key === 'about') file.about = readText(x, key, LONGEST_ABOUT)
    else if (key === 'number') file.number = isNumber(x) ? x : refuse('number', { last: LAST_NUMBER })
    // An unknown word may be a mistake of the author: the flight would not be the one they want.
    else if (!names.includes(key as Name)) refuse('unknown', { name: shown(key) })
    else file[key] = readParam(key as Name, x)
  }
  return file as unknown as ScenarioFile
}

export function readScenarioText(text: string): ScenarioFile {
  if (text.length > LONGEST_FILE) return refuse('tooLong')
  let from: unknown
  try {
    // Some editors of Windows write this sign first.
    from = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return refuse('notJson')
  }
  return readScenario(from)
}

/** In the order of `names`, whatever the one of the choices: two files are easy to compare. */
export function writeScenario({ title, about, number, ...choices }: ScenarioFile): string {
  const written = { format: FORMAT, version: VERSION, title: title || undefined, about: about || undefined, number, ...Object.fromEntries(names.map((x) => [x, choices[x]])) }
  return `${JSON.stringify(written, null, 2)}\n`
}

/** « scenario-break-a-deux.json »: a name that any computer takes. */
export function fileNameOf({ title, number }: Pick<ScenarioFile, 'title' | 'number'>): string {
  const words = (title ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  return `${['scenario', words, number].filter(Boolean).join('-')}.json`
}

export const newScenario = (choices: Choices, more: Pick<ScenarioFile, 'title' | 'about' | 'number'> = {}): ScenarioFile => ({ format: FORMAT, version: VERSION, ...more, ...choices })
export const RANDOM = { random: true } as const
/** Everything is drawn, but the aircraft, the callsign and the role of the pilot. Nobody finds a radio to set, nor the AWACS after a departure, without having asked for it. */
export const freeTraining = (own: Pick<Choices, 'aircraft' | 'callsign' | 'role'>): ScenarioFile =>
  newScenario({ ...Object.fromEntries(names.filter((x) => x !== 'radio' && x !== 'handover').map((x) => [x, RANDOM])), ...own })

export const isRandom = (x: unknown): x is { random: true } | undefined => x === undefined || (isObject(x) && 'random' in x)
/** May this choice have this value? */
export function takes<T>(param: Param<T> | undefined, value: T): boolean {
  if (isRandom(param)) return true
  if (!isObject(param)) return param === value
  if ('among' in param) return (param.among as T[]).includes(value)
  const [min, max] = param.between as [number, number]
  return typeof value === 'number' && value >= min && value <= max
}
/** The value, when nothing is left to the draw. */
export const fixed = <T>(param: Param<T> | undefined): T | undefined => (param === undefined || isObject(param) ? undefined : (param as T))
