/** What a flight of an exercise says of the lesson that shows it: how many mistakes, and which cards to read again. */
import { cardOfStep, lessonOfFlight } from '../exercise/lesson'
import { results, type LiveSession } from '../exercise/live'
import type { Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import type { Score } from '../exercise/session'
import { replyResults } from '../exercise/slips'
import { MOST_REVIEWS, type Review } from './progress'

export interface Outcome {
  /** The lesson that shows such a flight. Absent: no lesson explains it. */
  lesson?: string
  errors: number
  review: Review[]
  /** The pilot did it all. A flight with a part that the app flew or skipped is never a success. */
  complete: boolean
}

function reviewOf(s: Scenario, route: Route, mistakes: { step: number; nth?: number }[]): Review[] {
  const found = mistakes.flatMap(({ step, nth }): Review[] => {
    const place = cardOfStep(s, route, step, nth)
    const pause = place?.lesson.pauses[place.card ?? 0]
    return place && pause ? [{ lesson: place.lesson.id, step: pause.step, message: pause.message ?? 1 }] : []
  })
  const key = (x: Review) => `${x.lesson} ${x.step} ${x.message}`
  return found.filter((x, i) => found.findIndex((y) => key(y) === key(x)) === i).slice(0, MOST_REVIEWS)
}

const outcome = (s: Scenario, route: Route, errors: number, mistakes: { step: number; nth?: number }[], complete: boolean): Outcome => {
  const lesson = lessonOfFlight(s, route)?.id
  return { ...(lesson && { lesson }), errors, review: reviewOf(s, route, mistakes), complete }
}

/** An exercise step by step. `skipped`: the pilot passed some steps without doing them. */
export function stepsOutcome(s: Scenario, { route, scores }: { route: Route; scores: readonly Score[] }, skipped: boolean): Outcome {
  const errors = scores.reduce((n, x) => n + x.actionErrors + x.radioErrors, 0)
  // An answer to another aircraft has no card in the lessons.
  const mistakes = scores.flatMap(({ step, missed, actionErrors }) => (missed.length ? missed.map((nth) => ({ step, nth })) : actionErrors ? [{ step }] : []))
  return outcome(s, route, errors, mistakes, !skipped)
}

/** A flight in real time, once it is over. It counts what the report counts. */
export function liveOutcome(s: Scenario, session: LiveSession): Outcome {
  const messages = results(s, session)
  const all = [...messages, ...replyResults(session, session.faults)]
  const wrong = all.filter((x) => x.outcome === 'faulty').length
  // A flight that stops for lack of a clearance is a mistake, whatever the report says of the messages.
  const errors = session.phase === 'stopped' ? Math.max(wrong, 1) : wrong
  const mistakes = messages.filter((x) => x.outcome === 'faulty').map(({ id }) => ({ step: id.step, nth: id.nth }))
  return outcome(s, session.route, errors, mistakes, session.phase === 'finished' && all.every((x) => x.outcome === 'right' || x.outcome === 'faulty'))
}
