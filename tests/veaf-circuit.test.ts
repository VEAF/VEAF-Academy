import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { baseIsOnTheWay, directions } from '../src/exercise/arrival'
import { minutesAway, offeredAt } from '../src/exercise/direction'
import { lastTurnM, reached } from '../src/exercise/events'
import { compose, rightMessage, sentences, speak, startLive } from '../src/exercise/live'
import { startOrders } from '../src/exercise/orders'
import { circuitCorners, circuitOutline, flyOn, flyPerfectly } from '../src/exercise/reference'
import { callsignOf, inCircuit, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messagePassed, startSession, tick, type Session } from '../src/exercise/session'
import { blocker } from '../src/exercise/spacing'
import { othersAt } from '../src/exercise/traffic'
import { fromAxis, inside, KT_TO_MS, turnTo, type Point } from '../src/sim/geo'

/** How the VEAF flies an A-10C: what does not come from the shape of the circuit itself. */
const ID = 'auto-information'
function flight(runway: string, kt: number, other: Flight | undefined, id = ID, offDeg = 0): Scenario {
  const { deg } = runwayDirections(loadScenario(id).airfield).find((x) => x.name === runway)!
  return loadScenario(id, { wind: { fromDeg: Math.round(deg + offDeg + 360) % 360, kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, other)
}
const arriving = (from: (typeof directions)[number]): Flight => ({ start: 'arrival', from, weatherKnown: true, others: [] })
const parked: Flight = { start: 'parking', weatherKnown: true, others: [] }
const stepOf = (s: Scenario, x: Pick<Session, 'route' | 'stepIndex'>) => s.exercise.steps[x.route[x.stepIndex]!]!.id
/** Flies without a mistake up to there. `way`: how the pilot joins the circuit. */
function flyTo(s: Scenario, like: (x: Session) => boolean, way?: string): Session {
  let x = startSession(s)
  while (!like(x)) {
    if (x.phase === 'decision') x = chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
    else if (x.phase === 'radio') x = messagePassed(s, x, stepOf(s, x) === 'arrival' ? way : undefined)
    else if (x.phase === 'radioDone') x = leaveRadio(s, x)
    else if (x.phase === 'finished') throw new Error('Never seen')
    else x = tick(s, x)
  }
  return x
}

describe('the downwind leg', () => {
  it.each([[ID, '07'], [ID, '25'], ['tour-de-piste', '07']])('is fast for as long as possible, and slow just before the base leg: %s, runway %s', (id, runway) => {
    for (const [kt, offDeg] of [[0, 0], [15, -40], [15, 40]] as const) {
      const s = flight(runway, kt, id === ID ? parked : undefined, id, offDeg)
      let slowsT = 0
      let abeamT = 0
      const x = flyTo(s, (y) => {
        if (stepOf(s, y) === 'abeam' && inCircuit(s, y.flight).along <= 0) abeamT ||= y.flight.t
        if (abeamT && y.flight.speedKt < 219) slowsT ||= y.flight.t
        return stepOf(s, y) === 'base' && y.phase === 'decision'
      })
      expect(slowsT - abeamT, `${kt} ${offDeg}`).toBeGreaterThan(10)
      expect(x.flight).toMatchObject({ speedKt: 180, gearDown: true })
      expect(x.flight.flapsDeg).toBeCloseTo(7, 1)
    }
  })
})

describe('the last turn', () => {
  it('begins where the chart says so, when it does', () => {
    const s = flight('07', 5, arriving('south'))
    expect(lastTurnM(s)).toBe(s.aircraft.breakTurn!.value.spacingM)
    const circuit = s.airfield.circuits['07']!
    const published: Scenario = { ...s, airfield: { ...s.airfield, circuits: { ...s.airfield.circuits, '07': { ...circuit, value: { ...circuit.value, turnM: 3000 } } } } }
    expect(lastTurnM(published)).toBe(3000)
  })
})

describe('the speed brakes', () => {
  it('are open on final only, and a pilot who forgets them is told', () => {
    const s = flight('07', 5, parked)
    const x = flyTo(s, (y) => stepOf(s, y) === 'final' && y.phase === 'decision')
    expect(x.flight.speedBrake).toBe(0)
    let right = chooseAction(s, x, s.exercise.steps.find((y) => y.id === 'final')!.options.find((o) => o.correct)!.id)
    for (let i = 0; i < 300 && right.phase === 'flying'; i++) right = tick(s, right)
    expect(right.flight.speedBrake).toBeCloseTo(0.4, 2)
    expect(chooseAction(s, x, 'no-brakes').scores).not.toEqual(x.scores)
  })
})

describe('above the airfield', () => {
  it.each(directions)('leaves it on the left of the pilot, half a kilometre away, whatever the runway: from the %s', (from) => {
    const ways = ['07', '25'].map((runway) => {
      // The same wind: the runway is the only difference.
      const s = flight(runway, 0, arriving(from))
      const field = fromAxis(s.world.runway, s.runwayLengthM / 2, 0)
      let least = { m: Infinity, off: 0 }
      flyTo(s, (y) => {
        const m = Math.hypot(field.x - y.flight.x, field.y - y.flight.y)
        if (m < least.m) least = { m, off: turnTo(y.flight.headingDeg, (Math.atan2(field.x - y.flight.x, field.y - y.flight.y) * 180) / Math.PI) }
        return m > least.m + 500
      }, 'overhead')
      expect(least.m).toBeGreaterThan(450)
      expect(least.m).toBeLessThan(550)
      expect(least.off).toBeLessThan(-80)
      expect(least.off).toBeGreaterThan(-100)
      return least.m
    })
    expect(ways[0]).toBeCloseTo(ways[1]!, 0)
  })
})

describe('the minutes to the airfield', () => {
  const s = flight('07', 8, arriving('south'))
  const x = startLive(s)
  const line = offeredAt(s, s.texts.steps.arrival!.radio![0] as PilotLine, x.flight)
  const now = minutesAway(s, startState(s))
  const say = (...parts: string[]) => speak(s, x, x.lineIndex, compose(s, line, ['Kobuleti', 'Archer', 'un A-10 au sud', ...parts, 'je rappelle en finale 07']))
  it('are the distance at the speed of the moment', () => {
    expect(now).toBe(3)
    expect(rightMessage(s, line, 'final').text).toBe('Kobuleti, Archer, un A-10 au sud, à 3 minutes de vos installations, je rappelle en finale 07.')
  })
  it('may be left out, or be one minute off, but not more', () => {
    expect(say().faults).toEqual([])
    for (const n of [2, 3, 4]) expect(speak(s, x, x.lineIndex, { text: rightMessage(s, line, 'final').text.replace('3 minutes', `${n} minutes`) }).faults, String(n)).toEqual([])
    // The list never offers it: a pilot who composed it for another moment.
    expect(sentences(s, line).some((y) => y.text.includes('à 6 minutes'))).toBe(false)
    const wrong = { text: rightMessage(s, line, 'final').text.replace('3 minutes', '6 minutes') }
    expect(speak(s, x, x.lineIndex, wrong).faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining('Vous êtes à 3 minutes')])
  })
})

describe('the way to a break', () => {
  it.each(directions)('comes down in the zone, then at the initial point: from the %s', (from) => {
    for (const runway of ['07', '25']) {
      const s = flight(runway, 8, { ...arriving(from), wingmen: 1 })
      let wasIn = false
      let entryFt = 0
      const x = flyTo(s, (y) => {
        const { flight: f } = y
        // The zone has a ceiling: above it, the aircraft is not in it yet.
        const isIn = inside(s.zone!.corners, f) && f.altitudeFt < s.zone!.ceilingFt
        if (isIn && !wasIn) entryFt = f.altitudeFt
        wasIn = isIn
        return stepOf(s, y) === 'lead-initial' && y.phase === 'decision'
      }, 'break')
      expect(entryFt, runway).toBeGreaterThan(1850)
      expect(entryFt, runway).toBeLessThan(2050)
      expect(Math.abs(x.flight.altitudeFt - 1500), runway).toBeLessThan(10)
    }
  })
})

/** From a place to a line, closed. */
function toLine(p: Point, line: Point[]): number {
  return Math.min(...line.map((b, i) => {
    const a = line.at(i - 1)!
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const share = Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx ** 2 + dy ** 2 || 1), 0), 1)
    return Math.hypot(p.x - a.x - share * dx, p.y - a.y - share * dy)
  }))
}

