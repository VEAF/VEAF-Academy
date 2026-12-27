/**
 * The tutorial: what each bubble waits for, and where its flight is. The flight is the one of a lesson, in real time, and
 * the pilot does the talking. Pure functions, like the rest of the engine.
 */
import { lessons, tutorial } from '../data'
import type { TutorialSeen, TutorialStep } from '../data/schema'
import { lessonScenario } from './lesson'
import { liveFilm, type Moment } from './history'
import { nextMessage, nextWords, lineNow, script, wholeRouteOf, type LiveSession } from './live'
import { stepAt } from './route'
import { wordsOf, type ChosenCallsign, type Scenario } from './scenario'

/** Always the same flight: only the aircraft and the callsign are those of the pilot. */
export const tutorialScenario = (own: { callsign: ChosenCallsign; aircraft: string }): Scenario =>
  lessonScenario(lessons[tutorial.lesson]!, { ...own, slips: true })

/** What is on screen. `said`: every step whose message the pilot has passed. */
export type Seen = Partial<Omit<TutorialSeen, 'said'>> & { said?: readonly string[] }

/** Has the pilot done what this bubble asks for? Never by itself for a bubble that only explains. */
export function isDone({ until }: Pick<TutorialStep, 'until'>, seen: Seen): boolean {
  if (!until) return false
  const { said, ...rest } = until
  return (said === undefined || Boolean(seen.said?.includes(said))) && Object.entries(rest).every(([key, value]) => seen[key as keyof typeof rest] === value)
}

const idOf = (s: Scenario, session: LiveSession, stepIndex: number) => stepAt(s, wholeRouteOf(s, session), stepIndex).id

/** What the engine knows of it. */
export function seenInFlight(s: Scenario, session: LiveSession): Pick<Seen, 'step' | 'due' | 'said'> {
  const lines = script(s, wholeRouteOf(s, session))
  const next = lines[session.lineIndex]
  return {
    step: idOf(s, session, session.stepIndex),
    due: next && session.openSinceT !== undefined ? idOf(s, session, next.stepIndex) : undefined,
    said: session.log.flatMap((x) => (x.who === 'pilot' && x.passed && !x.byApp && lines[x.line] ? [idOf(s, session, lines[x.line]!.stepIndex)] : [])),
  }
}

/** The message that comes next, as the pilot should pass it: the whole sentence, and its labels in order. */
export function rightNow(s: Scenario, session: LiveSession): { text: string; labels: string[] } | undefined {
  const index = nextMessage(s, session)
  if (index === undefined) return undefined
  const line = lineNow(s, session, index)
  const { text, intent } = nextWords(s, session, undefined, line)
  return { text, labels: wordsOf(line, intent).map(s.interpolate) }
}

/** The film with what the app flies in place of the pilot, and the moment to go on from: the beginning of this step, or the `end`. */
export function skipTo(s: Scenario, film: Moment<LiveSession>[], step: string): { film: Moment<LiveSession>[]; index: number } {
  const whole = liveFilm.toTheEnd(s, film)
  const index = step === 'end' ? whole.length - 1 : whole.findIndex(({ session }, i) => i >= film.length - 1 && !session.onAir && idOf(s, session, session.stepIndex) === step)
  if (index < 0) throw new Error(`The tutorial never gets to the step ${step}`)
  return { film: whole, index }
}
