/**
 * The film of an exercise: what the time bar shows, and where the pilot can go back to or jump to.
 * Pure functions, like the engine. Each moment is a whole session, so any of them can be flown again.
 */
import { flyOn } from './reference'
import type { Scenario } from './scenario'
import { shownStep, type Score, type Session } from './session'

export interface Moment {
  session: Session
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

/** The moment to add to the film for this session: at each event, and once per second of flight in between. */
function following(last: Moment, session: Session, skipped: boolean): Moment | undefined {
  const flown = session.flight.t - last.session.flight.t
  if (sameEvent(last.session, session) && flown < EVERY_S) return undefined
  const error = errorCount(session.scores) > errorCount(last.session.scores)
  return { session, at: last.at + (flown > 0 ? flown : EVENT_S), error, skipped }
}

export function record(film: Moment[], session: Session): Moment[] {
  const last = film.at(-1)
  if (!last) return [{ session, at: 0, error: false, skipped: false }]
  const next = following(last, session, false)
  return next ? [...film, next] : film
}

/** The film up to its end: what the pilot has done, then the rest of the exercise without a mistake. */
export function toTheEnd(s: Scenario, film: Moment[]): Moment[] {
  const whole = [...film]
  const present = film.at(-1)
  if (present) {
    flyOn(s, present.session, (session) => {
      const next = following(whole.at(-1)!, session, true)
      if (next) whole.push(next)
    })
  }
  return whole
}

/**
 * Place of each moment of a whole film on the bar. Each step has the same room: « 2.5 » is the middle
 * of the third one. Short steps stay easy to reach.
 */
export function places(whole: Moment[]): number[] {
  const starts: number[] = []
  for (const { session, at } of whole) starts[shownStep(session)] ??= at
  const end = whole.at(-1)?.at ?? 0
  return whole.map(({ session, at }) => {
    const step = shownStep(session)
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

/** Index of the moment when the pilot had to decide, for this step. */
export function decisionOf(film: Moment[], stepIndex: number): number | undefined {
  const index = film.findIndex(({ session }) => session.stepIndex === stepIndex && session.phase === 'decision')
  return index < 0 ? undefined : index
}

/**
 * Goes on from this moment of a whole film, past or to come. What comes after is forgotten, except the
 * mistakes already made, which still count.
 */
export function resumeFrom(whole: Moment[], index: number): Moment[] {
  const chosen = whole[index]
  const last = whole.at(-1)
  if (!chosen || !last) return whole
  return [...whole.slice(0, index), { ...chosen, session: { ...chosen.session, scores: last.session.scores } }]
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