describe('the circuit on the map', () => {
  it.each([[ID, '07'], [ID, '25'], ['tour-de-piste', '07']])('is where everybody flies, but for the corners, after a take-off and after a touch: %s, runway %s', (id, runway) => {
    for (const [kt, offDeg] of [[0, 0], [15, 85], [15, -85], [15, 0]] as const) {
      const alone = flight(runway, kt, id === ID ? parked : undefined, id, offDeg)
      const s: Scenario = { ...alone, others: id === ID ? [{ callsign: callsignOf({ name: 'Ninja' }), plan: { does: 'laps', before: { call: 1, s: 30 } } }] : [] }
      const line = circuitOutline(circuitCorners(s))
      const corners = circuitCorners(s)
      const mine = flyPerfectly(alone).trail
      const theirs = s.others.length ? Array.from({ length: 700 }, (_, t) => othersAt(s, t)[0]!.flight) : []
      for (const p of [...mine.filter((p) => inCircuit(s, p).along > s.runwayLengthM || inCircuit(s, p).out > 1000), ...theirs]) {
        const { along, out } = inCircuit(s, p)
        // The turn begins before the corner, and ends after it.
        const turns = corners.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 2300)
        expect(toLine(p, line), `${kt} kt ${offDeg}: ${Math.round(along)} ${Math.round(out)}`).toBeLessThan(turns ? 800 : 260)
      }
    }
  })
  it('is a rectangle with corners a little round', () => {
    for (const [id, runway] of [[ID, '07'], [ID, '25'], ['tour-de-piste', '07']] as const) {
      const s = flight(runway, 5, id === ID ? parked : undefined, id)
      const line = circuitOutline(circuitCorners(s)).map((p) => inCircuit(s, p))
      const corners = circuitCorners(s).map((p) => inCircuit(s, p))
      // An arc of 500 m passes 207 m from the corner.
      for (const c of corners) expect(Math.min(...line.map((p) => Math.hypot(p.along - c.along, p.out - c.out)))).toBeCloseTo(500 * (Math.SQRT2 - 1), -1)
      const [least, most] = [Math.min(...line.map((p) => p.along)), Math.max(...line.map((p) => p.along))]
      expect([least, most]).toEqual([expect.closeTo(corners[3]!.along, 0), expect.closeTo(corners[0]!.along, 0)])
      // Only straight legs between the arcs: from one to the next, the longest pieces of the drawing.
      const pieces = line.map((p, i) => ({ a: line.at(i - 1)!, b: p })).filter(({ a, b }) => Math.hypot(a.along - b.along, a.out - b.out) > 500)
      expect(pieces).toHaveLength(4)
      for (const { a, b } of pieces) expect(Math.min(Math.abs(a.along - b.along), Math.abs(a.out - b.out))).toBeLessThan(1)
    }
  })
})

