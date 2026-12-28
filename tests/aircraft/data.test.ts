import { describe, expect, it } from 'vitest'
import { aircraft, callsigns, exercises, sources } from '../../src/data'
import { allRefs } from '../../src/exercise/refs'
import { everyFlight, loadScenario, newFlight, otherNames, outKt, planeNames, sweepDeg, theirsOf, traitsOf, type Scenario } from '../../src/exercise/scenario'
import { timingOf } from '../../src/exercise/timing'
import { whoDoes } from '../../src/exercise/participants'

const flight = (plane: string, more = {}) => loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [], aircraft: plane, ...more })

describe.each(Object.entries(aircraft))('%s', (id, plane) => {
  it('is in every exercise', () => {
    for (const exercise of Object.values(exercises)) expect(exercise.aircraft).toContain(id)
  })
  it('keeps each phase within the limits of its flaps and gear', () => {
    const gear = plane.gear.value
    for (const [name, { value }] of Object.entries(plane.phases)) {
      const limit = plane.flapLimits?.value.find((x) => value.flapsDeg <= x.deg)
      if (value.flapsDeg > 0) expect(value.speedKt, name).toBeLessThanOrEqual(limit!.maxKt)
      if (value.gearDown && gear.type === 'retractable') expect(value.speedKt, name).toBeLessThanOrEqual(gear.maxKt)
    }
  })
  it('flies the same circuit as the others: 1 000 ft, 45° in the fast turns, and it can hold its turns', () => {
    const s = flight(id)
    expect([s.patternAltitudeFt, s.aircraft.circuitBankDeg?.value]).toEqual([1000, 45])
    expect(s.spacingM).toBeLessThan(6000)
    const { soonerS, ...times } = timingOf(s)
    for (const x of Object.values(times)) expect(x).toBeGreaterThan(20)
    expect(soonerS).toBeLessThan(10)
  })
  it('never quotes the manual of another aircraft as a proof', () => {
    for (const { ref } of allRefs(flight(id))) if ('source' in ref) expect([undefined, id]).toContain(sources[ref.source]!.aircraft)
  })
  it('names the flaps, the brakes and its own type only if there is something to do', () => {
    const { flaps, brakes } = traitsOf(plane)
    for (const exercise of Object.keys(exercises)) for (const s of everyFlight(exercise).filter((x) => x.aircraft.id === id)) {
      const { steps, summary, intro } = s.texts
      const texts = s.interpolate([summary, ...intro, ...Object.values(steps).flatMap((x) => [x.title, x.situation, x.question, ...Object.values(x.options).flatMap((o) => [o.text, o.explain ?? ''])])].join('\n')
        .replace(/\{(other|ahead|where|point|from|by|minutes|last|number|turn|before|gate|numbers)\}/g, 'x'))
      if (!flaps) expect(texts).not.toMatch(/volets/i)
      if (!brakes) expect(texts).not.toMatch(/j'ouvre les aérofreins/i)
      if (id !== 'a10c') expect(texts).not.toMatch(/A-10/)
      expect(texts).not.toMatch(/\[|\]|undefined| ,|, ,|,\./)
    }
  })
})

it('sorts the gear and the flaps out at the lowest of their limits', () => {
  expect(Object.values(aircraft).map((x) => [x.id, outKt(x)]).sort()).toEqual([['a10c', 185], ['f14', 225], ['f15e', 250], ['f16c', 220], ['fa18c', 250], ['m2000c', 230]])
})
it('moves the wings of the F-14 only when it flies fast', () => {
  expect([100, 250, 463, 1000].map((kt) => Math.round(sweepDeg(aircraft.f14!, kt)!))).toEqual([20, 20, 25, 68])
  expect(sweepDeg(aircraft.a10c!, 250)).toBeUndefined()
})
it('draws the type of the other aircraft, whatever the pilot flies', () => {
  let n = 0
  const drawn = Array.from({ length: 100 }, () => newFlight('auto-information', () => (n = (n * 69069 + 1) % 2 ** 32) / 2 ** 32, { start: 'arrival', from: 'any', traffic: 'some', aircraft: 'f14', callsign: { name: 'Nitro' } }))
  expect(new Set(drawn.map((s) => (s.theirs ?? s).aircraft.id))).toEqual(new Set(Object.keys(aircraft)))
  for (const s of drawn) expect(s.aircraft.id).toBe('f14')
})
it('leaves the other aircraft of the circuit in their own type', () => {
  const s = flight('fa18c')
  expect(s.theirs?.aircraft.id).toBe('a10c')
  expect(flight('a10c').theirs).toBeUndefined()
})
describe('the other aircraft', () => {
  const typed = Object.fromEntries(callsigns.value.names.flatMap((x) => (x.aircraft ? [[x.short, x.aircraft]] : [])))
  it('each name has its type, and the names that the app has invented are not offered to the pilot', () => {
    expect(typed).toEqual({ Archer: 'a10c', Arctic: 'fa18c', Astro: 'fa18c', Ninja: 'f16c', Bengal: 'f15e', Saphir: 'm2000c', Topaze: 'm2000c', Condor: 'f14', 'Pélican': 'f14' })
    expect(planeNames.map((x) => x.short)).toEqual(['Archer', 'Arctic', 'Astro', 'Nickel', 'Nitro', 'Ninja', 'Bengal'])
    expect(new Set(otherNames.map((x) => x.aircraft))).toEqual(new Set(Object.keys(aircraft)))
  })
  /** Everybody who is there, now or later, with what they fly. */
  const everybody = (s: Scenario) => s.others.filter((x) => x.plan.does !== 'toParking').map(({ callsign: { short } }) => [short, theirsOf(s, short).aircraft.id] as const)
  const wishes = ['auto-information', 'tour-de-piste', 'tour-kobuleti'].flatMap((id) => (['parking', 'arrival'] as const).flatMap((start) =>
    ([0, 1, 3] as const).flatMap((wingmen) => ['Archer', 'Nitro'].map((name) => ({ id, start, wingmen, name })))))
  it.each(wishes)('fly the type of their name: $id, $start, $wingmen wingmen, $name', ({ id, start, wingmen, name }) => {
    if (id === 'tour-kobuleti' && start === 'parking') return
    let n = 7
    const random = () => (n = (n * 69069 + 1) % 2 ** 32) / 2 ** 32
    const seen = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const s = newFlight(id, random, { start, from: 'any', traffic: 'any', slips: true, wingmen, callsign: { name }, aircraft: 'f16c' })
      const all = everybody(s)
      for (const [who, type] of all) expect(type, who).toBe(typed[who])
      expect(new Set([s.callsign.short, ...all.map(([who]) => who)]).size).toBe(all.length + 1)
      if (s.sequence) expect(start === 'parking' || whoDoes(s, 'lands')).toBeTruthy()
      for (const [who] of all) seen.add(who)
    }
    // Any of them, and not always the same one.
    expect([...seen].sort()).toEqual(Object.keys(typed).filter((x) => x !== name).sort())
  })
})
