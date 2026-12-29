import { describe, expect, it } from 'vitest'
import { aircraft, airfields } from '../src/data'
import { directions } from '../src/exercise/arrival'
import { flyOn } from '../src/exercise/reference'
import { scenarioAt } from '../src/exercise/route'
import { loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { warnings, type FlightState } from '../src/sim/flight'
import { inside, onAxis } from '../src/sim/geo'
import { flyCase } from './fly'

export const ID = 'auto-information-krasnodar'
const planes = Object.keys(aircraft)
export const points = airfields.krasnodar!.reportingPoints!.value.map((x) => x.name)
export const winds = { '05': { fromDeg: 60, kt: 10 }, '23': { fromDeg: 210, kt: 10 } } as const
export type Number = keyof typeof winds
const pointNames: Record<string, string> = Object.fromEntries(airfields.krasnodar!.reportingPoints!.value.map((x) => [x.radio!, x.name]))
/** The runway that each side of the airfield gives. */
export const west = { '05': '05 gauche', '23': '23 droite' }
export const east = { '05': '05 droite', '23': '23 gauche' }
export const sideOf = (place: string) => (['north', 'west', 'North', 'West'].includes(place) ? west : east)

export const krasnodar = (number: Number, flight: Partial<Flight>, plane = 'a10c'): Scenario =>
  loadScenario(ID, { wind: winds[number], temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], aircraft: plane, ...flight })
export const steps = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)

/** Whoever is lower than that above the circuit does not cross the line of the other runway in the control zone. */
const LOW_FT = 900
/** Within the limits of the aircraft, and never low across the line of the other runway. */
function watch(whole: Scenario) {
  const before = new Map<number, number>()
  return (route: readonly number[], flights: readonly FlightState[]) => {
    const s = scenarioAt(whole, route)
    flights.forEach((f, i) => {
      const { right } = onAxis(s.parallel!.world.runway, f)
      const was = before.get(i)
      before.set(i, right)
      if (f.onGround) return
      if (!i) expect(warnings(f, s.world.performance)).toEqual([])
      if (was !== undefined && was > 0 !== right > 0 && inside(s.zone!.corners, f) && Math.abs(was - right) < 500) {
        expect(f.altitudeFt, `crosses ${s.parallel!.runway} at step ${s.exercise.steps[route.at(-1)!]!.id}, t ${f.t.toFixed(0)}`).toBeGreaterThan(s.patternAltitudeFt + LOW_FT)
      }
    })
  }
}
/** The same flight in real time, then step by step. Every message that names a runway has its whole name: the one of this side. */
export function flies(s: Scenario, says: Record<string, string>, through: string, runway: string) {
  const looks = [watch(s), watch(s)] as const
  const live = flyCase(s, says, (x) => looks[0](x.route, [x.flight, ...x.wing.map((w) => w.flight)]))
  expect(live).toMatchObject({ phase: 'finished', faults: [] })
  expect(steps(s, live)).toContain(through)
  // Who has left comes back, by the closest point: it gives the runway of the landing.
  const back = live.log.findLast((x) => x.who === 'pilot' && x.text.includes("au point d'entrée"))?.text.match(/entrée (\S+?),/)?.[1]
  const lands = back && steps(s, live).includes('come-back') ? sideOf(pointNames[back]!)[runway.startsWith('05') ? '05' : '23'] : runway
  expect(scenarioAt(s, live.route).runway).toBe(lands)
  const named = live.log.filter((x) => x.who === 'pilot').flatMap((x) => x.text.match(/\b(?:05|23)\b(?: gauche| droite)?/g) ?? [])
  expect(new Set(named)).toEqual(new Set([runway, lands]))
  const end = flyOn(s, startSession(s), (x) => looks[1](x.route, [x.flight, ...x.wing.map((w) => w.flight)]), Object.values(says).at(-1))
  expect(end).toMatchObject({ phase: 'finished', scores: [] })
}

/** Every way out and every way in, with this wind. */
export const everyFlightOf = (number: Number) => describe.each(planes)(`Krasnodar without a controller, runways ${number}: every flight of %s`, (plane) => {
  it.each(([0, 1, 3] as const).flatMap((wingmen) => [undefined, ...points].map((point) => [wingmen, point] as const)))('goes out from the runway of the east, %i wingmen, by %s', (wingmen, point) => {
    const says = { airborne: 'leave', ...(point && { 'exit-point': point, 'lead-airborne-point': point }) }
    flies(krasnodar(number, { wingmen, points: Boolean(point) }, plane), says, point ? (wingmen ? 'lead-to-exit' : 'to-exit') : wingmen ? 'lead-zone-exit' : 'zone-exit', east[number])
  })
  const ways = [[0, 'downwind'], [0, 'base'], [0, 'final'], [0, 'overhead'], [1, 'downwind'], [1, 'break'], [3, 'break'], [3, 'overhead']] as const
  it.each(ways.flatMap(([wingmen, way]) => [undefined, ...points].map((point) => [wingmen, way, point] as const)))('comes in, %i wingmen, %s, by %s', (wingmen, way, point) => {
    // Another direction for each one.
    const from = directions[(ways.findIndex((x) => x[0] === wingmen && x[1] === way) + points.indexOf(point!) + planes.indexOf(plane) + 1) % 4]!
    const s = krasnodar(number, { start: 'arrival', from, wingmen, points: Boolean(point) }, plane)
    const says = { ...(point && { 'entry-point': point }), [point ? 'to-point' : 'arrival']: way, 'to-point-across': way, overhead: wingmen === 3 ? 'break' : 'downwind' }
    flies(s, says, way === 'break' || (wingmen === 3 && way === 'overhead') ? 'break' : 'parked', sideOf(point ?? from)[number])
  })
})