describe('the descent to the circuit', () => {
  it.each(directions)('ends just before the leg, and not sooner: from the %s', (from) => {
    for (const runway of ['07', '25']) for (const offDeg of [0, 85, -85]) for (const way of ['downwind', 'base', 'final']) {
      const s = flight(runway, 15, arriving(from), ID, offDeg)
      if (way === 'base' && !baseIsOnTheWay(s, startState(s))) continue
      const event = ({ downwind: 'downwindLevel', base: 'baseEntry', final: 'longFinal' } as const)[way]!
      const steps = { downwind: ['descend-downwind', 'abeam'], base: ['join-base', 'final'], final: ['join-final', 'direct-final'] }[way]!
      const film: { t: number; ft: number }[] = []
      let wasIn = false
      const x = flyTo(s, (y) => {
        const { flight: f } = y
        if (film.at(-1)?.t !== f.t) film.push({ t: f.t, ft: f.altitudeFt })
        const isIn = inside(s.zone!.corners, f) && f.altitudeFt < s.zone!.ceilingFt
        if (isIn && !wasIn) expect(f.altitudeFt, `${runway} ${way}`).toBeLessThan(2020)
        wasIn = isIn
        return steps.includes(stepOf(s, y)) && reached(s, f, y.orders, event)
      }, way)
      const about = `${runway} ${offDeg} ${way}`
      // Straight in, from the side of the final: no time to be there sooner, and the final is still above.
      if (way === 'final' && from === (runway === '07' ? 'west' : 'east')) {
        expect(x.flight.altitudeFt, about).toBeLessThan(1800)
        continue
      }
      const before = (sec: number) => film.findLast((y) => y.t <= x.flight.t - sec)!.ft
      expect(before(0), about).toBeLessThan(1030)
      expect(before(15), about).toBeGreaterThan(1300)
      expect(before(30), about).toBeGreaterThan(1800)
    }
  })
  it('begins at 3,000 ft for who has looked at the airfield, by the reporting points too', () => {
    for (const points of [false, true]) {
      const s = flight('07', 8, { ...arriving('south'), points })
      let begins = 0
      let x = startSession(s)
      while (stepOf(s, x) !== 'descend-downwind' || x.phase !== 'decision') {
        if (x.phase === 'decision') x = chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
        else if (x.phase === 'radio') x = messagePassed(s, x, ({ arrival: 'overhead', 'to-point': 'overhead', overhead: 'downwind' } as Record<string, string>)[stepOf(s, x)])
        else if (x.phase === 'radioDone') x = leaveRadio(s, x)
        else x = tick(s, x)
        begins = x.flight.altitudeFt
      }
      expect(begins, String(points)).toBeCloseTo(3000, -1)
    }
  })
})

