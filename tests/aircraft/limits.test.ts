import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { warnings } from '../../src/sim/flight'
import { flyCase, scenarioOf } from '../fly'

/** With this wind from behind, the aircraft is at its base turn before it is slow. */
describe.each(Object.keys(aircraft))('%s, pushed by the wind to its base turn', (plane) => {
  it.each([0, 3, 6, 12])('waits to be slow enough for its flaps and its gear, the pilot %s s late', (all) => {
    for (const exercise of ['tour-de-piste', 'auto-information']) {
      const wind = { fromDeg: 220, kt: 20 }
      const s = scenarioOf({ name: '', exercise, runway: '25', flight: { start: 'arrival', from: 'south', wind }, wind: { kt: 20, off: -30 } }, plane)
      const found = new Set<string>()
      flyCase(s, {}, ({ flight }) => warnings(flight, s.world.performance).forEach((w) => found.add(`${w} at ${Math.round(flight.speedKt)} kt`)), { all })
      expect([...found], exercise).toEqual([])
    }
  })
})
