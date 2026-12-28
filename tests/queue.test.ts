import { describe, expect, it } from 'vitest'
import { aheadIn, landingLine, lineUp, mayGo, numberIn, type Moving } from '../src/exercise/queue'
import { inCircuit, loadScenario, newFlight, startState, type Scenario } from '../src/exercise/scenario'
import { firstHas, landerAt } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { fromAxis, NM_TO_M, norm360 } from '../src/sim/geo'
import { flyCase } from './fly'
import { numbersOf } from '../src/scenario/draw'

const s = loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [] })
/** Somewhere in the circuit. `out`: towards its side. `turned`: from the heading of the runway, in the way of the circuit. */
function at(callsign: string, along: number, out: number, turned: number, x: { onGround?: true; wants?: 'takeOff'; fpm?: number } = {}): Moving {
  const place = fromAxis(s.world.runway, along, out * s.circuitSign)
  const flight = { ...startState(s), ...place, headingDeg: norm360(s.world.runway.deg + turned * s.circuitSign), altitudeFt: x.onGround ? 0 : s.patternAltitudeFt, speedKt: 150, verticalFpm: x.fpm ?? 0, onGround: Boolean(x.onGround) }
  expect(inCircuit(s, flight).along).toBeCloseTo(along, 0)
  expect(inCircuit(s, flight).out).toBeCloseTo(out, 0)
  return { callsign, flight, wants: x.wants ?? 'land' }
}
const rolling = at('Rolls', 40, 0, 0, { onGround: true })
const final = at('Final', -1.5 * NM_TO_M, 0, 0, { fpm: -600 })
const base = at('Base', -1.2 * NM_TO_M, 0.6 * s.spacingM, 270)
const downwind = at('Downwind', 1000, s.spacingM, 180)
const further = at('Further', 2500, s.spacingM, 180)
const coming = at('Coming', 9 * NM_TO_M, 5 * NM_TO_M, 180)
const ready = at('Ready', 0, 120, 270, { onGround: true, wants: 'takeOff' })
const second = at('Second', 0, 160, 270, { onGround: true, wants: 'takeOff' })
const names = (all: readonly Moving[]) => lineUp(s, all).map((x) => x.callsign)

describe('the line of the tower', () => {
  it('goes from the runway to the holding point, whatever the order it is given in', () => {
    const all = [ready, coming, further, base, rolling, downwind, final]
    const expected = ['Rolls', 'Final', 'Base', 'Downwind', 'Further', 'Coming', 'Ready']
    expect(names(all)).toEqual(expected)
    expect(names(all.toReversed())).toEqual(expected)
  })
  it('gives the number, and whom to follow', () => {
    const line = lineUp(s, [further, final, downwind])
    expect([numberIn(line, 'Final'), numberIn(line, 'Downwind'), numberIn(line, 'Further'), numberIn(line, 'Nobody')]).toEqual([1, 2, 3, undefined])
    expect(aheadIn(line, 'Further')).toMatchObject({ callsign: 'Downwind', place: 'downwind' })
    expect([aheadIn(line, 'Final'), aheadIn(line, 'Nobody')]).toEqual([undefined, undefined])
  })
  it('forgets who has landed, and who has taken off', () => {
    expect(names([at('Down', 1500, 0, 0, { onGround: true }), at('Clear', 1500, 150, 0, { onGround: true }), { ...further, wants: 'takeOff' }])).toEqual([])
  })
  it('lets one aircraft line up at a time, when nobody is on the runway, the final or the base', () => {
    expect(mayGo(lineUp(s, [ready, second, downwind, coming]), 'Ready')).toBe(true)
    expect(mayGo(lineUp(s, [ready, second]), 'Second')).toBe(false)
    for (const x of [rolling, final, base]) expect(mayGo(lineUp(s, [ready, x]), 'Ready'), x.callsign).toBe(false)
  })
})

describe('the line in a flight with a tower', () => {
  const drawn: Scenario[] = []
  for (let n = 1; drawn.length < 6; n++) {
    const x = newFlight('tour-de-piste', numbersOf(`queue ${n}`), { start: 'arrival', from: 'any', traffic: 'some', slips: false })
    if (x.others.some((o) => o.plan.does === 'lands') && !x.others.some((o) => o.plan.does === 'leads')) drawn.push(x)
  }
  it.each(drawn.map((x, i) => [i, x] as const))('has the pilot behind the aircraft that lands first, until it is down: flight %i', (_, x) => {
    let before = 0
    // It may take off first, for the lap that ends with its landing.
    let inCircuitNow = false
    flyCase(x, {}, (now) => {
      if (Math.round(now.flight.t * 10) % 50 || now.flight.onGround || inCircuit(x, now.flight).along > 0 && legNow(x, now.flight) === 'final') return
      const lander = landerAt(x, now.flight.t, now.detours)
      inCircuitNow ||= lander !== undefined && legNow(x, lander.flight) !== undefined
      if (!inCircuitNow) return
      const down = firstHas(x, 'firstPassed', now.flight.t, now.detours)
      if (!down) before++
      expect(numberIn(landingLine(x, now.flight, now.detours), x.callsign.short), `t ${now.flight.t}`).toBe(down ? 1 : 2)
    })
    expect(before).toBeGreaterThan(0)
  })
})
