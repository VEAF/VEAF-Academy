import type { PilotLine } from '../data/schema'
import { script, shownText, type Fault, type LiveSession, type Message } from '../exercise/live'
import { choicesOf, laps, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** Title of a step. After the first lap, it says which one: the same step comes back. */
export function titleOf(s: Scenario, step: number, lap: number): string {
  const { title } = s.texts.steps[s.exercise.steps[step]!.id]!
  return lap > 1 ? format(ui.titleOfLap, { title, n: lap }) : title
}

/**
 * Real-time mode: title of the present step. A leg has its name once its message is over, said or forgotten. Before, the
 * title never changes: at the end of the turn, it would tell when to call.
 */
export function liveTitle(s: Scenario, session: Pick<LiveSession, 'route' | 'stepIndex' | 'lineIndex'>): string {
  const { route, stepIndex, lineIndex } = session
  const { next } = s.texts.steps[s.exercise.steps[route[stepIndex]!]!.id]!
  if (next && script(s, route).findIndex((x) => x.stepIndex === stepIndex && x.who === 'pilot') >= lineIndex) return format(ui.nextMessage, { leg: next })
  return titleOf(s, route[stepIndex]!, laps(route)[stepIndex]!)
}

/** The steps of the time bar. */
export function placesOf(s: Scenario, route: Route): { title: string; lap: number }[] {
  const lap = laps(route)
  return route.map((step, i) => ({ title: titleOf(s, step, lap[i]!), lap: lap[i]! }))
}

/** What kind of mistake it is. `over`: in the report, a message that never came was forgotten. */
export function faultTitle({ kind, saidLate, question }: Fault, over: boolean): string {
  if (question) return ui.faults.incomplete
  return kind === 'late' && over && !saidLate ? ui.faults.forgotten : ui.faults[kind]
}

/** What this message announces, in words. */
export function announcedText(s: Scenario, line: PilotLine, intent?: string | null): string | undefined {
  const said = choicesOf(line).find((x) => x.intent === intent)
  return said && s.interpolate(said.text)
}

const wordsIn = (text: string) => text.toLowerCase().split(/[\s,.]+/).filter(Boolean)
/**
 * One right sentence for this message: with what the pilot announced, if it is one of them, and else the closest to
 * what they said. They said nothing: the first one.
 */
export function rightWords(s: Scenario, line: PilotLine, rights: Message[], { text = '', intent }: Partial<Message> = {}): string {
  const heard = wordsIn(text)
  const inCommon = (x: Message) => wordsIn(x.text).filter((word) => heard.includes(word)).length
  const meant = rights.filter((x) => intent !== undefined && x.intent === intent)
  const [best] = (meant.length ? meant : rights).toSorted((a, b) => inCommon(b) - inCommon(a))
  return shownText(s, line, best!.text)
}
