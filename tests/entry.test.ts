import { describe, expect, it } from 'vitest'
import { directions } from '../src/exercise/arrival'
import { othersAt } from '../src/exercise/traffic'
import { lineNow, lineOver, rightMessage, silentS, speak, startLive, tickLive, whyOutside, type LiveSession } from '../src/exercise/live'
import { circuitCorners } from '../src/exercise/reference'
import { choicesOf } from '../src/exercise/route'
import { inCircuit, type Flight, type Scenario } from '../src/exercise/scenario'
import { inside, turnTo } from '../src/sim/geo'
import { scenarioOf } from './fly'

const AIRCRAFT = ['a10c', 'f14', 'f15e', 'f16c', 'fa18c', 'm2000c']
const arrival = (aircraft: string, exercise: string, runway: '07' | '25', flight: Partial<Flight>) => scenarioOf({ name: '', exercise, runway, flight: { start: 'arrival', ...flight } }, aircraft)
const stepOf = (s: Scenario, x: LiveSession) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const atPoint = (s: Scenario, x: LiveSession) => /to-point/.test(stepOf(s, x))

/**
 * Flies to the downwind leg without a break. The pilot calls the point `lateS` after the window opens, or when the aircraft
 * turns out of the zone, and answers each time after `answerS`.
 */
function flyIn(s: Scenario, lateS: number, answerS: number, visit: (x: LiveSession) => void): LiveSession {
  let x = startLive(s)
  let called = false
  while (x.phase === 'flying' && x.flight.t < 1500) {
    visit(x)
    if (stepOf(s, x) === 'abeam') return x
    const line = x.openSinceT === undefined || x.onAir ? undefined : lineNow(s, x)
    const first: boolean = atPoint(s, x) && !called
    if (x.onAir) x = x.flight.t - x.onAir.t >= silentS(x.onAir) ? lineOver(s, x) : tickLive(s, x)
    else if (line && x.flight.t - x.openSinceT! >= (first && whyOutside(s, x)?.why !== 'clearance' ? lateS : answerS)) {
      called ||= first
      x = speak(s, x, x.lineIndex, rightMessage(s, line, choicesOf(line).find((c) => c.intent === 'land')?.intent ?? x.intent))
    } else x = tickLive(s, x)
  }
  return x
}

const places = AIRCRAFT.flatMap((aircraft) => [
  ...(['07', '25'] as const).flatMap((runway) => directions.flatMap((from) => ([undefined, 1] as const).map((wingmen) => [aircraft, 'tour-de-piste', runway, { from, ...(wingmen && { wingmen }) }] as const))),
  ...directions.map((from) => [aircraft, 'tour-kobuleti', '07', { from }] as const),
])

describe('from the reporting point to the downwind leg', () => {
  it.each(places)('%s, %s, runway %s, %o: joins it where it begins, from outside, and flies all of it', (aircraft, exercise, runway, flight) => {
    // On time, and too late: after a turn out of the zone.
    for (const lateS of [0, 25, Infinity]) {
      const s = arrival(aircraft, exercise, runway, flight)
      const corner = inCircuit(s, circuitCorners(s)[1])
      const nearEnd = inCircuit(s, circuitCorners(s)[2]).along
      let joined: number | undefined
      let turned = false
      let opensT = 0
      let abeamT = 0
      flyIn(s, lateS, 3, (x) => {
        const { along, out } = inCircuit(s, x.flight)
        turned ||= whyOutside(s, x)?.why === 'clearance'
        if (joined === undefined && inside(s.zone!.corners, x.flight)) {
          expect(out < corner.out - 260 && along < corner.along && along > nearEnd, `inside the circuit: ${Math.round(along)}, ${Math.round(out)}`).toBe(false)
          if (Math.abs(out - corner.out) < 250 && Math.abs(turnTo(x.flight.headingDeg, s.world.runway.deg + 180)) < 12) joined = along
        }
        if (stepOf(s, x) === 'enter-downwind' && x.openSinceT !== undefined) opensT ||= x.flight.t
        if (opensT && along > 0) abeamT = x.flight.t
      })
      // The corner of the drawing: the crosswind leg meets the downwind leg there.
      expect(joined, `${lateS} s`).toBeGreaterThan(corner.along)
      // Some points are straight before the downwind leg, further than its beginning.
      expect(joined, `${lateS} s`).toBeLessThan(Math.max(corner.along + 1500, inCircuit(s, s.downwindGate!).along))
      expect(abeamT - opensT).toBeGreaterThanOrEqual(18)
      // Only who is too late waits out of the zone.
      expect(turned, `${lateS} s`).toBe(lateS === Infinity)
    }
  })
})

