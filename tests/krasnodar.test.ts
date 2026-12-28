import { describe, expect, it } from 'vitest'
import { airfields, exercises } from '../src/data'
import { allSpokenLines } from '../src/audio/lines'
import { directions } from '../src/exercise/arrival'
import * as live from '../src/exercise/live'
import { circuitCorners, flyOn } from '../src/exercise/reference'
import { everyFlight, exerciseFor, landerCalls, loadScenario, newFlight, places, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { stripsOf, taxiwaysOf } from '../src/components/shapes'
import { inside, onAxis, type Point } from '../src/sim/geo'
import { towerSlipKinds } from '../src/data/schema'
import { legs } from '../src/exercise/lander'
import { warnings, type FlightState } from '../src/sim/flight'
import { flyCase } from './fly'

const ID = 'tour-krasnodar'
const numbers = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const krasnodar = (x: Partial<Flight>) => loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: [], ...x })
const sizes = [undefined, 1, 3] as const
const [WEST, EAST] = ['05 gauche', '05 droite'] as const
const runwayFrom = { north: WEST, west: WEST, south: EAST, east: EAST }

describe('Krasnodar, with two runways side by side', () => {
  it('takes off from the one beside the parkings, and the way in gives the one to land on', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const out = newFlight(ID, numbers(seed), { start: 'parking', from: 'any', traffic: 'any' })
      expect([out.runway, out.gate!.name]).toEqual([EAST, 'East'])
      const s = newFlight(ID, numbers(seed), { start: 'arrival', from: 'any', traffic: 'any' })
      expect(s.runway).toBe(runwayFrom[s.from])
      expect([s.gate!.name, s.downwindGate!.name]).toEqual(s.runway === WEST ? ['West', 'West'] : ['South', 'South'])
      // The wind never asks for the runways 23.
      for (const x of [s, out]) expect(Math.abs(onAxis({ x: 0, y: 0, deg: x.world.runway.deg }, { x: Math.sin((x.wind.fromDeg * Math.PI) / 180), y: Math.cos((x.wind.fromDeg * Math.PI) / 180) }).along)).toBeGreaterThan(0.6)
      expect(s.wind.fromDeg).toBeLessThan(110)
    }
  })

  it('has them 2 km from each other, one circuit on each side, and none between them', () => {
    const [west, east] = [krasnodar({ from: 'west' }), krasnodar({ from: 'south' })]
    expect([west.parallel!.runway, east.parallel!.runway]).toEqual([EAST, WEST])
    expect([west.otherRunway, east.otherRunway]).toEqual(['23 droite', '23 gauche'])
    expect(Math.abs(onAxis(east.world.runway, west.world.runway).right)).toBeGreaterThan(1800)
    expect([west.runwayLengthM, east.runwayLengthM].map((x) => Math.round(x / 100))).toEqual([22, 30])
    expect([west.circuitSign, east.circuitSign]).toEqual([-1, 1])
    for (const s of [west, east]) for (const p of circuitCorners(s)) expect(onAxis(s.world.runway, p).right * s.circuitSign).toBeGreaterThan(-1)
  })

  it('hears another aircraft take one for the other, never the end that nobody uses, and the tower puts it right', () => {
    const [west, east] = (['west', 'south'] as const).map((from) => legs(krasnodar({ from, first: 'Ninja', waits: true, firstSlips: { downwind: 'readBack', base: 'wrongRunway' } })))
    expect(west!.base.map((x) => x.text).slice(0, 3)).toEqual(['Pashkovsky, Ninja, base main droite piste 05 droite.', 'Négatif, Ninja, piste 05 gauche.', 'Correction, Ninja, base main gauche piste 05 gauche.'])
    expect(east!.base.map((x) => x.text).slice(0, 3)).toEqual(['Pashkovsky, Ninja, base main gauche piste 05 gauche.', 'Négatif, Ninja, piste 05 droite.', 'Correction, Ninja, base main droite piste 05 droite.'])
    expect(east!.downwind.map((x) => x.text)).toContain('Négatif, Ninja, piste 05 droite.')
    for (const s of [west, east]) expect(Object.values(s!).flat().map((x) => x.text).join()).not.toContain('23')
  })

  it('has one parking, between them, whichever is in use', () => {
    const [west, east] = [krasnodar({ from: 'west' }), krasnodar({ from: 'south' })]
    const [a, b] = [places(west).parking, places(east).parking]
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1)
    expect(onAxis(west.world.runway, a).right).toBeGreaterThan(0)
    expect(onAxis(east.world.runway, a).right).toBeLessThan(0)
  })

  it('draws the same airfield whichever is in use: the picture does not tell', () => {
    const [west, east] = [krasnodar({ from: 'west' }), krasnodar({ from: 'south' })]
    expect(stripsOf(west).map((x) => x.runway)).toEqual(stripsOf(east).map((x) => x.runway))
    const rounded = (s: Scenario) => taxiwaysOf(s)!.lines.map((line) => line.map((p) => [Math.round(p.x) || 0, Math.round(p.y) || 0]))
    expect(rounded(west)).toEqual(rounded(east))
  })

  it('takes neither the name of the other one, nor the number alone', () => {
    for (const from of ['west', 'south'] as const) {
      const s = krasnodar({ from })
      const other = s.parallel!.runway
      const line = s.texts.steps['final']!.radio!.findLast((x) => x.who === 'pilot')!
      if (line.who !== 'pilot') throw new Error('not a line of the pilot')
      const said = (runway: string) => live.sentences(s, line).find((x) => x.text === `Piste ${runway}, j'atterris, Archer.`)
      expect(said(s.runway)).toBeDefined()
      expect(said(s.runway)!.problems).toBeUndefined()
      expect(said(other)!.problems!.whys.join()).toMatch(/^C'est l'autre piste/)
      expect(said('05')!.problems!.whys.join()).toMatch(/^Il manque «\s?gauche/)
    }
  })

  it('says its name in full: « zéro cinq gauche »', () => {
    const spoken = everyFlight(ID).filter((s) => s.aircraft.id === 'a10c').flatMap(allSpokenLines).map((x) => x.spoken)
    for (const name of ['zéro cinq gauche', 'zéro cinq droite']) expect(spoken.some((x) => x.includes(name)), name).toBe(true)
    // No name of a runway is left in figures, and the number alone is a mistake that the pilot may hear.
    expect(spoken.filter((x) => /\b(05|23)\b/.test(x))).toEqual([])
    expect(spoken.some((x) => /zéro cinq[.,]/.test(x))).toBe(true)
  })

  it('is the only airfield with two runways: elsewhere nothing changes', () => {
    for (const x of Object.values(airfields)) expect(Boolean(x.parallelRunway), x.id).toBe(x.id === 'krasnodar')
    for (const id of Object.keys(exercises).filter((x) => x !== ID)) {
      const s = loadScenario(id)
      expect([s.parallel, s.apronAt, s.texts.parallel], id).toEqual([undefined, undefined, undefined])
      expect(stripsOf(s)).toHaveLength(1)
    }
    expect(exerciseFor('arrival', true, false, 'leader', 'krasnodar')).toBe(ID)
    expect(exerciseFor('arrival', true)).toBe('tour-de-piste')
  })
})

