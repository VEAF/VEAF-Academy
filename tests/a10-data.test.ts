import { describe, expect, it } from 'vitest'
import { aircraft, airfields, maps, sources } from '../src/data'
import type { Ref } from '../src/data/schema'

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
  it('keeps each phase within the speed limits of its flaps and gear', () => {
    const gear = plane.gear.value
    for (const [name, { value }] of Object.entries(plane.phases)) {
      const flaps = plane.flapLimits.value.find((l) => value.flapsDeg <= l.deg)!
      if (value.flapsDeg > 0) expect(value.speedKt, name).toBeLessThanOrEqual(flaps.maxKt)
      if (value.gearDown && gear.type === 'retractable') expect(value.speedKt, name).toBeLessThanOrEqual(gear.maxKt)
    }
  })
})
