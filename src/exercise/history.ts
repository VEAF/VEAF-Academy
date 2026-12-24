/**
 * The film of an exercise: what the time bar shows, and where the pilot can go back to or jump to.
 * Pure functions, like the engine. Each moment is a whole session, so any of them can be flown again.
 */
import { flyLiveOn, type LiveSession } from './live'
import { flyOn } from './reference'
import type { Scenario } from './scenario'
import { shownStep, type Said, type Score, type Session } from './session'

export interface Moment<S = Session> {
  session: S
  /** Index of the step this moment belongs to, on the bar. */
  step: number
  /** Time on the bar, in seconds. Unlike the clock of the flight, it never goes back after a mistake. */
  at: number
  /** A mistake was made right here. */
  error: boolean
  /** The pilot jumped over it: the app flew this part. */
  skipped: boolean
}

/** Room given on the bar to what takes no flying time, such as a message on the ground. */
const EVENT_S = 3
const EVERY_S = 1

const errorCount = (scores: Score[]) => scores.reduce((n, x) => n + x.actionErrors + x.radioErrors, 0)

export const sameEvent = (a: Session, b: Session) =>
  a.stepIndex === b.stepIndex && a.phase === b.phase && a.next === b.next && a.lineIndex === b.lineIndex &&
  errorCount(a.scores) === errorCount(b.scores)

/** What the film needs to know about each mode. */
export interface Mode<S> {
  step: (session: S) => number
  sameEvent: (a: S, b: S) => boolean
  errors: (session: S) => number
  /** Room given on the bar to an event that takes no flying time. */
  eventS: number
  /** Flies the rest without a mistake. */
  flyOn: (s: Scenario, session: S, visit: (session: S) => void) => void
  /** This session, with the mistakes made in the other one. */
  withMistakesOf: (session: S, other: S) => S
}

const stepByStep: Mode<Session> = {
  step: shownStep,
  sameEvent,
  errors: (session) => errorCount(session.scores),
  eventS: EVENT_S,
  flyOn,
  withMistakesOf: (session, { scores }) => ({ ...session, scores }),
}

export const sameLiveEvent = (a: LiveSession, b: LiveSession) =>
  a.stepIndex === b.stepIndex && a.phase === b.phase && a.onAir === b.onAir && a.lineIndex === b.lineIndex &&
  a.faults === b.faults && a.openSinceT === b.openSinceT && a.slip === b.slip && a.slips === b.slips && a.detours === b.detours

/** In real time, everything takes flying time: an event needs no more room than its place. */
const live: Mode<LiveSession> = {
  step: (session) => session.stepIndex,
  sameEvent: sameLiveEvent,
  errors: (session) => session.faults.length,
  eventS: 0.01,
  flyOn: flyLiveOn,
  withMistakesOf: (session, { faults }) => ({ ...session, faults }),
}

type Flown = { flight: { t: number } }

/** The film of one mode: what it adds, and how it goes on. */
export function filmOf<S extends Flown>(mode: Mode<S>) {
  /** The moment to add for this session: at each event, and once per second of flight in between. */
  function following(last: Moment<S>, session: S, skipped: boolean): Moment<S> | undefined {
    const flown = session.flight.t - last.session.flight.t
    if (mode.sameEvent(last.session, session) && flown < EVERY_S) return undefined
    const error = mode.errors(session) > mode.errors(last.session)
    return { session, step: mode.step(session), at: last.at + (flown > 0 ? flown : mode.eventS), error, skipped }
  }

  function record(film: Moment<S>[], session: S): Moment<S>[] {
    const last = film.at(-1)
    if (!last) return [{ session, step: mode.step(session), at: 0, error: false, skipped: false }]
    const next = following(last, session, false)
    return next ? [...film, next] : film
  }

  /** The film up to its end: what the pilot has done, then the rest of the exercise without a mistake. */
  function toTheEnd(s: Scenario, film: Moment<S>[]): Moment<S>[] {
    const whole = [...film]
    const present = film.at(-1)
    if (present) {
      mode.flyOn(s, present.session, (session) => {
        const next = following(whole.at(-1)!, session, true)
        if (next) whole.push(next)
      })
    }
    return whole
  }

  /**
   * Goes on from this moment of a whole film, past or to come. What comes after is forgotten, except the
   * mistakes already made, which still count.
   */
  function resumeFrom(whole: Moment<S>[], index: number): Moment<S>[] {
    const chosen = whole[index]
    const last = whole.at(-1)
    if (!chosen || !last) return whole
    return [...whole.slice(0, index), { ...chosen, session: mode.withMistakesOf(chosen.session, last.session) }]
  }

  return { record, toTheEnd, resumeFrom }
}

