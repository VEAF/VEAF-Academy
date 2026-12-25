import { describe, expect, it } from 'vitest'
import { aircraft, airfields, maps, sources } from '../src/data'
import type { PhaseName, Ref } from '../src/data/schema'
import { flapsName, loadScenario } from '../src/exercise/scenario'

const refsOf = (node: unknown): Ref[] => {
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([key, value]) => (key === 'ref' ? [value as Ref] : refsOf(value)))
}

describe('Kobuleti and A-10C data', () => {
  const field = airfields.kobuleti!
  const plane = aircraft.a10c!

  it('only quote known sources', () => {
    for (const ref of [...refsOf(field), ...refsOf(plane)]) if ('source' in ref) expect(Object.keys(sources)).toContain(ref.source)
  })
  it('names a map that exists', () => {
    expect(maps[field.map]).toBeDefined()
  })
  it('flies both circuits south of the runway', () => {
    expect(field.circuits['07']!.value.side).toBe('right')
    expect(field.circuits['25']!.value.side).toBe('left')
  })
  it('uses its two flap settings: manoeuvre on the downwind leg, full on final', () => {
    const setting = (phase: PhaseName) => flapsName(plane, plane.phases[phase]!.value.flapsDeg)
    expect(plane.flapLimits!.value.map((x) => x.name)).toEqual(['Manœuvre', 'Plein'])
    expect([setting('downwind'), setting('approach'), setting('base'), setting('final')]).toEqual([undefined, 'Manœuvre', 'Manœuvre', 'Plein'])
  })
  it('flies the circuit 1 000 ft above the ground', () => {
    expect(field.patternHeightFt.value).toBe(1000)
    expect(loadScenario('auto-information').patternAltitudeFt).toBe(1000)
  })
  it('keeps each phase within the speed limits of its flaps and gear', () => {
    const gear = plane.gear.value
    for (const [name, { value }] of Object.entries(plane.phases)) {
      const flaps = plane.flapLimits!.value.find((l) => value.flapsDeg <= l.deg)!
      if (value.flapsDeg > 0) expect(value.speedKt, name).toBeLessThanOrEqual(flaps.maxKt)
      if (value.gearDown && gear.type === 'retractable') expect(value.speedKt, name).toBeLessThanOrEqual(gear.maxKt)
    }
  })
})