describe('waiting out of the zone', () => {
  it.each(places)('%s, %s, runway %s, %o: never without a reason, for who calls and answers in time', (aircraft, exercise, runway, flight) => {
    // Even if the tower has to say it again: the pilot answers after that.
    const s = arrival(aircraft, exercise, runway, flight)
    const x = flyIn(s, 5, 14, (now) => expect(now.orders.lateral.mode).not.toBe('fullTurn'))
    expect(x.faults.filter((f) => f.kind !== 'late')).toEqual([])
    expect(stepOf(s, x)).toBe('abeam')
  })
  it('a silent pilot has more than 40 seconds before it, and it begins just before the point', () => {
    for (const aircraft of AIRCRAFT) for (const from of directions) {
      const s = arrival(aircraft, 'tour-de-piste', '25', { from })
      let opensT = 0
      let turnsT = 0
      flyIn(s, 999, 3, (x) => {
        if (atPoint(s, x) && x.openSinceT !== undefined) opensT ||= x.flight.t
        if (x.orders.lateral.mode !== 'fullTurn' || turnsT) return
        turnsT = x.flight.t
        const { x: px, y: py } = s.downwindGate!
        expect(Math.hypot(px - x.flight.x, py - x.flight.y) / 1852).toBeLessThan(1.3)
      })
      expect(turnsT - opensT, `${aircraft}, ${from}`).toBeGreaterThan(40)
    }
  })
  it('the tower asks for it when another aircraft is in the circuit, and the pilot sees it', () => {
    for (const exercise of ['tour-de-piste', 'tour-kobuleti']) for (const wingmen of [undefined, 1] as const) {
      const s = arrival('a10c', exercise, '07', { from: 'north', waits: true, ...(wingmen && { wingmen }) })
      let seen = 0
      let told: number | undefined
      const x = flyIn(s, 0, 3, (now) => {
        const why = whyOutside(s, now)?.why
        expect(why).not.toBe('clearance')
        const other = othersAt(s, now.flight.t, now.detours)[0]
        if (why === 'tower' && other) {
          seen++
          expect(other.callsign).not.toBe(s.callsign.short)
          expect(other.flight.onGround && told === undefined).toBe(false)
          expect(inside(s.zone!.corners, other.flight)).toBe(true)
          told ??= now.flight.t
        }
        // It stays there until the end of its flight, and never comes close to the flight that goes in.
        if (told !== undefined && now.flight.t < told + 240) {
          expect(other, `${exercise}, ${now.flight.t}`).toBeDefined()
          for (const { x: px, y, altitudeFt } of [now.flight, ...now.wing.map((w) => w.flight)]) {
            expect(Math.hypot(px - other!.flight.x, y - other!.flight.y) > 900 || Math.abs(altitudeFt - other!.flight.altitudeFt) >= 400).toBe(true)
          }
        }
      })
      // A flight that comes to land gets there later, by the point where the downwind leg begins: the other one may be out of the way.
      if (!wingmen) expect(seen).toBeGreaterThan(200)
      expect(stepOf(s, x)).toBe('abeam')
    }
  })
})
