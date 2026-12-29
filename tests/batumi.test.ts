import { describe, expect, it } from 'vitest'
import { exercises, lessons } from '../src/data'
import { lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { circuitCorners, flyOn } from '../src/exercise/reference'
import { directions } from '../src/exercise/arrival'
import * as live from '../src/exercise/live'
import * as steps from '../src/exercise/session'
import { exerciseFor, exerciseIds, loadScenario, newFlight, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import { choicesOf, scenarioAt, scenarioOfStep } from '../src/exercise/route'
import { cosDeg, inside, NM_TO_M, onAxis, project, type Point } from '../src/sim/geo'
import { warnings, type FlightState } from '../src/sim/flight'
import { flyCase } from './fly'

const numbers = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
/**
 * The exercise of before: out in 31, in by 13, whatever the wind. Nobody may choose it any more, but the journals of its flights are
 * flown again with it. The flights of today are in `batumi-both.test.ts`.
 */
const batumi = (x: Partial<Flight>) => loadScenario('tour-batumi', undefined, { start: 'arrival', weatherKnown: true, others: [], ...x })
const sizes = [undefined, 1, 3] as const
const winds = [{ fromDeg: 120, kt: 5 }, { fromDeg: 300, kt: 5 }]

describe('Batumi as before, where the wind did not give the runway', () => {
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
    for (const { id, runwayUse } of Object.values(exercises)) expect(Boolean(runwayUse), id).toBe(id === 'tour-batumi')
    expect(loadScenario('tour-de-piste').interpolate('{runwayWhy}')).toBe('face au vent')
    expect(batumi({}).interpolate('{runwayWhy}')).toBe('pour arriver par la mer')
    expect(batumi({ start: 'parking' }).interpolate('{runwayWhy}')).toBe('pour décoller vers la mer')
  })

  it('is not on the home page any more: another exercise took its place', () => {
    expect(exerciseIds).not.toContain('tour-batumi')
    for (const start of ['parking', 'arrival'] as const) {
      expect(exerciseFor(start, true)).toBe('tour-de-piste')
      expect(exerciseFor(start, true, false, 'leader', 'batumi')).toBe('tour-batumi-deux-sens')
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

  it('takes « train sorti, verrouillé » on the way in, like the other airfields', () => {
    const s = batumi({})
    for (const step of ['base', 'final']) {
      const said = s.texts.steps[step]!.radio!.find((x) => x.who === 'pilot')!
      expect('also' in said && said.also?.some((x) => x.includes('train sorti, verrouillé')), step).toBe(true)
    }
  })

  it('has the picture of its circuit on the side of the sea, for both runways', () => {
    for (const s of [batumi({}), batumi({ start: 'parking' })]) for (const p of circuitCorners(s)) expect(onAxis(s.world.runway, p).right * s.circuitSign).toBeGreaterThan(-1)
  })

  it('does not offer a circuit, nor speaks of one', () => {
    const asked = (exercise: string) => {
      const s = loadScenario(exercise)
      return s.texts.steps.contact!.radio!.flatMap((x) => (x.who === 'pilot' ? choicesOf(x) : [])).map((x) => x.intent).filter((x) => x.endsWith('circuit'))
    }
    expect(asked('tour-de-piste')).toEqual(['taxi:circuit', 'circuit'])
    expect(asked('tour-batumi')).toEqual([])
    const said = (exercise: string) => {
      const s = loadScenario(exercise)
      return s.interpolate(JSON.stringify(s.texts.steps.contact!.radio!.map((x) => (x.who === 'pilot' ? [x.cue, x.elements] : []))))
    }
    expect(said('tour-de-piste')).toContain('Pour un tour de piste, dites-le')
    for (const word of ['tour de piste', '[circuit']) expect(said('tour-batumi')).not.toContain(word)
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

/** Everything that must be true at each moment of a flight in the air, whatever its runway. */
function airborneRules(s: Scenario) {
  const [a, b] = s.airfield.runway.value.ends
  const summits = s.map.summits!.map((p) => ({ ft: p.ft, ...project(p.lat, p.lon, (a!.lat + b!.lat) / 2, (a!.lon + b!.lon) / 2) }))
  let last: FlightState | undefined
  return (f: FlightState) => {
    // Nobody jumps when the runway changes.
    if (last) expect(Math.hypot(f.x - last.x, f.y - last.y)).toBeLessThan(30)
    last = f
    if (f.onGround) return
    expect(warnings(f, s.world.performance)).toEqual([])
    for (const p of summits) if (Math.hypot(p.x - f.x, p.y - f.y) < NM_TO_M) expect(f.altitudeFt - p.ft).toBeGreaterThan(CLEAR_FT)
  }
}
const runwaysIn = (log: readonly { text: string }[]) => [...new Set(log.flatMap((x) => x.text.match(/(?<=piste )\d\d/g) ?? []))]
const there = winds.flatMap((wind) => sizes.flatMap((wingmen) => ['North', 'South'].map((gate) => ({ start: 'parking' as const, gate, wingmen, wind }))))

describe('a flight that takes off in 31 and comes back to land in 13', () => {
  it('is one flight: same weather, same names, same aircraft, and a scenario for each runway', () => {
    const s = batumi({ ...there[0]!, wingmen: 1, callsign: { name: 'Ninja' }, qnhHpa: 1009 })
    const landing = s.landing!
    expect(landing.landing).toBeUndefined()
    for (const key of ['wind', 'qnhHpa', 'callsign', 'aircraft', 'wingmen', 'airfield', 'exercise'] as const) expect(landing[key], key).toEqual(s[key])
    const at = (x: string) => s.exercise.steps.findIndex(({ id }) => id === x)
    const route = ['to-exit', 'come-back', 'arrival'].map(at)
    expect(route.map((_, i) => scenarioAt(s, route, i).runway)).toEqual(['31', '13', '13'])
    // Given to somebody who already has the second one, it stays there.
    expect(scenarioAt(landing, route.slice(0, 1))).toBe(landing)
    expect([scenarioOfStep(s, route, at('to-exit')).runway, scenarioOfStep(s, route, at('arrival')).runway, scenarioOfStep(s, route, at('taxi')).runway]).toEqual(['31', '13', '31'])
  })

  it('exists only where the two runways are not the same, for who takes off', () => {
    expect(batumi({}).landing).toBeUndefined()
    for (const id of ['tour-de-piste', 'auto-information', 'tour-kobuleti']) expect(loadScenario(id).landing, id).toBeUndefined()
  })

  it.each(there)('in real time: %o', (flight) => {
    const s = batumi(flight)
    const rules = airborneRules(s)
    const out = live.flyLiveOn(s, live.startLive(s), ({ flight: f }) => rules(f))
    expect(out.phase).toBe('finished')
    expect(runwaysIn(out.log)).toEqual(['31'])
    const back = live.comeBack(s, out)
    expect(back).toMatchObject({ phase: 'flying', flight: out.flight })
    let landed: FlightState | undefined
    const end = live.flyLiveOn(s, back, ({ flight: f }) => {
      rules(f)
      if (f.onGround) landed ??= f
    })
    expect(end).toMatchObject({ phase: 'finished', faults: [] })
    expect(runwaysIn(end.log.slice(out.log.length))).toEqual(['13'])
    // The tower always gives the number, and the pilot repeats it.
    for (const who of ['tower', 'pilot']) expect(end.log.some((x) => x.who === who && /numéro 1\b/i.test(x.text)), who).toBe(true)
    const { along } = onAxis(s.landing!.world.runway, landed!)
    expect(along).toBeGreaterThan(0)
    expect(along).toBeLessThan(s.runwayLengthM / 2)
    for (const x of end.wing) expect(x.flight.onGround).toBe(true)
  })

  it.each(there)('step by step: %o', (flight) => {
    const s = batumi(flight)
    const rules = airborneRules(s)
    const out = flyOn(s, steps.startSession(s), ({ flight: f }) => rules(f))
    const end = flyOn(s, steps.comeBack(s, out), ({ flight: f }) => rules(f))
    expect(end).toMatchObject({ phase: 'finished', scores: [] })
    expect(end.flight.onGround).toBe(true)
    expect(runwaysIn(out.log)).toEqual(['31'])
    expect(runwaysIn(end.log.slice(out.log.length))).toEqual(['13'])
  })
})

describe.each([['depart-batumi', 'parking'], ['arrivee-batumi', 'arrival']] as const)('the lesson %s', (id, start) => {
  const lesson = lessons[id]!
  const today = (x: Partial<Flight>) => loadScenario('tour-batumi-deux-sens', undefined, { start, weatherKnown: true, others: [], ...x })
  it('shows a runway into the wind', () => {
    const { scenario: s } = lessonSeen(lesson, today({}), false)
    expect(cosDeg(runwayDirections(s.airfield).find((x) => x.name === s.runway)!.deg - s.wind.fromDeg)).toBeGreaterThan(0.9)
    expect(s.runway).toBe(start === 'parking' ? '31' : '13')
  })
  it.each(['13', '31'].flatMap((runway) => directions.map((from) => ({ from, runway }))))('flies in the flight of the pilot: %o', ({ from, runway }) => {
    const wind = { fromDeg: runway === '13' ? 120 : 300, kt: 10 }
    const { scenario: s, example } = lessonSeen(lesson, today({ from, wind, callsign: { name: 'Ninja' } }), true)
    expect(example).toBeUndefined()
    expect(s).toMatchObject({ runway, wind })
    expect(lessonFilm(lesson, s).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  })
})
