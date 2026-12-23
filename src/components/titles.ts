import { laps, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** Title of a step. After the first lap, it says which one: the same step comes back. */
export function titleOf(s: Scenario, step: number, lap: number): string {
  const { title } = s.texts.steps[s.exercise.steps[step]!.id]!
  return lap > 1 ? format(ui.titleOfLap, { title, n: lap }) : title
}

/** The steps of the time bar. */
export function placesOf(s: Scenario, route: Route): { title: string; lap: number }[] {
  const lap = laps(route)
  return route.map((step, i) => ({ title: titleOf(s, step, lap[i]!), lap: lap[i]! }))
}