export const { record, toTheEnd, resumeFrom } = filmOf(stepByStep)
export const liveFilm = filmOf(live)

/**
 * Place of each moment of a whole film on the bar. Each step has the same room: « 2.5 » is the middle
 * of the third one. Short steps stay easy to reach.
 */
export function places(whole: Moment<unknown>[]): number[] {
  const starts: number[] = []
  for (const { step, at } of whole) starts[step] ??= at
  const end = whole.at(-1)?.at ?? 0
  return whole.map(({ step, at }) => {
    const start = starts[step] ?? 0
    return step + (at - start) / Math.max((starts[step + 1] ?? end) - start, 1)
  })
}

/** Index of the moment shown at this place of the bar. */
export function momentAt(where: number[], place: number): number {
  let index = 0
  while (index + 1 < where.length && where[index + 1]! <= place) index++
  return index
}

/** A mistake, or a message, on the time bar. */
export interface Mark {
  /** Index of its moment in the film. */
  i: number
  kind: 'error' | 'sent' | 'received'
  /** Second of flight. */
  t: number
  /** Absent for a mistake that is not a message. */
  said?: Pick<Said, 'who' | 'callsign' | 'text'>
}

/**
 * What to show on the time bar. A message refused, or said when a mistake was made, is this mistake: it has no other
 * mark. What the app said in place of the pilot is not theirs, and what came before the exercise has no place here.
 */
export function marksOf<S extends Flown & { log: readonly Said[] }>(film: readonly Moment<S>[], refused: (said: S['log'][number]) => boolean): Mark[] {
  const known = new Set<Said>(film[0]?.session.log.filter((x) => x.t <= 0))
  let log: readonly Said[] = []
  return film.flatMap(({ session, error, skipped }, i) => {
    const said = session.log === log ? [] : session.log.filter((x) => !known.has(x))
    log = session.log
    for (const x of said) known.add(x)
    const wrong = said.filter((x) => x.who === 'pilot' && (error || refused(x)))
    const marks = said
      .filter((x) => !wrong.includes(x) && !(x.who === 'pilot' && skipped))
      .map((x): Mark => ({ i, kind: x.who === 'pilot' ? 'sent' : 'received', t: x.t, said: x }))
    if (wrong.length) return [...marks, ...wrong.map((x): Mark => ({ i, kind: 'error', t: x.t, said: x }))]
    return error ? [...marks, { i, kind: 'error', t: session.flight.t }] : marks
  })
}

/** Marks too close to each other to be told apart, together: `gap` is a part of the bar, like `at`. */
export function grouped<T extends { at: number }>(marks: readonly T[], gap: number): T[][] {
  const groups: T[][] = []
  for (const x of [...marks].sort((a, b) => a.at - b.at)) {
    const last = groups.at(-1)
    if (last && x.at - last[0]!.at < gap) last.push(x)
    else groups.push([x])
  }
  return groups
}

/** Index of the moment when the pilot had to decide, for this step. */
export function decisionOf(film: Moment[], stepIndex: number): number | undefined {
  const index = film.findIndex(({ session }) => session.stepIndex === stepIndex && session.phase === 'decision')
  return index < 0 ? undefined : index
}

/** Index of the last moment flown at this second, or before. For a mode where time never goes back. */
export function indexAtTime(film: Moment<Flown>[], t: number): number {
  return Math.max(film.findLastIndex(({ session }) => session.flight.t <= t), 0)
}

/**
 * Index of the moment to try a message again. A failed message may be on air at this second, or have
 * begun as soon as it could: the pilot must not hear it again, so this is before it.
 */
export function retryIndex(film: Moment<LiveSession>[], backToT: number): number {
  return Math.max(film.findLastIndex(({ session: { flight, onAir } }) => flight.t <= backToT && !(onAir?.who === 'pilot' && !onAir.passed)), 0)
}

/**
 * The steps where the app decided or spoke in place of the pilot: what follows a decision or a message
 * was flown by the app.
 */
export function skippedSteps(film: Moment[]): number[] {
  const steps = film.flatMap(({ session }, i) =>
    film[i + 1]?.skipped && (session.phase === 'decision' || session.phase === 'radio') ? [session.stepIndex] : [],
  )
  return [...new Set(steps)]
}
