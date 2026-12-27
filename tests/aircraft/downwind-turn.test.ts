import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { flyOn } from '../../src/exercise/reference'
import { inCircuit, loadScenario } from '../../src/exercise/scenario'
import { startSession } from '../../src/exercise/session'
import { headingForTrack, turnRadius, type FlightState } from '../../src/sim/flight'
import { turnTo } from '../../src/sim/geo'

const RUNWAY_07 = 71

describe.each(Object.keys(aircraft))('%s, the turn from the crosswind leg to the downwind leg', (plane) => {
  // From the front, from both sides, and none.
  it.each([[0, 0], [15, 0], [15, 60], [15, -60]] as const)('is one tight turn that ends on the leg, with %i kt from %i° of the runway', (kt, off) => {
    const wind = { fromDeg: RUNWAY_07 + off, kt }
    const s = loadScenario('auto-information', { wind, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], aircraft: plane })
    const flown: FlightState[] = []
    flyOn(s, startSession(s), ({ flight }) => {
      if (flight.t > (flown.at(-1)?.t ?? -1)) flown.push(flight)
    })
    const offLeg = (f: FlightState, deg: number) => Math.abs(turnTo(f.headingDeg, headingForTrack(s.world.runway.deg + deg * s.circuitSign, f.speedKt, s.world.wind)))
    const out = (f: FlightState) => inCircuit(s, f).out

    const across = flown.findIndex((f) => !f.onGround && offLeg(f, 90) < 1)
    const begins = flown.findIndex((f, i) => i > across && offLeg(f, 90) > 3)
    const ends = flown.findIndex((f, i) => i > begins && offLeg(f, 180) < 3 && Math.abs(out(f) - s.spacingM) < 30)
    const [first, last] = [flown[begins]!, flown[ends]!]
    const radius = turnRadius(first.speedKt, s.aircraft.circuitBankDeg.value)
    // It waits for the leg: about one turn before it, and no more.
    expect(s.spacingM - out(first)).toBeLessThan(1.4 * radius)
    // Then it does not open its turn: the slow end took 45 to 62 s.
    expect(last.t - first.t).toBeLessThan(30)
    const after = flown.filter((f) => f.t > first.t && f.t < last.t + 40)
    expect(Math.max(...after.map(out)) - s.spacingM).toBeLessThan(30)
  })
})
