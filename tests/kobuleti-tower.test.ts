import { describe, expect, it } from 'vitest'
import { aircraft, airfields } from '../src/data'
import { directions } from '../src/exercise/arrival'
import { runwayIntoWind } from '../src/exercise/conditions'
import { flyOn } from '../src/exercise/reference'
import { everyFlight, loadScenario, newFlight, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { warnings, type FlightState } from '../src/sim/flight'
import { inside } from '../src/sim/geo'
import { flyCase } from './fly'

const ID = 'tour-kobuleti'
const numbers = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const kobuleti = (x: Partial<Flight>) => loadScenario(ID, undefined, { start: 'parking', weatherKnown: true, others: [], ...x })
const routes = airfields.kobuleti!.visualRoutes!
/** The runway that the chart gives for this way out, or this way in. */
const onChart = (ways: 'entries' | 'exits', point: string) => routes[ways].value.filter((x) => x.point === point).map((x) => x.runway)
const points = airfields.kobuleti!.reportingPoints!.value.map((x) => x.name)
const planes = Object.keys(aircraft)
const condor = { callsign: { short: 'Condor', spoken: 'Condor' }, aircraft: 'f16c' }

describe('Kobuleti with a controller: the point gives the runway', () => {
  it.each(points)('out by %s, as on the chart, with the wind for it', (gate) => {
    const s = kobuleti({ gate })
    expect(s.gate!.name).toBe(gate)
    expect(onChart('exits', gate)).toEqual([s.runway])
    expect(runwayIntoWind(runwayDirections(s.airfield), s.wind.fromDeg).name).toBe(s.runway)
  })

  it('draws the four ways out, each one from its runway, and never changes the ways in', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 80; seed++) {
      const out = newFlight(ID, numbers(seed * 7919 * 101), { start: 'parking', from: 'any', traffic: 'any' })
      seen.add(out.gate!.name)
      expect(onChart('exits', out.gate!.name)).toEqual([out.runway])
      const s = newFlight(ID, numbers(seed * 7919 * 101), { start: 'arrival', from: 'any', traffic: 'any' })
      expect(onChart('entries', s.gate!.name)).toEqual([s.runway])
      // Both runways are used to take off: who lands first comes from the circuit.
      expect(s.others.every((x) => x.plan.does !== 'lands' || !x.plan.from)).toBe(true)
    }
    expect([...seen].toSorted()).toEqual(points.toSorted())
  })

  it('sends who takes off before the pilot out from their runway, by another point than theirs', () => {
    const flights = [
      ...directions.map((from) => kobuleti({ start: 'arrival', from, queue: { departs: condor } })),
      ...points.map((gate) => kobuleti({ gate, queue: { departs: condor } })),
      ...everyFlight(ID).filter((s) => s.others.some((x) => x.plan.does === 'departs')),
    ]
    for (const s of flights) {
      const { flies } = s.others.find((x) => x.plan.does === 'departs')!
      const about = `${s.start} ${s.from} ${s.gate!.name}`
      expect(flies!.runway, about).toBe(s.runway)
      expect(onChart('exits', flies!.gate!.name), about).toEqual([s.runway])
      expect([s.gate!.name, ...(s.start === 'arrival' ? [s.downwindGate!.name] : [])], about).not.toContain(flies!.gate!.name)
    }
  })

  it('has the sentences of both runways, whoever is there', () => {
    const all = everyFlight(ID).filter((s) => s.aircraft.id === 'a10c' && s.start === 'parking')
    for (const does of ['lands', 'departs']) expect(new Set(all.filter((s) => s.others.some((x) => x.plan.does === does)).map((s) => s.runway)), does).toEqual(new Set(['07', '25']))
  })
})

/** Inside the limits of the aircraft, and below the ceiling of the chart: a fast one goes some 50 ft past it when it levels off, as elsewhere. */
const rules = (s: Scenario) => ({ flight: f }: { flight: FlightState }) => {
  if (f.onGround) return
  expect(warnings(f, s.world.performance)).toEqual([])
  if (inside(s.zone!.corners, f)) expect(f.altitudeFt).toBeLessThan(s.transitMaxFt! + 60)
}
describe('a flight from the parking of Kobuleti, with a controller', () => {
  const wings = [0, 1, 3] as const
  const flights = [
    ...points.flatMap((gate) => wings.map((wingmen) => ({ gate, wingmen }))),
    // Behind somebody who lands, or who takes off, from both runways.
    ...['East', 'South'].flatMap((gate) => wings.map((wingmen) => ({ gate, wingmen, first: 'Ninja' }))),
    ...points.map((gate) => ({ gate, queue: { departs: condor } })),
  ]
  it.each(planes.flatMap((plane) => flights.map((flight) => ({ plane, flight }))))('goes out without a mistake: %j', ({ plane, flight }) => {
    const s = kobuleti({ ...flight, aircraft: plane })
    const says = { contact: 'point', 'lead-contact': 'point' }
    const live = flyCase(s, says, rules(s))
    expect(live).toMatchObject({ phase: 'finished', faults: [] })
    expect(live.route.map((x) => s.exercise.steps[x]!.id)).toContain('to-exit')
    const told = live.log.filter((x) => x.who === 'tower').map((x) => x.text).join(' ').replaceAll('\u00a0', ' ')
    expect(told).toContain(`piste en service ${s.runway}`)
    expect(told).toContain('2 000 pieds maximum')
    const steps = flyOn(s, startSession(s), rules(s), 'point')
    expect(steps).toMatchObject({ phase: 'finished', scores: [] })
    expect(steps.route.map((x) => s.exercise.steps[x]!.id)).toContain('to-exit')
  })

  it.each(planes.flatMap((plane) => ['East', 'South'].flatMap((gate) => [{ plane, flight: { gate } }, { plane, flight: { gate, first: 'Ninja' } }, { plane, flight: { gate, queue: { departs: condor } } }])))('flies a circuit without a mistake: %j', ({ plane, flight }) => {
    const s = kobuleti({ ...flight, aircraft: plane })
    const live = flyCase(s, { contact: 'circuit' }, rules(s))
    expect(live).toMatchObject({ phase: 'finished', faults: [] })
    const steps = live.route.map((x) => s.exercise.steps[x]!.id)
    expect(steps).toContain('landing')
    expect(steps).not.toContain('to-exit')
    expect(flyOn(s, startSession(s), rules(s), 'circuit')).toMatchObject({ phase: 'finished', scores: [], route: live.route })
  })
})
