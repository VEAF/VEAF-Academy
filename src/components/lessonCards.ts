import type { Lesson } from '../data/schema'
import { cardsOf, lessonFilm, lessonSeen, markedAt, type LessonCard, type LessonSeen } from '../exercise/lesson'
import { circuitCorners } from '../exercise/reference'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { format, ui } from '../ui'

/** What the cards say of themselves when they do not show the flight of the pilot. It never tells the runway of that flight. */
export function exampleText({ scenario: { runway, airfield }, example, planes }: LessonSeen): string | undefined {
  const what = [
    ...(example ? [format(ui.lesson.examples[example], { runway, airfield: airfield.name })] : []),
    ...(planes === undefined ? [] : [ui.lesson.examplePlanes[planes]]),
  ]
  return what.length ? format(ui.lesson.example, { what: what.join(', ') }) : undefined
}

export interface CardsSeen {
  scenario: Scenario
  cards: LessonCard[]
  circuit: ReturnType<typeof circuitCorners>
  marks: Point[][]
  example?: string
}

/** All the cards of this flight of a lesson. */
export function cardsOfLesson(lesson: Lesson, scenario: Scenario, example?: string): CardsSeen {
  const circuit = circuitCorners(scenario)
  const cards = cardsOf(lesson, scenario, lessonFilm(lesson, scenario))
  return { scenario, cards, circuit, marks: cards.map((x) => markedAt(scenario, circuit, x.pause, x.session)), example }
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
  const made = cardsOfLesson(lesson, seen.scenario, exampleText(seen))
  mine.set(key, made)
  return made
}
