import { describe, expect, it } from 'vitest'
import { aircraft, lessons } from '../src/data'
import { lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { ilsSides } from '../src/exercise/ils'
import { reachable } from '../src/exercise/route'
import { exerciseFor, exerciseIds, ilsExercise, loadScenario, newFlight, type Scenario } from '../src/exercise/scenario'
import { drawnFor } from '../src/journal/format'
import { warnings, type FlightState } from '../src/sim/flight'
import { NM_TO_M, onAxis, turnTo } from '../src/sim/geo'
import { flyCase } from './fly'

const ID = 'approche-ils'
const ils = (plane: string, ilsSide: (typeof ilsSides)[number]) => loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: [], aircraft: plane, ilsSide })
const cases = Object.keys(aircraft).flatMap((plane) => ilsSides.map((side) => [plane, side] as const))
const place = (s: Scenario, f: FlightState) => ({ along: onAxis(s.world.runway, f).along / NM_TO_M, right: onAxis(s.world.runway, f).right })

describe('the approach by the ILS', () => {
  it('begins on both sides, and the heading goes towards the line', () => {
    const drawn = new Set<string>()
    for (let n = 0; n < 10; n++) drawn.add(newFlight(ID, () => n / 10).ils!.side)
    expect([...drawn].toSorted()).toEqual([...ilsSides])
    expect(ils('a10c', 'right').interpolate('{vector} {vectorSide}')).toBe('040 à gauche')
    expect(ils('a10c', 'left').interpolate('{vector} {vectorSide}')).toBe('100 à droite')
  })
  it('is only flown when the pilot asks for it', () => {
    expect(ilsExercise()).toBe(ID)
    for (const start of ['parking', 'arrival'] as const) for (const controlled of [true, false]) expect(exerciseFor(start, controlled)).not.toBe(ID)
    for (const id of exerciseIds.filter((x) => x !== ID)) expect(loadScenario(id).ils).toBeUndefined()
  })
  it('is the same flight again from its journal', () => {
    const s = ils('f16c', 'right')
    const { exercise, conditions, flight } = drawnFor(s)
    expect(loadScenario(exercise, conditions, flight).ils).toEqual(s.ils)
  })

  // A pilot who answers at once, then slower ones.
  it.each(cases.flatMap(([plane, side]) => [0, 5, 10].map((lateS) => [plane, side, lateS] as const)))('is flown to the parking in the %s, from the %s of the line, %i seconds late', (plane, side, lateS) => {
    const s = ils(plane, side)
    const seen: string[] = []
    let onLine: number | undefined
    let gear: number | undefined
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
      // It does not go through the line, and never climbs.
      if (onLine === undefined) expect(right * (side === 'left' ? -1 : 1)).toBeGreaterThan(-150)
      if (last) expect(f.altitudeFt).toBeLessThan(last.altitudeFt + 5)
      last = f
    }, { all: lateS })
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    expect(seen).toEqual(reachable(s))
    // Before the slope, which is met at about 10 NM.
    expect(onLine).toBeLessThan(-11)
    expect(onLine).toBeGreaterThan(-16)
    expect(gear).toBeGreaterThan(-12)
  })
})

describe('its lesson', () => {
  const lesson = lessons[ID]!
  it.each(cases)('goes to its end in the %s, from the %s', (plane, side) => {
    const { scenario: s } = lessonSeen(lesson, ils(plane, side), true)
    expect(s.ils!.side).toBe(side)
    expect(lessonFilm(lesson, s).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  })
})
