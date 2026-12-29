import { describe, expect, it } from 'vitest'
import { aircraft, lessons } from '../src/data'
import { lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { dmeNm, ilsNeedles, ilsSides } from '../src/exercise/ils'
import { startLive, type LiveSession } from '../src/exercise/live'
import { slopeHeightFt } from '../src/exercise/slope'
import { reachable } from '../src/exercise/route'
import { exerciseFor, exerciseIds, loadScenario, newFlight, phaseOf, type Scenario } from '../src/exercise/scenario'
import { drawnFor } from '../src/journal/format'
import { warnings, type FlightState } from '../src/sim/flight'
import { fromAxis, NM_TO_M, onAxis, project, turnTo } from '../src/sim/geo'
import { flyCase } from './fly'

const ID = 'approche-ils'
/** `slopeNm`: about where the slope begins, at the altitude of the exercise. `overKt`: what is left to lose at 5 NM, when it begins close to there. */
const fields = { [ID]: { slopeNm: 10.4, gearNm: 7, overKt: 5 }, 'approche-ils-batumi': { slopeNm: 6.2, gearNm: 6, overKt: 10 }, 'approche-ils-kobuleti': { slopeNm: 6.1, gearNm: 6, overKt: 10 } }
const ids = Object.keys(fields) as (keyof typeof fields)[]
const ils = (plane: string, ilsSide: (typeof ilsSides)[number], id: string = ID) => loadScenario(id, undefined, { start: 'arrival', weatherKnown: true, others: [], aircraft: plane, ilsSide })
const cases = Object.keys(aircraft).flatMap((plane) => ilsSides.map((side) => [plane, side] as const))
const place = (s: Scenario, f: FlightState) => ({ along: onAxis(s.world.runway, f).along / NM_TO_M, right: onAxis(s.world.runway, f).right })

describe('the approach by the ILS', () => {
  it('begins on both sides, and the heading goes towards the line', () => {
    const drawn = new Set<string>()
    for (let n = 0; n < 10; n++) drawn.add(newFlight(ID, () => n / 10).ils!.side)
    expect([...drawn].toSorted()).toEqual([...ilsSides])
    expect(ils('a10c', 'right').interpolate('{vector} {vectorSide}')).toBe('040 à gauche')
    expect(ils('a10c', 'left').interpolate('{vector} {vectorSide}')).toBe('100 à droite')
    expect(ids.slice(1).map((id) => ilsSides.map((side) => ils('a10c', side, id).interpolate('{runway}, {vector} {vectorSide}')))).toEqual([
      ['13, 150 à droite', '13, 090 à gauche'], ['07, 100 à droite', '07, 040 à gauche'],
    ])
  })
  it('is only flown when the pilot asks for it', () => {
    for (const start of ['parking', 'arrival'] as const) for (const controlled of [true, false]) for (const manned of [true, false]) for (const field of [undefined, 'kutaisi', 'batumi', 'kobuleti']) {
      expect(ids).not.toContain(exerciseFor(start, controlled, manned, 'leader', field))
    }
    expect(exerciseIds.filter((id) => loadScenario(id).ils)).toEqual(ids)
  })
  it('is the same flight again from its journal', () => {
    const s = ils('f16c', 'right')
    const { exercise, conditions, flight } = drawnFor(s)
    expect(loadScenario(exercise, conditions, flight).ils).toEqual(s.ils)
  })

  // A pilot who answers at once, then slower ones.
  it.each(ids.flatMap((id) => cases.flatMap(([plane, side]) => [0, 5, 10].map((lateS) => [id, plane, side, lateS] as const))))('is flown to the parking: %s in the %s, from the %s of the line, %i seconds late', (id, plane, side, lateS) => {
    const s = ils(plane, side, id)
    const { slopeNm, gearNm, overKt } = fields[id]
    const seen: string[] = []
    let onLine: number | undefined
    let gear: number | undefined
    let atCall: FlightState | undefined
    let last: FlightState | undefined
    const end = flyCase(s, {}, ({ flight: f, route, log }) => {
      const id = s.exercise.steps[route.at(-1)!]!.id
      if (seen.at(-1) !== id) seen.push(id)
      if (f.onGround) return
      const { along, right } = place(s, f)
      expect(warnings(f, s.world.performance)).toEqual([])
      if (onLine === undefined && Math.abs(right) < 100 && Math.abs(turnTo(f.headingDeg, s.world.runway.deg)) < 5) onLine = along
      // Nobody turns before the controller gives the heading.
      if (!log.some((x) => x.text.includes(`cap ${s.interpolate('{vector}')}`))) expect(Math.abs(turnTo(f.headingDeg, s.world.runway.deg))).toBeLessThan(3)
      if (f.gearDown) gear ??= along
      if (along > -5) atCall ??= f
      // It does not go through the line, and never climbs.
      if (onLine === undefined) expect(right * (side === 'left' ? -1 : 1)).toBeGreaterThan(-150)
      if (last) expect(f.altitudeFt).toBeLessThan(last.altitudeFt + 5)
      // The line is on the other side first. Then both needles stay near the centre, down to the last seconds.
      const needles = ilsNeedles(s, f)
      if (onLine === undefined && along < -20) expect(needles.localizer).toBe(side === 'left' ? 1 : -1)
      if (along < -slopeNm - 0.6) expect(needles.glide).toBeGreaterThan(0)
      if (along > -slopeNm + 1.4 && along < -1) for (const x of [needles.localizer!, needles.glide!]) expect(Math.abs(x)).toBeLessThan(0.25)
      last = f
    }, { all: lateS })
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    expect(seen).toEqual(reachable(s))
    // Before the slope.
    expect(onLine).toBeLessThan(-11)
    expect(onLine).toBeGreaterThan(-16)
    // On the slope, well after it begins, and everything is out for the call on the long final.
    expect(gear).toBeGreaterThan(-gearNm - 0.1)
    expect(gear).toBeLessThan(-gearNm + 0.5)
    expect(atCall!.gearDown).toBe(true)
    expect(atCall!.speedKt).toBeLessThan(phaseOf(s, 'final').speedKt + overKt)
  })
})

describe('the ground around the approach', () => {
  /** From a summit that is less than 1,000 ft below, the aircraft stays that far, until the end of the runway. */
  const NEAR_NM = 2.5
  it.each(ids.slice(1).flatMap((id) => cases.map(([plane, side]) => [id, plane, side] as const)))('stays far below: %s in the %s, from the %s of the line', (id, plane, side) => {
    const s = ils(plane, side, id)
    const [a, b] = s.airfield.runway.value.ends
    const tops = s.map.summits!.map((p) => ({ ft: p.ft, ...project(p.lat, p.lon, (a!.lat + b!.lat) / 2, (a!.lon + b!.lon) / 2) }))
    expect(tops.length).toBeGreaterThan(10)
    let near = Infinity
    flyCase(s, {}, ({ flight: f }) => {
      if (f.onGround || place(s, f).along > 0) return
      for (const top of tops) if (top.ft > f.altitudeFt - 1000) near = Math.min(near, Math.hypot(top.x - f.x, top.y - f.y) / NM_TO_M)
    })
    expect(near).toBeGreaterThan(NEAR_NM)
  })
})

describe('the call « établi »', () => {
  // The pilot may wait for the glide before the call: the aircraft does not wait for it.
  it.each(Object.keys(aircraft))('may come once on the glide, that the %s follows by itself', (plane) => {
    const s = ils(plane, 'left')
    const line = (x: LiveSession) => x.log.find((y) => y.who === 'pilot' && y.text.includes('établi ILS'))
    // The same flight tells how long this aircraft takes, from the line of the runway to a place on the slope.
    let from: number | undefined
    let to: number | undefined
    flyCase(s, {}, (x) => {
      from ??= line(x)?.t
      if (place(s, x.flight).along > -8.5) to ??= x.flight.t
    })
    let calledAt: number | undefined
    const end = flyCase(s, {}, (x) => {
      const { along } = place(s, x.flight)
      if (line(x)) calledAt ??= along
      if (!x.flight.onGround && along > -9 && along < -7.5) expect(Math.abs(ilsNeedles(s, x.flight).glide!)).toBeLessThan(0.25)
    }, { localizer: to! - from! })
    expect(calledAt).toBeGreaterThan(-9.5)
    expect(calledAt).toBeLessThan(-7)
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
  })
  it('is late after 7 NM', () => {
    const end = flyCase(ils('f16c', 'left'), {}, undefined, { localizer: 400 })
    expect(end.phase).not.toBe('finished')
    expect(end.faults[0]).toMatchObject({ kind: 'late' })
  })
})

describe('the dial of the ILS', () => {
  const s = ils('a10c', 'left')
  const { x, y } = fromAxis(s.world.runway, -5 * NM_TO_M, 0)
  const onSlope = s.world.elevationFt + slopeHeightFt(-5 * NM_TO_M)
  const at = (altitudeFt: number) => ilsNeedles(s, { ...startLive(s).flight, x, y, altitudeFt })
  it('has the glide in the centre, below a high aircraft and above a low one', () => {
    expect(at(onSlope).glide).toBeCloseTo(0)
    expect(at(onSlope + 200).glide).toBeLessThan(-0.3)
    expect(at(onSlope - 200).glide).toBeGreaterThan(0.3)
    expect(at(onSlope + 2000).glide).toBe(-1)
  })
  it('counts the miles to the threshold, and to the airfield without an ILS', () => {
    expect(dmeNm(s, { ...startLive(s).flight, x, y })).toBeCloseTo(5)
    const other = loadScenario('tour-kobuleti')
    expect(dmeNm(other, { ...startLive(other).flight, ...fromAxis(other.world.runway, other.runwayLengthM / 2, 3 * NM_TO_M) })).toBeCloseTo(3)
  })
  it('shows nothing on the ground', () => expect(ilsNeedles(s, { ...startLive(s).flight, x, y, onGround: true })).toEqual({}))
})

describe('its lesson', () => {
  const lesson = lessons[ID]!
  it.each(ids.flatMap((id) => cases.map(([plane, side]) => [id, plane, side] as const)))('goes to its end: %s in the %s, from the %s', (id, plane, side) => {
    const { scenario: s } = lessonSeen(lesson, ils(plane, side, id), true)
    expect([s.exercise.id, s.ils!.side]).toEqual([id, side])
    expect(lessonFilm(lesson, s).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  })
})