/** On the ground, nobody goes over the runway beside, and in the air nobody flies over the line of it below the circuit. */
function apart(s: Scenario) {
  const { world: { runway }, runwayLengthM } = s.parallel!
  const side = Math.sign(onAxis(runway, s.world.runway).right)
  return (f: FlightState) => {
    const at = onAxis(runway, f)
    if (f.onGround || (at.along > 0 && at.along < runwayLengthM && f.altitudeFt < 1000)) expect(at.right * side).toBeGreaterThan(100)
  }
}
const cases = [
  ...sizes.map((wingmen) => ({ start: 'parking' as const, gate: 'East', wingmen })),
  ...sizes.map((wingmen) => ({ start: 'parking' as const, gate: 'East', wingmen, first: 'Ninja' })),
  ...sizes.flatMap((wingmen) => directions.map((from) => ({ start: 'arrival' as const, from, wingmen }))),
  ...sizes.flatMap((wingmen) => (['west', 'south'] as const).map((from) => ({ start: 'arrival' as const, from, wingmen, first: 'Ninja', waits: true }))),
  ...([1, 3] as const).flatMap((wingmen) => (['west', 'south'] as const).map((from) => ({ start: 'arrival' as const, from, wingmen, first: 'Ninja', taken: true }))),
  // The other one makes this mistake each time that it can.
  ...towerSlipKinds.flatMap((kind) => {
    const first = { first: 'Ninja', firstSlips: Object.fromEntries(landerCalls.map((x) => [x, kind])) }
    return [{ start: 'parking' as const, gate: 'East', ...first }, ...(['west', 'south'] as const).map((from) => ({ start: 'arrival' as const, from, waits: true, ...first }))]
  }),
]
describe('a flight at Krasnodar', () => {
  it.each(cases)('goes to its end, on its own runway: %o', (flight) => {
    const s = krasnodar(flight)
    const rules = apart(s)
    let landed: Point | undefined
    let last: FlightState | undefined
    const end = flyCase(s, {}, ({ flight: f }) => {
      last = f
      rules(f)
      if (f.onGround) {
        if (flight.start === 'arrival') landed ??= { x: f.x, y: f.y }
        return
      }
      expect(warnings(f, s.world.performance)).toEqual([])
      if (inside(s.zone!.corners, f)) expect(f.altitudeFt).toBeLessThan(s.transitMaxFt! + 10)
    })
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    if (!landed) return
    const { along, right } = onAxis(s.world.runway, landed)
    expect(along).toBeGreaterThan(0)
    expect(along).toBeLessThan(s.runwayLengthM / 2)
    expect(Math.abs(right)).toBeLessThan(30)
    // To the parking, from both runways.
    const { parking } = places(s)
    expect(Math.hypot(last!.x - parking.x, last!.y - parking.y)).toBeLessThan(200)
  })

  it.each(cases.filter((x) => !('first' in x)))('step by step: %o', (flight) => {
    const s = krasnodar(flight)
    const rules = apart(s)
    expect(flyOn(s, steps.startSession(s), ({ flight: f }) => rules(f))).toMatchObject({ phase: 'finished', scores: [] })
  })
})
