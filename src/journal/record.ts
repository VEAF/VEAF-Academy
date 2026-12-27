/**
 * Writes the journal of a flight while it is flown. The modules beside this one stand for the engine in the interface:
 * they call it, and tell here what they gave it. A session that belongs to no journal goes through without a trace.
 */
import type { LiveSession } from '../exercise/live'
import type { Session } from '../exercise/session'
import { lastOf, type Entry, type Journal, type Move, type Note, type Place } from './format'

type Flown = LiveSession | Session

/** Longest journal, in characters: about ten times an ordinary flight. */
export const LONGEST = 200_000
/** The service refuses more: see `server/accounts/flight.py`. */
export const MOST_ENTRIES = 5000

export interface Recorder {
  readonly journal: Journal
  note: (what: Note) => void
  /** This session is on screen now. In a lesson, the pilot may have chosen another moment of its film. */
  follow: (session: Flown) => void
}
interface Writer extends Recorder {
  act: <S extends Flown>(session: S, what: Move, work: (seen: (now: S) => void) => S) => S
  go: (to: Place, session: Flown) => void
}

const places = new WeakMap<object, { writer: Writer; place: Place }>()
/** The moments of the film of a lesson. It is the same each time, so it needs no journal. */
const filmed = new WeakMap<object, number>()

const kindsOfFault = (session: Flown) => ('faults' in session ? session.faults : [])

/** `clock`: in seconds. `changed`: after each change of the journal. */
export function startRecorder(head: Omit<Journal, 'entries' | 'last'>, first: Flown, clock: () => number, changed: (journal: Journal) => void = () => undefined): Recorder {
  const journal: Journal = { ...head, entries: [], last: lastOf(first) }
  const { entries } = journal
  const began = clock()
  let tip = first
  let size = JSON.stringify(journal).length
  /** Changes made by the last entry. */
  let k = 0
  let flown: Extract<Entry, { do: 'fly' }> | undefined

  function push(what: Move | Note): Entry | undefined {
    flown = undefined
    if (journal.full) return undefined
    const entry: Entry = { t: Math.round(tip.flight.t * 10) / 10, at: Math.round((clock() - began) * 10) / 10, ...what }
    size += JSON.stringify(entry).length + 1
    if (size > LONGEST || entries.length >= MOST_ENTRIES) {
      journal.full = true
      return undefined
    }
    entries.push(entry)
    k = 0
    if (entry.do === 'fly') flown = entry
    return entry
  }
  function see(now: Flown) {
    k++
    places.set(now, { writer, place: { entry: entries.length - 1, k } })
    tip = now
    if (!journal.full) journal.last = lastOf(now)
  }
  const sameFly = (what: Move) => what.do === 'fly' && flown && flown.fast === what.fast && flown.silent === what.silent && flown.heard === what.heard

  const writer: Writer = {
    journal,
    note(what) {
      const last = entries.at(-1)
      // The pilot drags the time bar: only the place where they stop counts.
      if (what.do === 'look' && last?.do === 'look') Object.assign(last, { to: what.to })
      else push(what)
      changed(journal)
    },
    follow(session) {
      if (session === tip) return
      const film = filmed.get(session)
      if (film === undefined) return
      push({ do: 'go', film })
      see(session)
      changed(journal)
    },
    go(to, session) {
      push({ do: 'go', to })
      see(session)
      changed(journal)
    },
    act(session, what, work) {
      writer.follow(session)
      const { phase } = tip
      const faults = kindsOfFault(tip)
      let begun = false
      const seen = (now: Flown) => {
        if (now === tip) return
        if (!begun && !sameFly(what)) push(what)
        begun = true
        // Each step makes a new state of the aircraft. Without a new one, somebody has only stopped talking.
        if (flown && (now.flight !== tip.flight || 'reached' in now)) flown.n++
        see(now)
      }
      const result = work(seen)
      seen(result)
      if (!begun) return result
      if (faults !== kindsOfFault(tip)) {
        for (const [i, { kind, message, quiet }] of kindsOfFault(tip).entries()) {
          const again = i < faults.length
          if (again && (quiet || !faults[i]!.quiet)) continue
          const { whys = [], missing = [], order } = message?.problems ?? {}
          push({ do: 'fault', kind, said: message?.text, why: [...whys, ...missing.map((x) => `missing: ${x}`), ...(order ? ['order'] : [])], ...(quiet && { quiet }), ...(again && { again }) })
        }
      }
      if (phase !== tip.phase && (tip.phase === 'finished' || tip.phase === 'stopped')) push({ do: 'over', phase: tip.phase })
      changed(journal)
      return result
    },
  }
  places.set(first, { writer, place: { entry: 0, k: 0 } })
  const film = filmed.get(first)
  if (film !== undefined) {
    push({ do: 'go', film })
    see(first)
  }
  return writer
}

/** Calls the engine for this session, and writes what it did. */
export const act = <S extends Flown>(session: S, what: Move, work: (seen: (now: S) => void) => S): S => {
  const writer = places.get(session)?.writer ?? (filmed.has(session) ? lessons.at(-1) : undefined)
  return writer ? writer.act(session, what, work) : work(() => undefined)
}
/** The pilot goes on from another moment: `chosen` is the one of the film, `now` the one they get. */
export function goneTo(chosen: object, now: Flown): void {
  const from = places.get(chosen)
  from?.writer.go(from.place, now)
}
/** What the app would do from this moment: the pilot may go there. */
export function foreseen(from: object, later: readonly object[]): void {
  const known = places.get(from)
  if (!known || known.place.next !== undefined) return
  later.forEach((x, next) => places.set(x, { ...known, place: { ...known.place, next } }))
}
export const isFilm = (sessions: readonly object[]) => sessions.forEach((x, i) => filmed.set(x, i))

// --- The flights on screen ---------------------------------------------------------------------------

const lessons: Writer[] = []
const open: Recorder[] = []
/** The one on top is where the errors go: a lesson may be seen over a report. */
export function opened(recorder: Recorder): () => void {
  open.push(recorder)
  if (recorder.journal.mode === 'lesson') lessons.push(recorder as Writer)
  return () => {
    for (const list of [open, lessons] as Recorder[][]) if (list.includes(recorder)) list.splice(list.indexOf(recorder), 1)
  }
}
/** The journal of the flight on screen. */
export const onScreen = (): Journal | undefined => open.at(-1)?.journal
const nameOf = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 300)
/** Only the names of the files and the lines: the rest of an address says where the app is. */
const whereOf = (error: unknown) =>
  error instanceof Error ? [...(error.stack ?? '').matchAll(/([\w-]+(?:\.[\w-]+)*\.(?:js|ts|vue))[^\s:)]*:(\d+):(\d+)/g)].slice(0, 6).map((x) => `${x[1]}:${x[2]}:${x[3]}`) : []
export const noteError = (error: unknown): void => open.at(-1)?.note({ do: 'error', error: nameOf(error), where: whereOf(error) })
export const noteNoSound = (files: string[], error: unknown): void => open.at(-1)?.note({ do: 'noSound', files, error: nameOf(error) })
