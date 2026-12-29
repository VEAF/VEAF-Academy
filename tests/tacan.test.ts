import { describe, expect, it } from 'vitest'
import { aircraft, exercises, lessons } from '../src/data'
import { withBases } from '../src/data/base'
import { dmeNm } from '../src/exercise/ils'
import { lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { startLive } from '../src/exercise/live'
import { circuitGivesRunway, reachable } from '../src/exercise/route'
import { exerciseFor, exerciseIds, loadScenario, newFlight } from '../src/exercise/scenario'
import { arcEnd, slantNm, tacanNeedles, tacanWay } from '../src/exercise/tacan'
import { drawnFor } from '../src/journal/format'
import { warnings, type FlightState } from '../src/sim/flight'
import { fromAxis, NM_TO_M, onAxis, project, turnTo } from '../src/sim/geo'
import { flyCase } from './fly'

const ID = 'approche-tacan'
/** `ifDme`: the intermediate fix of the charts, from the beacon of DCS. Kobuleti has no chart: the one of Batumi. `slopeDme`: where the last descent begins. */
const fields = {
  [ID]: { arcFt: 3500, ifDme: 11.6, slopeDme: 6.3 },
  'approche-tacan-batumi': { arcFt: 2000, ifDme: 11.9, slopeDme: 6.6 },
  'approche-tacan-kobuleti': { arcFt: 2000, ifDme: 11.9, slopeDme: 6.6 },
}
const ids = Object.keys(fields) as (keyof typeof fields)[]
const planes = Object.keys(aircraft)
const tacan = (plane: string, id: string = ID) => loadScenario(id, undefined, { start: 'arrival', weatherKnown: true, others: [], aircraft: plane })
const place = (f: FlightState, of = tacan('a10c')) => onAxis(of.world.runway, f)

describe('the approach by the TACAN', () => {
  it('is only flown when the pilot asks for it', () => {
    for (const start of ['parking', 'arrival'] as const) for (const controlled of [true, false]) for (const manned of [true, false]) for (const field of [undefined, 'kutaisi', 'batumi', 'kobuleti']) {
      expect(ids).not.toContain(exerciseFor(start, controlled, manned, 'leader', field))
    }
    expect(exerciseIds.filter((id) => loadScenario(id).tacan)).toEqual(ids)
  })
  it('is the same flight again from its journal, and gives no secret of the runway', () => {
    for (const id of ids) {
      const s = newFlight(id, () => 0.5)
      const { exercise, conditions, flight } = drawnFor(s)
      expect(loadScenario(exercise, conditions, flight).tacan).toEqual(s.tacan)
      expect(circuitGivesRunway(s, { ...startLive(s) })).toBe(false)
    }
  })
  it('has the same shape everywhere: from the north, the beacon on the left', () => {
    for (const id of ids) expect(tacan('a10c', id).tacan).toMatchObject({ turn: 'left', side: 'left' })
    expect(ids.map((id) => tacan('a10c', id).interpolate('{channel} {ident}, {iafRadial}, {course}, {slopeDme}, {gearDme}, {callDme}'))).toEqual([
      '44X KTS, 298, 073, 6,3, 6,8, 5,6', '16X BTM, 349, 124, 6,6, 6,7, 5,5', '67X KBL, 294, 070, 6,6, 6,8, 5,6',
    ])
  })

  // A pilot who answers at once, then slower ones.
  it.each(ids.flatMap((id) => planes.flatMap((plane) => [0, 5, 10].map((lateS) => [id, plane, lateS] as const))))('is flown to the parking: %s in the %s, %i seconds late', (id, plane, lateS) => {
    const s = tacan(plane, id)
    const { arcFt, ifDme, slopeDme } = fields[id]
    const seen: string[] = []
    let line: number | undefined
    let atCall: FlightState | undefined
    let arcSince: number | undefined
    let minutes = 0
    const end = flyCase(s, {}, ({ flight: f, route, orders, log }) => {
      const step = s.exercise.steps[route.at(-1)!]!.id
      if (seen.at(-1) !== step) seen.push(step)
      if (f.onGround) return
      const { along, right } = place(f, s)
      const dme = dmeNm(s, f)
      expect(warnings(f, s.world.performance)).toEqual([])
      if (orders.lateral.mode === 'orbit') {
        arcSince ??= f.t
        // The turn onto the arc takes less than a minute.
        if (f.t - arcSince > 45) {
          expect(Math.abs(dme - 14)).toBeLessThan(0.2)
          expect(turnTo(f.headingDeg, tacanNeedles(s, f).bearingDeg!)).toBeLessThan(-80)
          expect(turnTo(f.headingDeg, tacanNeedles(s, f).bearingDeg!)).toBeGreaterThan(-100)
          minutes = (f.t - arcSince) / 60
        }
        expect(f.speedKt).toBeLessThan(251)
        // Nobody begins without the clearance.
        expect(log.some((x) => x.who === 'tower' && x.text.includes('autorisé approche TACAN'))).toBe(true)
      }
      if (line === undefined && Math.abs(right) < 100 && Math.abs(turnTo(f.headingDeg, s.world.runway.deg)) < 5) line = dme
      // Never through the line.
      expect(right).toBeLessThan(100)
      // On its level until the place of the descent. It levels off within a few feet.
      if (step !== 'descent' && !seen.includes('descent') && !seen.includes('final-descent')) expect(Math.abs(f.altitudeFt - arcFt)).toBeLessThan(5)
      if (dme > slopeDme + 0.2) expect(f.altitudeFt).toBeGreaterThan(1960)
      if (along > -5 * NM_TO_M) atCall ??= f
    }, { all: lateS })
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    expect(seen.toSorted()).toEqual(reachable(s).toSorted())
    expect(minutes).toBeGreaterThan(2)
    expect(line).toBeGreaterThan(ifDme)
    expect(atCall!.gearDown).toBe(true)
  })
  it('stops without a clearance, at the beginning of the arc', () => {
    const end = flyCase(tacan('f16c'), {}, undefined, { iaf: 400 })
    expect(end.phase).toBe('stopped')
    expect(end.faults[0]).toMatchObject({ kind: 'late' })
  })
  it('stays far from the summits, over the sea', () => {
    for (const id of ids.slice(1)) for (const plane of planes) {
      const s = tacan(plane, id)
      const [a, b] = s.airfield.runway.value.ends
      const tops = s.map.summits!.map((p) => ({ ft: p.ft, ...project(p.lat, p.lon, (a!.lat + b!.lat) / 2, (a!.lon + b!.lon) / 2) }))
      let near = Infinity
      flyCase(s, {}, ({ flight: f }) => {
        if (f.onGround || place(f, s).along > 0) return
        for (const top of tops) if (top.ft > f.altitudeFt - 1000) near = Math.min(near, Math.hypot(top.x - f.x, top.y - f.y) / NM_TO_M)
      })
      expect(near).toBeGreaterThan(2.5)
    }
  })
})

describe('the dial of the TACAN', () => {
  const s = tacan('a10c')
  const { beacon } = s.tacan!
  const start = startLive(s).flight
  it('counts the miles to the beacon, which is after the threshold, and never to zero above it', () => {
    const threshold = { ...start, ...s.world.runway, altitudeFt: s.world.elevationFt }
    expect(dmeNm(s, threshold)).toBeCloseTo(0.57, 1)
    expect(slantNm(beacon, beacon, 6076)).toBeCloseTo(1, 2)
  })
  it('points to the beacon, and shows the side of the course', () => {
    const at = (radial: number) => tacanNeedles(s, { ...start, ...fromAxis({ ...beacon, deg: radial + 7 }, 10 * NM_TO_M, 0) })
    expect(at(253).course).toBeCloseTo(0)
    // North of it, an aircraft that comes has the line on its right.
    expect(at(258).course).toBeCloseTo(0.5)
    expect(at(248).course).toBeCloseTo(-0.5)
    expect(at(298).course).toBe(1)
    expect(at(298).bearingDeg).toBeCloseTo(125)
    expect(tacanNeedles(s, { ...start, onGround: true })).toEqual({})
  })
  it('drifts a little near the runway: the beacon is beside it', () => {
    const at = (nm: number) => Math.abs(tacanNeedles(s, { ...start, ...fromAxis(s.world.runway, -nm * NM_TO_M, 0) }).course!)
    expect(at(6)).toBeLessThan(0.15)
    expect(at(1)).toBeGreaterThan(at(6))
    expect(at(1)).toBeLessThan(0.4)
  })
})

it('the chart has the whole way: to the arc, around the beacon, then the runway', () => {
  for (const id of ids) {
    const s = tacan('a10c', id)
    const way = tacanWay(s)
    const miles = way.map((p) => Math.hypot(p.x - s.tacan!.beacon.x, p.y - s.tacan!.beacon.y) / NM_TO_M)
    expect(miles[0]).toBeCloseTo(17)
    for (const x of miles.slice(1, -1)) expect(x).toBeCloseTo(14)
    expect(way.at(-2)).toEqual(arcEnd(s))
    expect(way.at(-1)).toEqual(s.world.runway)
  }
})

describe('a base of a base', () => {
  const step = (id: string, x = {}) => ({ id, options: [], ...x })
  const files = { a: { steps: [step('one', { next: 'two' }), step('two')], kept: 1 }, b: { base: 'a', steps: [{ id: 'one', next: 'three' }, { id: 'two', gone: true }, step('three')] }, c: { base: 'b', steps: [{ id: 'three', chart: true }], kept: 2 } }
  it('gives its steps on, without the ones that are gone', () => {
    expect(withBases(files)).toMatchObject({ b: { kept: 1 }, c: { kept: 2, steps: [step('one', { next: 'three' }), step('three', { chart: true })] } })
  })
  it('leaves nothing of the guidance of the ILS in the approach by the TACAN', () => {
    for (const id of ids) {
      expect(exercises[id]!.ils).toBeUndefined()
      expect(JSON.stringify(loadScenario(id).rawTexts)).not.toMatch(/localizer|établi|cap \{vector|ILS sur/)
    }
  })
})

describe('its lesson', () => {
  const lesson = lessons[ID]!
  it.each(planes)('goes to its end in the %s', (plane) => {
    const { scenario: s } = lessonSeen(lesson, tacan(plane), true)
    expect(s.exercise.id).toBe(ID)
    expect(lessonFilm(lesson, s).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  })
  it('has its cards at the other airfields, as an example', () => {
    for (const id of ids.slice(1)) expect(lessonSeen(lesson, tacan('a10c', id), true)).toMatchObject({ scenario: { exercise: { id: ID } } })
  })
})
