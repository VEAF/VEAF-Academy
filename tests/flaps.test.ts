import { describe, expect, it } from 'vitest'
import type { LiveSession } from '../src/exercise/live'
import { phaseOf } from '../src/exercise/scenario'
import { cases, flyCase, scenarioOf, type Case } from './fly'

/** What the flaps do after each touchdown, for the pilot and the wingmen. */
function afterTouch(x: Case, aircraft: string) {
  const s = scenarioOf(x, aircraft)
  const seen = { touch: [] as number[], wing: [] as number[] }
  let last: LiveSession | undefined
  flyCase(s, x.says, (now) => {
    const step = s.exercise.steps[now.route[now.stepIndex]!]!.id
    if (now.flight.onGround && step === 'touch-and-go') seen.touch.push(now.orders.flapsDeg)
    for (const w of now.wing) if (w.phase === 'clear') seen.wing.push(w.flight.flapsDeg)
    last = now
  })
  return { ...seen, s, flapsAtTheEnd: last!.flight.flapsDeg }
}
const laps = cases.circuits.find((x) => x.says?.firstLap)!
const four = cases.arrivals.find((x) => x.flight.wingmen === 3)!
const pair = cases.towerFlights.find((x) => x.says?.['lead-arrival'] === 'by:land')!

describe('the flaps on the runway', () => {
  it('come up while braking, but not for a touch-and-go', () => {
    const { s, touch, flapsAtTheEnd } = afterTouch(laps, 'a10c')
    expect(new Set(touch)).toEqual(new Set([phaseOf(s, 'final').flapsDeg, phaseOf(s, 'takeoff').flapsDeg]))
    expect(flapsAtTheEnd).toBe(0)
  })
  it.each([['four aircraft', four], ['two that land together', pair]])('come up for the wingmen too: %s', (_, x) => {
    const { wing, flapsAtTheEnd } = afterTouch(x, 'a10c')
    expect(wing.length).toBeGreaterThan(0)
    expect([Math.max(...wing), flapsAtTheEnd]).toEqual([0, 0])
  })
  it('do not change where they move by themselves', () => {
    const { s, flapsAtTheEnd } = afterTouch(laps, 'm2000c')
    expect(flapsAtTheEnd).toBe(phaseOf(s, 'final').flapsDeg)
  })
})
