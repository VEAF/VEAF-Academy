import type { Lesson } from '../data/schema'
import { cardsOf, lessonFilm, lessonSeen, markedAt, type LessonCard, type LessonSeen } from '../exercise/lesson'
import { circuitCorners } from '../exercise/reference'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { format, ui } from '../ui'

/** What the cards say of themselves when they do not show the flight of the pilot. It never tells the runway of that flight. */
export const exampleText = ({ scenario: { runway, airfield, aircraft }, example }: LessonSeen): string | undefined =>
  example && format({ field: ui.lesson.exampleField, runway: ui.lesson.exampleRunway, aircraft: ui.lesson.exampleAircraft }[example], { runway, airfield: airfield.name, aircraft: aircraft.name })

export interface CardsSeen {
  scenario: Scenario
  cards: LessonCard[]
  circuit: ReturnType<typeof circuitCorners>
  marks: Point[][]
  example?: string
}

/** The app flies the whole lesson to make its cards: once for each flight of the pilot. */
const kept = new WeakMap<Scenario, Map<string, CardsSeen>>()

/** The cards of a lesson beside a flight of the pilot. `knows`: see `lessonSeen`. */
export function cardsBeside(s: Scenario, lesson: Lesson, knows: boolean): CardsSeen {
  const mine = kept.get(s) ?? new Map<string, CardsSeen>()
  kept.set(s, mine)
  const key = `${lesson.id} ${knows}`
  const found = mine.get(key)
  if (found) return found
  const seen = lessonSeen(lesson, s, knows)
  const { scenario } = seen
  const circuit = circuitCorners(scenario)
  const cards = cardsOf(lesson, scenario, lessonFilm(lesson, scenario))
  const made = { scenario, cards, circuit, marks: cards.map((x) => markedAt(scenario, circuit, x.pause, x.session)), example: exampleText(seen) }
  mine.set(key, made)
  return made
}
