import { describe, expect, it } from 'vitest'
import { airfields, lessons } from '../src/data'
import { lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { circuitCorners } from '../src/exercise/reference'
import { directions } from '../src/exercise/arrival'
import { exerciseFor, loadScenario, newFlight, runwayDirections, type Flight } from '../src/exercise/scenario'
import { choicesOf } from '../src/exercise/route'
import { cosDeg, inside, NM_TO_M, onAxis, project, type Point } from '../src/sim/geo'
import { warnings } from '../src/sim/flight'
import { flyCase } from './fly'

const numbers = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const batumi = (x: Partial<Flight>) => loadScenario('tour-batumi', undefined, { start: 'arrival', weatherKnown: true, others: [], ...x })
const sizes = [undefined, 1, 3] as const
const winds = [{ fromDeg: 120, kt: 5 }, { fromDeg: 300, kt: 5 }]

describe('Batumi, where the wind does not give the runway', () => {
  it('takes off in 31 and lands in 13, with any wind that the tower gives', () => {
    const tail = { parking: 0, arrival: 0 }
    for (const start of ['parking', 'arrival'] as const) for (let seed = 1; seed <= 60; seed++) {
      const s = newFlight('tour-batumi', numbers(seed), { start, from: 'any', traffic: 'any' })
      expect(s.runway).toBe(start === 'parking' ? '31' : '13')
      expect(s.wind.kt).toBeLessThanOrEqual(5)
      const { deg } = runwayDirections(s.airfield).find((x) => x.name === s.runway)!
      if (cosDeg(deg - s.wind.fromDeg) < 0) tail[start]++
    }
    expect(Math.min(tail.parking, tail.arrival)).toBeGreaterThan(10)
  })

  it('changes nothing for the other airfields, where the runway is into the wind', () => {
    for (const { id, runwayUse } of Object.values(airfields)) expect(Boolean(runwayUse), id).toBe(id === 'batumi')
    expect(loadScenario('tour-de-piste').interpolate('{runwayWhy}')).toBe('face au vent')
    expect(batumi({}).interpolate('{runwayWhy}')).toBe('pour arriver par la mer')
    expect(batumi({ start: 'parking' }).interpolate('{runwayWhy}')).toBe('pour décoller vers la mer')
  })

  it('is on the home page, and Kutaisi stays the first airfield with a tower', () => {
    for (const start of ['parking', 'arrival'] as const) {
      expect(exerciseFor(start, true)).toBe('tour-de-piste')
      expect(exerciseFor(start, true, false, 'leader', 'batumi')).toBe('tour-batumi')
    }
  })

  it('has its circuit over the sea only, and every landing goes to the point South', () => {
    for (const from of directions) for (const wingmen of sizes) {
      const s = batumi({ from, wingmen })
      expect(s.circuitSign).toBe(1)
      expect(s.downwindGate!.name).toBe('South')
      expect(s.gate!.name).toBe(from === 'north' || from === 'east' ? 'North' : 'South')
    }
    expect(batumi({ start: 'parking' }).circuitSign).toBe(-1)
  })

  it('has the picture of its circuit on the side of the sea, for both runways', () => {
    for (const s of [batumi({}), batumi({ start: 'parking' })]) for (const p of circuitCorners(s)) expect(onAxis(s.world.runway, p).right * s.circuitSign).toBeGreaterThan(-1)
  })

  it('does not offer a circuit yet, and says why', () => {
    const asked = (exercise: string) => {
      const s = loadScenario(exercise)
      return s.texts.steps.contact!.radio!.flatMap((x) => (x.who === 'pilot' ? choicesOf(x) : [])).map((x) => x.intent).filter((x) => x.endsWith('circuit'))
    }
    expect(asked('tour-de-piste')).toEqual(['taxi:circuit', 'circuit'])
    expect(asked('tour-batumi')).toEqual([])
    const all = JSON.stringify(batumi({ start: 'parking' }).texts.steps.contact)
    expect(all).toContain('ne propose pas encore ce tour de piste')
  })
})

/** Less than that above a summit, within a mile of it, and the flight is not a real one. */
const CLEAR_FT = 1000
const cases = [
  ...winds.flatMap((wind) => sizes.flatMap((wingmen) => ['North', 'South'].map((gate) => ({ start: 'parking' as const, gate, wingmen, wind })))),
  ...winds.flatMap((wind) => sizes.flatMap((wingmen) => directions.map((from) => ({ start: 'arrival' as const, from, wingmen, wind })))),
]
describe('a flight at Batumi', () => {
  it.each(cases)('goes to its end, away from the mountains: %o', (flight) => {
    const s = batumi(flight)
    const [a, b] = s.airfield.runway.value.ends
    const summits = s.map.summits!.map((p) => ({ ft: p.ft, ...project(p.lat, p.lon, (a!.lat + b!.lat) / 2, (a!.lon + b!.lon) / 2) }))
    let landed: Point | undefined
    const end = flyCase(s, {}, ({ flight: f }) => {
      if (f.onGround) {
        if (flight.start === 'arrival') landed ??= { x: f.x, y: f.y }
        return
      }
      expect(warnings(f, s.world.performance)).toEqual([])
      for (const p of summits) if (Math.hypot(p.x - f.x, p.y - f.y) < NM_TO_M) expect(f.altitudeFt - p.ft).toBeGreaterThan(CLEAR_FT)
      if (inside(s.zone!.corners, f)) expect(f.altitudeFt).toBeLessThan(s.transitMaxFt! + 10)
    })
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    if (!landed) return
    // On the first half of the runway, from the side of the sea.
    const { along } = onAxis(s.world.runway, landed)
    expect(along).toBeGreaterThan(0)
    expect(along).toBeLessThan(s.runwayLengthM / 2)
  })
})

describe.each([['depart-batumi', 'parking'], ['arrivee-batumi', 'arrival']] as const)('the lesson %s', (id, start) => {
  const lesson = lessons[id]!
  it('shows a runway with the wind behind', () => {
    const { scenario: s } = lessonSeen(lesson, batumi({ start }), false)
    expect(cosDeg(runwayDirections(s.airfield).find((x) => x.name === s.runway)!.deg - s.wind.fromDeg)).toBeLessThan(-0.9)
  })
  it.each(winds.flatMap((wind) => directions.map((from) => ({ from, wind }))))('flies in the flight of the pilot: %o', (x) => {
    const { scenario: s, example } = lessonSeen(lesson, batumi({ ...x, start, gate: x.from === 'south' ? 'South' : 'North', callsign: { name: 'Ninja' } }), true)
    expect(example).toBeUndefined()
    expect(s).toMatchObject({ runway: start === 'parking' ? '31' : '13', wind: x.wind })
    expect(lessonFilm(lesson, s).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  })
})
