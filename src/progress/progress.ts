/**
 * Where the pilot stands, lesson by lesson. Plain data, saved in the browser and in the account. No Vue, no clock: the
 * dates are given. Everything that changes it is a merge, so two copies (two devices, the browser and the account) can
 * always be put together, in any order, without losing a result.
 */

/** Changes when a saved value changes its meaning. A new lesson or a new role does not need it. */
export const VERSION = 1

/** The part the pilot takes in a lesson. Another one, such as a wingman, keeps its own results under its own name. */
export const ROLE = 'lead'

/** How many cards one attempt keeps: the first ones are enough to know what to read again. */
export const MOST_REVIEWS = 8

/** A card of a lesson, found by what it explains: its place in the list changes when the lesson changes. */
export interface Review {
  lesson: string
  step: string
  message: number
}

/** A flight of the exercise of a lesson, flown to its end. The flight itself is not kept. */
export interface Attempt {
  /** Milliseconds, as `Date.now()`. */
  at: number
  errors: number
  review: Review[]
}

export interface Entry {
  /** The last time the pilot began the lesson. */
  started?: number
  /** The last time the pilot got to its end. */
  seen?: number
  last?: Attempt
  best?: Attempt
}

export interface Progress {
  version: typeof VERSION
  /** « Start again »: everything from before this date is forgotten, on every device. 0: never. */
  resetAt: number
  /** By lesson, then by role. A lesson that the app no longer has stays: another device may have it. */
  lessons: Record<string, Record<string, Entry>>
}

export type State = 'none' | 'started' | 'seen' | 'retry' | 'passed'

export const emptyProgress = (): Progress => ({ version: VERSION, resetAt: 0, lessons: {} })

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isDate = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0

function readReview(x: unknown): Review | undefined {
  if (!isObject(x) || typeof x.lesson !== 'string' || typeof x.step !== 'string' || !isDate(x.message)) return undefined
  return { lesson: x.lesson, step: x.step, message: x.message }
}

function readAttempt(x: unknown, renames: Renames): Attempt | undefined {
  if (!isObject(x) || !isDate(x.at) || !Number.isSafeInteger(x.errors) || (x.errors as number) < 0) return undefined
  const review = (Array.isArray(x.review) ? x.review : []).slice(0, MOST_REVIEWS).flatMap((r) => {
    const found = readReview(r)
    return found ? [{ ...found, lesson: renamed(renames, found.lesson) }] : []
  })
  return { at: x.at, errors: x.errors as number, review }
}

function readEntry(x: unknown, renames: Renames): Entry {
  if (!isObject(x)) return {}
  const last = readAttempt(x.last, renames)
  const best = readAttempt(x.best, renames)
  return tidy({ ...(isDate(x.started) && { started: x.started }), ...(isDate(x.seen) && { seen: x.seen }), ...(last && { last }), ...(best && { best }) })
}

/** The former names of the lessons, each with the name it has now. */
export type Renames = ReadonlyMap<string, string>
const renamed = (renames: Renames, id: string) => renames.get(id) ?? id

/**
 * The progress saved, whatever it holds. Each value that is missing or unreadable is left out. `newer`: written by a later
 * version of the app, so this one must not write over it.
 */
export function readProgress(value: unknown, renames: Renames = new Map()): Progress | 'newer' {
  if (!isObject(value)) return emptyProgress()
  if (typeof value.version === 'number' && value.version > VERSION) return 'newer'
  if (value.version !== VERSION) return emptyProgress()
  const resetAt = isDate(value.resetAt) ? value.resetAt : 0
  let progress: Progress = { version: VERSION, resetAt, lessons: {} }
  for (const [id, roles] of Object.entries(isObject(value.lessons) ? value.lessons : {})) {
    if (!isObject(roles)) continue
    const lesson = Object.fromEntries(Object.entries(roles).map(([role, x]) => [role, readEntry(x, renames)]))
    // Merged, not set: a lesson may be there under its former name and under its new one.
    progress = merge(progress, { version: VERSION, resetAt, lessons: { [renamed(renames, id)]: lesson } })
  }
  return progress
}

const latest = (a: number | undefined, b: number | undefined) => (a === undefined ? b : b === undefined ? a : Math.max(a, b))

/** The same flight may come from both sides: the order of the two must not change the result. */
const first = <T>(items: (T | undefined)[], better: (a: T, b: T) => number): T | undefined => items.filter((x) => x !== undefined).toSorted(better)[0]
const text = (x: unknown) => JSON.stringify(x)
const later = (a: Attempt, b: Attempt) => b.at - a.at || b.errors - a.errors || text(a).localeCompare(text(b))
const fewerErrors = (a: Attempt, b: Attempt) => a.errors - b.errors || b.at - a.at || text(a).localeCompare(text(b))

