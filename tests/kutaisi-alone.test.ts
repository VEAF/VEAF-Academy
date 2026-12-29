import { describe, expect, it } from 'vitest'
import { aircraft, airfields } from '../src/data'
import { directions, usualEntry, usualExit } from '../src/exercise/arrival'
import { closestIsBest, pointRemark } from '../src/exercise/direction'
import { lineNow, rightMessages, startLive } from '../src/exercise/live'
import { circuitCorners, flyOn, neutralCorners } from '../src/exercise/reference'
import { exerciseFor, inCircuit, loadScenario, type Flight, type Scenario, everyFlight } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { choicesOf } from '../src/exercise/route'
import { warnings, type FlightState } from '../src/sim/flight'
import { inside } from '../src/sim/geo'
import { flyCase, scenarioOf } from './fly'

const ID = 'auto-information-kutaisi'
const points = airfields.kutaisi!.reportingPoints!.value.map((x) => x.name)
const planes = Object.keys(aircraft)
const runways = ['07', '25'] as const
const nobody: Flight['others'] = []
const ninja: Flight['others'] = [{ callsign: { short: 'Ninja', spoken: 'Ninja' }, before: { call: 1, s: 10 } }]
const kutaisi = (runway: '07' | '25', flight: Partial<Flight>, plane = 'a10c') => scenarioOf({ name: '', exercise: ID, runway, flight }, plane)
const steps = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)

/** Seconds that a flight may spend in the circuit, below the aircraft that look at it from above, before it joins it. */
const MOST_INSIDE_S = 30
/** Inside the limits of the aircraft, and around the circuit on the way to it, or out of it. */
function watch(s: Scenario) {
  const box = circuitCorners(s)
  let insideS = 0
  return {
    see: ({ flight: f, route, stepIndex }: { flight: FlightState; route: readonly number[]; stepIndex: number }) => {
      if (f.onGround) return
      expect(warnings(f, s.world.performance)).toEqual([])
      const step = s.exercise.steps[route[stepIndex]!]!.id
      if (!['to-point', 'join-final', 'join-initial', 'to-exit', 'lead-to-exit'].includes(step)) return
      if (inside(box, f) && inCircuit(s, f).out > 1500 && f.altitudeFt < s.patternAltitudeFt + 700) insideS += 0.1
    },
    check: () => expect(insideS).toBeLessThan(MOST_INSIDE_S),
  }
}
/** The same flight in real time, then step by step. */
function flies(s: Scenario, says: Record<string, string>, through: string[]) {
  const live = watch(s)
  const end = flyCase(s, says, live.see)
  expect(end).toMatchObject({ phase: 'finished', faults: [] })
  expect(steps(s, end)).toEqual(expect.arrayContaining(through))
  live.check()
  expect(flyOn(s, startSession(s), undefined, Object.values(says).at(-1))).toMatchObject({ phase: 'finished', scores: [] })
}

describe.each(planes)('Kutaisi without a controller: every flight of %s', (plane) => {
  describe.each(runways)('runway %s', (runway) => {
    it.each(([0, 1, 3] as const).flatMap((wingmen) => [undefined, ...points].map((point) => [wingmen, point] as const)))('goes out, %i wingmen, by %s', (wingmen, point) => {
      const says = { airborne: 'leave', ...(point && { 'exit-point': point, 'lead-airborne-point': point }) }
      flies(kutaisi(runway, { wingmen, points: Boolean(point) }, plane), says, [point ? (wingmen ? 'lead-to-exit' : 'to-exit') : wingmen ? 'lead-zone-exit' : 'zone-exit'])
    })
    const ways = [[0, 'downwind'], [0, 'base'], [0, 'final'], [0, 'overhead'], [1, 'downwind'], [1, 'break'], [3, 'break'], [3, 'overhead']] as const
    it.each(ways.flatMap(([wingmen, way]) => [undefined, ...points].map((point) => [wingmen, way, point] as const)))('comes in, %i wingmen, %s, by %s', (wingmen, way, point) => {
      // Another direction for each one.
      const from = directions[(ways.findIndex((x) => x[0] === wingmen && x[1] === way) + points.indexOf(point!) + planes.indexOf(plane) + 1) % 4]!
      const s = kutaisi(runway, { start: 'arrival', from, wingmen, points: Boolean(point) }, plane)
      const says = { ...(point && { 'entry-point': point }), [point ? 'to-point' : 'arrival']: way, overhead: wingmen === 3 ? 'break' : 'downwind' }
      flies(s, says, [way === 'break' || (wingmen === 3 && way === 'overhead') ? 'break' : 'parked'])
    })
  })
  it.each(runways)('flies a touch-and-go on runway %s, alone or with somebody', (runway) => {
    for (const others of [nobody, ninja]) flies(kutaisi(runway, { others }, plane), { firstLap: 'touch', airborne: 'stay' }, ['touch-and-go'])
  })
})

