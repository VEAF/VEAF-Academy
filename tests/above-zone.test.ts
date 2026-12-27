import { expect, it } from 'vitest'
import { descendsToZone, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import type { Scenario } from '../src/exercise/scenario'
import { inside } from '../src/sim/geo'
import { cases, flyCase, scenarioOf } from './fly'

/** The altitude of the first second in the control zone, seen from above. */
function entryFt(s: Scenario, says?: Record<string, string>, lateS = 0) {
  let ft: number | undefined
  let least = 0
  const end = flyCase(s, says, ({ flight: f }) => {
    if (ft === undefined && f.altitudeFt > s.transitMaxFt! + 100) least = Math.min(least, f.verticalFpm)
    if (inside(s.zone!.corners, f)) ft ??= f.altitudeFt
  }, { arrival: lateS })
  expect(end).toMatchObject({ phase: 'finished', faults: [] })
  expect(least).toBeGreaterThanOrEqual(-2500)
  return ft!
}
const arrivals = Object.values(cases).flat().filter((x) => x.flight.start === 'arrival')

it('an arrival begins clearly above the control zone', () => {
  for (const x of arrivals) {
    const s = scenarioOf(x, 'a10c')
    const { flight } = startLive(s)
    expect(flight.altitudeFt).toBe(s.zone!.ceilingFt + 2000)
    expect(s.interpolate('{cruise}').replace(/\s/g, ' ')).toBe(s.airfield.id === 'kutaisi' ? '3 500' : '4 500')
  }
})

it.each(['a10c', 'f16c'])('and comes in at the altitude of the arrivals, or stays above to look at the airfield: %s', (plane) => {
  const seen = arrivals.filter((x, i) => i % 5 === 0 || x.says?.arrival === 'break')
  for (const x of seen) {
    const s = scenarioOf(x, plane)
    const ft = entryFt(s, x.says)
    const above = ft > s.zone!.ceilingFt
    if (above) expect(Object.values(x.says ?? {}).some((y) => y === 'overhead' || y === 'break'), x.name).toBe(true)
    else expect(ft, x.name).toBeLessThan(s.transitMaxFt! + 60)
  }
}, 60_000)

it('the screen says why it comes down, once it does', () => {
  const s = scenarioOf(arrivals.find((x) => x.exercise === 'tour-de-piste')!, 'a10c')
  let x: LiveSession = startLive(s)
  expect(descendsToZone(s, x)).toBe(false)
  const seen = new Set<number>()
  while (x.flight.t < 200 && x.phase === 'flying') {
    if (descendsToZone(s, x)) seen.add(Math.round(x.flight.altitudeFt / 500))
    x = tickLive(s, x)
  }
  expect([Math.min(...seen), Math.max(...seen)]).toEqual([3, 7])
})