/** Without what was done before the last « start again », and in one order: two equal progresses are written the same. */
function tidy({ started, seen, last, best }: Entry, resetAt = 0): Entry {
  const kept = <T extends number | Attempt>(x: T | undefined) => (x !== undefined && (typeof x === 'number' ? x : x.at) > resetAt ? x : undefined)
  const [a, b, c, d] = [kept(started), kept(seen), kept(last), kept(best)]
  // The best one is never worse than the last one.
  const top = first<Attempt>([c, d], fewerErrors)
  return { ...(a !== undefined && { started: a }), ...(b !== undefined && { seen: b }), ...(c && { last: c }), ...(top && { best: top }) }
}

function mergeEntry(a: Entry, b: Entry, resetAt: number): Entry {
  const [x, y] = [tidy(a, resetAt), tidy(b, resetAt)]
  const started = latest(x.started, y.started)
  const seen = latest(x.seen, y.seen)
  const last = first<Attempt>([x.last, y.last], later)
  const best = first<Attempt>([x.best, y.best], fewerErrors)
  return tidy({ ...(started !== undefined && { started }), ...(seen !== undefined && { seen }), ...(last && { last }), ...(best && { best }) })
}

const sorted = <T>(record: Record<string, T>): [string, T][] => Object.entries(record).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
const at = <T>(record: Record<string, T>, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined)

export function merge(a: Progress, b: Progress): Progress {
  const resetAt = Math.max(a.resetAt, b.resetAt)
  const ids = sorted({ ...a.lessons, ...b.lessons }).map(([id]) => id)
  const lessons = ids.flatMap((id) => {
    const [x, y] = [at(a.lessons, id) ?? {}, at(b.lessons, id) ?? {}]
    const roles = sorted({ ...x, ...y }).flatMap(([role]) => {
      const entry = mergeEntry(at(x, role) ?? {}, at(y, role) ?? {}, resetAt)
      return Object.keys(entry).length ? [[role, entry] as const] : []
    })
    return roles.length ? [[id, Object.fromEntries(roles)] as const] : []
  })
  return { version: VERSION, resetAt, lessons: Object.fromEntries(lessons) }
}

export const writeProgress = (progress: Progress): string => JSON.stringify(progress)

export const isEmpty = (progress: Progress): boolean => Object.keys(progress.lessons).length === 0

const entries = (progress: Progress): Entry[] => Object.values(progress.lessons).flatMap((x) => Object.values(x))

/** The date of the last thing done. 0: nothing. */
export const latestAt = (progress: Progress): number =>
  Math.max(0, ...entries(progress).flatMap(({ started, seen, last, best }) => [started ?? 0, seen ?? 0, last?.at ?? 0, best?.at ?? 0]))

/**
 * One thing done in a lesson. `what` gets the date: after the last « start again », and after what this entry already holds.
 * So a result dated by a clock that was ahead does not hide those that come after it.
 */
export function record(progress: Progress, lesson: string, what: (at: number) => Entry, now: number, role = ROLE): Progress {
  const { started = 0, seen = 0, last, best } = entryOf(progress, lesson, role)
  const when = Math.max(now, progress.resetAt + 1, started + 1, seen + 1, (last?.at ?? 0) + 1, (best?.at ?? 0) + 1)
  return merge(progress, { version: VERSION, resetAt: progress.resetAt, lessons: { [lesson]: { [role]: what(when) } } })
}

/** Everything done until now is forgotten. The date is after all of it, even if a clock was wrong. */
export const startAgain = (progress: Progress, now: number): Progress => ({ version: VERSION, resetAt: Math.max(now, latestAt(progress), progress.resetAt + 1), lessons: {} })

export const entryOf = (progress: Progress, lesson: string, role = ROLE): Entry => at(at(progress.lessons, lesson) ?? {}, role) ?? {}

export function stateOf({ started, seen, last }: Entry): State {
  if (last) return last.errors ? 'retry' : 'passed'
  return seen ? 'seen' : started ? 'started' : 'none'
}

/** The service takes no more than this. Far above what the lessons can hold: the cards go first, then the oldest lessons. */
export const LARGEST = 48 * 1024

export function fitting(progress: Progress, largest = LARGEST): Progress {
  const size = (x: Progress) => new TextEncoder().encode(writeProgress(x)).length
  if (size(progress) <= largest) return progress
  const bare = ({ last, best, ...rest }: Entry): Entry => ({ ...rest, ...(last && { last: { ...last, review: [] } }), ...(best && { best: { ...best, review: [] } }) })
  const lessons = Object.entries(progress.lessons).map(([id, roles]) => [id, Object.fromEntries(Object.entries(roles).map(([role, x]) => [role, bare(x)]))] as const)
  const oldest = lessons.toSorted(([, a], [, b]) => latestAt({ ...progress, lessons: { x: b } }) - latestAt({ ...progress, lessons: { x: a } }))
  while (oldest.length && size({ ...progress, lessons: Object.fromEntries(oldest) }) > largest) oldest.pop()
  return merge({ ...progress, lessons: Object.fromEntries(oldest) }, emptyProgress())
}
