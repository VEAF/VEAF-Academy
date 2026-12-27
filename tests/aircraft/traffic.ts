import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { callsignOf, inCircuit } from '../../src/exercise/scenario'
import { hasPassed } from '../../src/exercise/spacing'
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

export const withTraffic = (plane: string) => {
  describe(`${plane}, with somebody in the circuit`, () => {
    it.each(['07', '25'] as const)('keeps its distance alone, runway %s', (runway) => {
      for (const [call, before] of places) {
        const others = somebody(call, before)
        const laps: Case = { name: `laps ${call} ${before}`, exercise: 'auto-information', runway, flight: { others }, says: { firstLap: 'touch' } }
        const arrival: Case = { name: `downwind ${call} ${before}`, exercise: 'auto-information', runway, flight: { start: 'arrival', from: 'south', others }, says: { arrival: 'downwind' } }
        for (const x of [laps, arrival]) expect(closest(plane, x), x.name).toBeGreaterThan(1852)
      }
    })
    it.each(['07', '25'] as const)('and so do the four aircraft of its flight, after the break, runway %s', (runway) => {
      for (const [call, before] of places) {
        const x: Case = { name: `four ${call} ${before}`, exercise: 'auto-information', runway, flight: { start: 'arrival', from: 'south', wingmen: 3, others: somebody(call, before) }, says: { arrival: 'break' }, wind: { kt: 15, off: 0 } }
        expect(closest(plane, x), x.name).toBeGreaterThan(900)
      }
    })
    it('lines up behind an aircraft that has passed, and never catches it up after the take-off, whatever it is', () => {
      let behind = 0
      for (const theirs of Object.keys(aircraft)) for (const wingmen of [0, 3] as const) for (const [call, before] of [[0, 25], [0, 35], [1, 65], [1, 75]] as const) {
        const s = scenarioOf({ name: '', exercise: 'auto-information', runway: '07', flight: { theirs, wingmen, others: somebody(call, before) } }, plane)
        let m = Infinity
        const end = flyCase(s, {}, ({ flight, wing, detours, log }) => {
          const all = [flight, ...wing.map((w) => w.flight)]
          for (const { flight: other } of othersAt(s, flight.t, detours)) {
            // Said while it still rolls, or has just left the ground.
            const said = log.at(-1)
            if (other.altitudeFt < s.world.elevationFt + 50 && said?.who === 'pilot' && /s'aligne|m'aligne/.test(said.text)) behind++
            const onIt = all.filter((x) => x.onGround && Math.abs(inCircuit(s, x).out) < 20)
            if (other.onGround && onIt.length) {
              expect(hasPassed(s, other), theirs).toBe(true)
              for (const x of onIt) expect(x.speedKt, theirs).toBeLessThan(40)
            }
            for (const x of all) if (!x.onGround && !other.onGround && Math.abs(x.altitudeFt - other.altitudeFt) < 400) m = Math.min(m, Math.hypot(x.x - other.x, x.y - other.y))
          }
        })
        expect(end.faults, theirs).toEqual([])
        expect(m, `${theirs} ${wingmen} ${call} ${before}`).toBeGreaterThan(wingmen ? 900 : 1852)
      }
      expect(behind).toBeGreaterThan(0)
    })
  })
}
