import type { PilotLine } from '../data/schema'
import { shownText, type Message } from '../exercise/live'
import { isEstablished } from '../exercise/events'
import { choicesOf, laps, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import type { FlightState } from '../sim/flight'
import { format, ui } from '../ui'

/** Title of a step. After the first lap, it says which one: the same step comes back. */
export function titleOf(s: Scenario, step: number, lap: number): string {
  const { title } = s.texts.steps[s.exercise.steps[step]!.id]!
  return lap > 1 ? format(ui.titleOfLap, { title, n: lap }) : title
}

/** Title of the present step while the aircraft turns: a leg has its name once the aircraft is on it. */
export function turningTitle(s: Scenario, step: number, flight: FlightState): string | undefined {
  const { turning } = s.texts.steps[s.exercise.steps[step]!.id]!
  return turning && !isEstablished(s, s.exercise.steps[step]!, flight) ? turning : undefined
}

/** The steps of the time bar. */
export function placesOf(s: Scenario, route: Route): { title: string; lap: number }[] {
  const lap = laps(route)
  return route.map((step, i) => ({ title: titleOf(s, step, lap[i]!), lap: lap[i]! }))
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
