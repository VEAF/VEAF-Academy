import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { callsignOf } from '../../src/exercise/scenario'
import { othersAt } from '../../src/exercise/traffic'
import { legNow } from '../../src/exercise/turn'
import { flyCase, scenarioOf, type Case } from '../fly'

const somebody = (call: number, s: number) => [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s } }]
/** Everywhere in the lap of the other aircraft. */
const places = [0, 1, 2].flatMap((call) => [5, 20, 35, 50, 65, 80].map((s) => [call, s] as const))

/** Flies with somebody in the circuit, who may be anywhere. Metres to them, at about the same altitude. */
function closest(plane: string, x: Case): number {
  const s = scenarioOf(x, plane)
  let m = Infinity
  const end = flyCase(s, x.says, ({ flight, wing, detours }) => {
    for (const { flight: other } of othersAt(s, flight.t, detours)) {
      // Two aircraft are never on the final together, unless they are of the same flight.
      if (!flight.onGround && !other.onGround && legNow(s, flight) === 'final') expect(legNow(s, other), `${x.name}, t ${flight.t}`).not.toBe('final')
      for (const { x, y, altitudeFt, onGround } of [flight, ...wing.map((w) => w.flight)]) {
        if (!onGround && Math.abs(altitudeFt - other.altitudeFt) < 400) m = Math.min(m, Math.hypot(x - other.x, y - other.y))
      }
    }
  })
  expect(end.phase, x.name).toBe('finished')
  expect(end.faults, x.name).toEqual([])
  return m
}

describe.each(Object.keys(aircraft))('%s, with somebody in the circuit', (plane) => {
  it.each(['07', '25'] as const)('keeps its distance alone, runway %s', (runway) => {
    for (const [call, before] of places) {
      const others = somebody(call, before)
      const laps: Case = { name: `laps ${call} ${before}`, exercise: 'auto-information', runway, flight: { others }, says: { firstLap: 'touch' } }
      const arrival: Case = { name: `break ${call} ${before}`, exercise: 'auto-information', runway, flight: { start: 'arrival', from: 'south', others }, says: { arrival: 'break' } }
      for (const x of [laps, arrival]) expect(closest(plane, x), x.name).toBeGreaterThan(1852)
    }
  })
  it.each(['07', '25'] as const)('and so do the four aircraft of its flight, after the break, runway %s', (runway) => {
    for (const [call, before] of places) {
      const x: Case = { name: `four ${call} ${before}`, exercise: 'auto-information', runway, flight: { start: 'arrival', from: 'south', wingmen: 3, others: somebody(call, before) }, says: { arrival: 'break' }, wind: { kt: 15, off: 0 } }
      expect(closest(plane, x), x.name).toBeGreaterThan(900)
    }
  })
})