describe('the bank', () => {
  it('is 45° in the fast turns of the circuit, and 30° at most in the slow ones', () => {
    const s = flight('07', 0, parked)
    const most: Record<string, number> = {}
    let before: Session | undefined
    flyOn(s, startSession(s), (x) => {
      const { flight: f } = x
      if (before && !f.onGround && f.t > before.flight.t) {
        const rate = (Math.abs(turnTo(before.flight.headingDeg, f.headingDeg)) * Math.PI) / 180 / (f.t - before.flight.t)
        const bank = (Math.atan((rate * f.speedKt * KT_TO_MS) / 9.81) * 180) / Math.PI
        const id = stepOf(s, x)
        most[id] = Math.max(most[id] ?? 0, bank)
      }
      before = x
    })
    expect(most.crosswind).toBeCloseTo(45, 0)
    // The arc to the downwind leg is planned a little wider than the tightest turn.
    expect(most.downwind).toBeGreaterThan(42)
    expect(most.downwind).toBeLessThan(45.5)
    for (const id of ['base', 'final']) expect(most[id], id).toBeCloseTo(30, 0)
  })
})

describe('a leg', () => {
  it('is taken from the turn to it, before the call', () => {
    const others = [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 60 } }]
    const s = flight('07', 5, { ...parked, others })
    const orders = startOrders(s)
    let turnedT = 0
    for (let t = 0; t < 120; t++) {
      const { flight: f } = othersAt(s, t)[0]!
      const off = Math.abs(turnTo(f.headingDeg, s.world.runway.deg + 180))
      if (f.altitudeFt > 900 && off > 10 && off < 80 && inCircuit(s, f).along < 0) {
        turnedT ||= t
        expect(blocker(s, 'runway', { ...startState(s), t }, orders)?.callsign, `t ${t}`).toBe('Ninja')
      }
    }
    expect(turnedT).toBeGreaterThan(0)
    expect(turnedT).toBeLessThan(60)
  })
})

it('brakes with the speed brakes wide open after the landing, with the tower too, and clears by an exit before the end', () => {
  const s = flight('07', 8, undefined, 'tour-de-piste')
  let x = startSession(s)
  const open = new Set<number>()
  while (x.phase !== 'finished') {
    if (x.phase === 'decision') x = chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
    else if (x.phase === 'radio') x = messagePassed(s, x)
    else if (x.phase === 'radioDone') x = leaveRadio(s, x)
    else x = tick(s, x)
    if (stepOf(s, x) !== 'landing' || !x.flight.onGround || x.orders.power !== 'brake') continue
    open.add(x.orders.speedBrake ?? 0)
    expect(inCircuit(s, x.flight).along).toBeLessThan(s.runwayLengthM - 500)
  }
  expect([...open]).toEqual([1])
})
