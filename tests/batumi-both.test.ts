import { describe, expect, it } from 'vitest'
import { directions } from '../src/exercise/arrival'
import * as live from '../src/exercise/live'
import { circuitCorners, flyOn } from '../src/exercise/reference'
import { choicesOf } from '../src/exercise/route'
import { everyFlight, loadScenario, newFlight } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import type { FlightState } from '../src/sim/flight'
import { onAxis } from '../src/sim/geo'
import { ALONE, alone, flies, names, numbers, outs, planes, points, rules, runways, sizes, TOWER, tower } from './batumi-fly'
import { flyCase } from './fly'

describe('Batumi, where the wind gives the runway', () => {
  it('uses both runways to take off and to land, and always the circuit over the sea', () => {
    for (const id of [TOWER, ALONE]) for (const start of ['parking', 'arrival'] as const) {
      const seen = new Set<string>()
      for (let seed = 1; seed <= 60; seed++) {
        const s = newFlight(id, numbers(seed * 7919 * 101), { start, from: 'any', traffic: 'any' })
        seen.add(s.runway)
        expect(Math.cos(((s.wind.fromDeg - (s.runway === '13' ? 124 : 304)) * Math.PI) / 180)).toBeGreaterThan(0.7)
        expect(s.circuitSign).toBe(s.runway === '13' ? 1 : -1)
        for (const p of circuitCorners(s)) expect(onAxis(s.world.runway, p).right * s.circuitSign).toBeGreaterThan(-1)
      }
      expect([...seen].toSorted(), `${id} ${start}`).toEqual(['13', '31'])
    }
  })
  it('sends out by a point of the chart for this runway, and every landing by the point South', () => {
    for (const runway of runways) {
      for (const gate of outs[runway]) expect(tower(runway, { gate })).toMatchObject({ runway, gate: { name: gate } })
      for (const from of directions) {
        const s = tower(runway, { start: 'arrival', from })
        expect(s.runway).toBe(runway)
        expect(s.downwindGate!.name).toBe('South')
        expect(s.gate!.name).toBe(from === 'north' || from === 'east' ? 'North' : 'South')
      }
    }
  })
  it('offers the circuit, with the tower too', () => {
    const asked = loadScenario(TOWER).texts.steps.contact!.radio!.flatMap((x) => (x.who === 'pilot' ? choicesOf(x) : [])).map((x) => x.intent)
    expect(asked).toEqual(expect.arrayContaining(['taxi:circuit', 'circuit']))
  })
  it('lets the pilot choose every point without a controller', () => {
    for (const runway of runways) for (const from of directions) {
      const s = alone(runway, { start: 'arrival', from, points: true })
      expect(live.rightMessages(s, live.lineNow(s, live.startLive(s))).map((m) => m.intent).toSorted()).toEqual(points.toSorted())
    }
  })
  /** The sources may: a sentence comes from there. */
  it('never names another airfield', () => {
    for (const s of [...everyFlight(ALONE), ...everyFlight(TOWER)]) expect(JSON.stringify([s.texts, s.exercise.arrival!.value], (key, value) => (key === 'ref' ? undefined : value)).match(/Kobuleti|Black Sea|OQIZO|UMZEL|ZINDE|Krasnodar/g) ?? []).toEqual([])
  })
})

describe.each(planes)('Batumi with the tower: %s', (plane) => {
  describe.each(runways)('runway %s', (runway) => {
    it.each(sizes.flatMap((wingmen) => outs[runway].map((gate) => [wingmen, gate] as const)))('goes out, %i wingmen, by %s', (wingmen, gate) => {
      flies(tower(runway, { wingmen: wingmen || undefined, gate, aircraft: plane }), { contact: 'point', 'lead-contact': 'point' }, 'to-exit')
    })
    it('flies a circuit', () => {
      flies(tower(runway, { aircraft: plane }), { contact: 'circuit' }, 'landing')
    })
    it.each(sizes.flatMap((wingmen) => directions.map((from) => [wingmen, from] as const)))('comes in, %i wingmen, from the %s', (wingmen, from) => {
      flies(tower(runway, { start: 'arrival', from, wingmen: wingmen || undefined, aircraft: plane }), {}, wingmen ? 'tower-break' : 'landing')
    })
  })
})

describe('out of the zone, then back to land', () => {
  it.each(runways.flatMap((runway) => sizes.flatMap((wingmen) => outs[runway].map((gate) => ({ runway, wingmen, gate })))))('%o', ({ runway, wingmen, gate }) => {
    const s = tower(runway, { wingmen: wingmen || undefined, gate })
    const see = rules(s)
    let landed: FlightState | undefined
    // It comes back once.
    const end = flyCase(s, { contact: 'point', 'lead-contact': 'point' }, (x) => {
      see(x)
      if (names(s, x).includes('come-back') && x.flight.onGround) landed ??= x.flight
    })
    expect(end).toMatchObject({ phase: 'finished', faults: [] })
    expect(s.landing).toMatchObject({ runway, start: 'arrival' })
    // On the runway of the take-off, on its first half.
    const { along } = onAxis(s.world.runway, landed!)
    expect(along).toBeGreaterThan(0)
    expect(along).toBeLessThan(s.runwayLengthM / 2)
    const session = flyOn(s, steps.startSession(s), rules(s), 'point')
    expect(names(s, session)).toContain('to-exit')
    expect(flyOn(s, steps.comeBack(s, session), rules(s))).toMatchObject({ phase: 'finished', scores: [] })
  })
})
