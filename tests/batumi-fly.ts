import { expect } from 'vitest'
import { aircraft, airfields } from '../src/data'
import { flyOn } from '../src/exercise/reference'
import { loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { warnings, type FlightState } from '../src/sim/flight'
import { project } from '../src/sim/geo'
import { flyCase, scenarioOf } from './fly'

export const TOWER = 'tour-batumi-deux-sens'
export const ALONE = 'auto-information-batumi'
export const planes = Object.keys(aircraft)
export const runways = ['13', '31'] as const
type Runway = (typeof runways)[number]
export const sizes = [0, 1, 3] as const
export const points = airfields.batumi!.reportingPoints!.value.map((x) => x.name)
const windFor = (runway: Runway) => ({ fromDeg: runway === '13' ? 120 : 300, kt: 10 })
export const numbers = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
export const tower = (runway: Runway, x: Partial<Flight>) => loadScenario(TOWER, undefined, { start: 'parking', weatherKnown: true, others: [], wind: windFor(runway), ...x })
export const alone = (runway: Runway, flight: Partial<Flight>, plane = 'a10c') => scenarioOf({ name: '', exercise: ALONE, runway, flight }, plane)
export const names = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
/** The ways out that the tower gives. */
export const outs = { 13: ['North', 'South'], 31: ['North', 'South'] } as const

/**
 * That far from a summit of the map, the aircraft is above it by that much. It is less than in `batumi.test.ts`: the chart itself goes
 * between the summits, at 3,000 ft at most, and the VEAF has flown both circuits in the game. Further aside, on the final or the base
 * leg, a summit may be higher than the aircraft.
 */
const NEAR_M = 800
const CLEAR_FT = 490
/** What must be true at each moment, whatever the runway. */
export function rules(s: Scenario) {
  const [a, b] = s.airfield.runway.value.ends
  const summits = s.map.summits!.map((p) => ({ ft: p.ft, ...project(p.lat, p.lon, (a!.lat + b!.lat) / 2, (a!.lon + b!.lon) / 2) }))
  return ({ flight: f }: { flight: FlightState }) => {
    if (f.onGround) return
    expect(warnings(f, s.world.performance)).toEqual([])
    for (const p of summits) if (Math.hypot(p.x - f.x, p.y - f.y) < NEAR_M) expect(f.altitudeFt - p.ft).toBeGreaterThan(CLEAR_FT)
  }
}
/** In real time, then step by step: to the end, without a mistake. */
export function flies(s: Scenario, says: Record<string, string>, through: string) {
  const end = flyCase(s, says, rules(s))
  expect(end).toMatchObject({ phase: 'finished', faults: [] })
  expect(names(s, end)).toContain(through)
  expect(flyOn(s, startSession(s), rules(s), Object.values(says).at(-1))).toMatchObject({ phase: 'finished', scores: [] })
  return end
}
