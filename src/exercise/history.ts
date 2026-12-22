/**
 * The film of an exercise: what the time bar shows, and where the pilot can go back to.
 * Pure functions, like the engine. Each moment is a whole session, so any of them can be flown again.
 */
import { shownStep, type Score, type Session } from './session'

export interface Moment {
  session: Session
  /** Time on the bar, in seconds. Unlike the clock of the flight, it never goes back after a mistake. */
  at: number
  /** A mistake was made right here. */
  error: boolean
}

/** Room given on the bar to what takes no flying time, such as a message on the ground. */
const EVENT_S = 3
const EVERY_S = 1
/** The step being flown fills its part of the bar little by little: half of it after this time. */
const HALF_S = 30

const errorCount = (scores: Score[]) => scores.reduce((n, x) => n + x.actionErrors + x.radioErrors, 0)

const sameEvent = (a: Session, b: Session) =>
  a.stepIndex === b.stepIndex && a.phase === b.phase && a.next === b.next && a.lineIndex === b.lineIndex &&
  errorCount(a.scores) === errorCount(b.scores)

/** Adds the session to the film: at each event, and once per second of flight in between. */
export function record(film: Moment[], session: Session): Moment[] {
  const last = film.at(-1)
  if (!last) return [{ session, at: 0, error: false }]
  const flown = session.flight.t - last.session.flight.t
  if (sameEvent(last.session, session) && flown < EVERY_S) return film
  return [
    ...film,
    { session, at: last.at + (flown > 0 ? flown : EVENT_S), error: errorCount(session.scores) > errorCount(last.session.scores) },
  ]
}

/**
 * Place of each moment on the bar. Each step has the same room: « 2.5 » is the middle of the third one.
 * Short steps stay easy to reach, and the length of the next ones is not given away.
 */
export function places(film: Moment[]): number[] {
  const starts: number[] = []
  for (const { session, at } of film) starts[shownStep(session)] ??= at
  const end = film.at(-1)
  return film.map(({ session, at }) => {
    const step = shownStep(session)
    const start = starts[step] ?? 0
    const next = starts[step + 1] ?? (end?.session.phase === 'finished' ? end.at : undefined)
    const gone = at - start
    if (next === undefined) return step + gone / (gone + HALF_S)
    return step + gone / Math.max(next - start, 1)
  })
}

/** Index of the moment shown at this place of the bar. */
export function momentAt(where: number[], place: number): number {
  let index = 0
  while (index + 1 < where.length && where[index + 1]! <= place) index++
  return index
}

/** Index of the moment when the pilot had to decide, for a step already reached. */
export function decisionOf(film: Moment[], stepIndex: number): number | undefined {
  const index = film.findIndex(({ session }) => session.stepIndex === stepIndex && session.phase === 'decision')
  return index < 0 ? undefined : index
}

/** Flies again from this moment. What came after is forgotten, except the mistakes, which still count. */
export function resumeFrom(film: Moment[], index: number): Moment[] {
  const chosen = film[index]
  const present = film.at(-1)
  if (!chosen || !present) return film
  return [...film.slice(0, index), { ...chosen, session: { ...chosen.session, scores: present.session.scores } }]
}
