/** All the chance of a listening exercise: an airfield, its weather, and who comes and goes. The same number gives the same one. */
import { airfields, exercises } from '../data'
import { excerptsOf, type Excerpt } from '../exercise/listening'
import { drawTowerTraffic } from '../exercise/passing'
import { drawMovements } from '../exercise/programme'
import { aircraftFor, freeNames, loadScenario, newFlight, waysAround, type Movement, type Scenario } from '../exercise/scenario'
import { drawnFor } from '../journal/format'
import { everyKind, numbersOf } from './draw'

export interface ListeningChoice {
  /** Nothing: drawn. */
  airfield?: string
  controlled?: boolean
}
export interface Listening {
  scenario: Scenario
  excerpt: Excerpt
}

const unique = <T>(items: T[]) => [...new Set(items)]
/** Every frequency that the app has: an airfield, with or without a controller. */
export const frequencies = unique(everyKind.filter((x) => x.flight === 'circuit' && x.role === 'leader').map((x) => x.exercise)).map((id) => {
  const kind = everyKind.find((x) => x.exercise === id)!
  return { exercise: id, airfield: kind.airfield, controlled: kind.controlled }
})
export const listeningFields: string[] = Object.keys(airfields).filter((x) => frequencies.some((f) => f.airfield === x))

/** More of them than around a pilot who flies: there has to be something to hear. Chosen for the exercise. */
const COUNT = [4, 5, 6]
/** Some draws have nothing clear enough to ask. */
const MOST_DRAWS = 30

function busyFlight(id: string, random: () => number): Scenario {
  const exercise = exercises[id]!
  const { conditions, flight: quiet } = drawnFor(newFlight(id, random, { start: 'parking', from: 'any', traffic: 'none' }))
  const { traffic, arrival } = exercise
  const flight = { ...quiet, others: [], theirs: aircraftFor(exercise, quiet.aircraft) }
  const load = (movements: Movement[]) => loadScenario(id, conditions, { ...flight, movements })
  if (traffic) {
    const free = freeNames(traffic.value.aircraft, [])
    // The pilot stays on the parking: as for an arrival, nobody waits for them on the taxiway.
    return load(drawMovements(load, { ...traffic.value.movements, count: COUNT }, { start: 'arrival', flight: false, some: true, free }, random).movements)
  }
  const tower = arrival!.value.points!.tower!
  return load(drawTowerTraffic(load, { count: COUNT, patrol: tower.comes!.patrol }, { ways: waysAround(load([]), quiet), free: freeNames(exercise.aircraft, []) }, random))
}

/**
 * Each draw takes up to a second. `undefined` after one that has nothing to ask: the interface breathes there.
 */
export function* listeningDraws({ airfield, controlled }: ListeningChoice, number: number): Generator<undefined, Listening> {
  const random = numbersOf(`${number} listening`)
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!
  const among = frequencies.filter((x) => (airfield === undefined || x.airfield === airfield) && (controlled === undefined || x.controlled === controlled))
  const { exercise } = pick(among)
  for (let n = 0; n < MOST_DRAWS; n++) {
    const scenario = busyFlight(exercise, random)
    const all = excerptsOf(scenario)
    // How many fly is drawn first: one is the most common by far, and the answer must not be guessed.
    const flying = all.length && pick(unique(all.map((x) => x.flying)))
    if (flying) return { scenario, excerpt: pick(all.filter((x) => x.flying === flying)) }
    yield undefined
  }
  throw new Error(`${exercise}: nothing clear enough to listen to`)
}
export function drawListening(choice: ListeningChoice, number: number): Listening {
  const draws = listeningDraws(choice, number)
  for (;;) {
    const next = draws.next()
    if (next.done) return next.value
  }
}