describe('Kutaisi without a controller', () => {
  it('has all the points for both runways, without a remark but for a closer one', () => {
    for (const runway of runways) for (const from of directions) {
      const s = kutaisi(runway, { start: 'arrival', from, points: true })
      const x = startLive(s)
      const line = lineNow(s, x)
      const rights = rightMessages(s, line)
      expect(rights.map((m) => m.intent).toSorted()).toEqual(points.toSorted())
      expect(rights[0]!.intent).toBe(usualEntry(s, x.flight)!.name)
      for (const point of points) expect(pointRemark(s, line, x.flight, point) ?? 'plus près').toContain('plus près')
      const lost = kutaisi(runway, { start: 'arrival', from, points: true, weatherKnown: false })
      expect(closestIsBest(lineNow(lost, startLive(lost)))).toBe(true)
      for (const point of points) expect(pointRemark(lost, lineNow(lost, startLive(lost)), startLive(lost).flight, point)).toBeUndefined()
      const out = kutaisi(runway, { points: true })
      expect(choicesOf(out.texts.steps['exit-point']!.radio![0] as never).map((c) => c.intent).toSorted()).toEqual(points.toSorted())
      // The smallest turn after the take-off.
      expect(usualExit(out)!.name).toBe(runway === '07' ? 'OQIZO' : 'UMZEL')
    }
  })
  it('has one initial point and one height above the airfield, as with the tower and with the points or not', () => {
    const tower = loadScenario('tour-de-piste', undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [], wingmen: 1 })
    for (const point of [true, false]) {
      const s = kutaisi('07', { start: 'arrival', from: 'north', wingmen: 1, points: point })
      expect(s.initialM).toBeCloseTo(tower.initialM)
      expect(s.overheadFt).toBe(3150)
    }
  })
  it('has its circuit on the left of both runways: no picture may be shown before the pilot has found the runway', () => {
    const [a, b] = runways.map((runway) => kutaisi(runway, { start: 'arrival', from: 'north', weatherKnown: false }))
    expect([a!.circuitSign, b!.circuitSign]).toEqual([-1, -1])
    expect([neutralCorners(a!), neutralCorners(b!)]).toEqual([undefined, undefined])
  })
  it('never names Kobuleti nor its chart', () => {
    for (const runway of runways) for (const start of ['parking', 'arrival'] as const) for (const on of [true, false]) for (const wingmen of [0, 3] as const) {
      const s = kutaisi(runway, { start, from: 'south', points: on, wingmen })
      const said = JSON.stringify([s.texts, s.exercise])
      expect(said.match(/Kobuleti|\bVAC\b|Black Sea/g) ?? []).toEqual([])
      expect(s.interpolate('{airfield}, {transitBy}')).toBe("Kutaisi, l'AIP")
    }
  })
  it('leaves the exercises of before in their place', () => {
    expect(exerciseFor('parking', false, false)).toBe('auto-information')
    expect(exerciseFor('parking', true, false)).toBe('tour-de-piste')
  })
})

describe('the other end of the runway', () => {
  it.each([['auto-information-kutaisi', true], ['auto-information', false]] as const)('has the side of its own circuit: %s', (id, same) => {
    for (const s of everyFlight(id)) expect(s.interpolate('{farSide}') === s.interpolate('{side}')).toBe(same)
  })
})
