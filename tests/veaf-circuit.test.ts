import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { directions } from '../src/exercise/arrival'
import { minutesAway, offeredAt } from '../src/exercise/direction'
import { lastTurnM } from '../src/exercise/events'
import { compose, rightMessage, sentences, speak, startLive } from '../src/exercise/live'
import { inCircuit, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messagePassed, startSession, tick, type Session } from '../src/exercise/session'
import { fromAxis, inside, turnTo } from '../src/sim/geo'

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
  const say = (...parts: string[]) => speak(s, x, x.lineIndex, compose(s, line, ['Kobuleti', 'Archer', 'un A-10 au sud', ...parts, "je rappelle à l'initial 07 pour un break main droite"]))
  it('are the distance at the speed of the moment', () => {
    expect(now).toBe(4)
    expect(rightMessage(s, line, 'break').text).toBe("Kobuleti, Archer, un A-10 au sud, à 4 minutes de vos installations, je rappelle à l'initial 07 pour un break main droite.")
  })
  it('may be left out, or be one minute off, but not more', () => {
    expect(say().faults).toEqual([])
    for (const n of [3, 4, 5]) expect(speak(s, x, x.lineIndex, { text: rightMessage(s, line, 'break').text.replace('4 minutes', `${n} minutes`) }).faults, String(n)).toEqual([])
    const wrong = sentences(s, line).find((y) => y.text.includes('à 7 minutes'))!
    expect(speak(s, x, x.lineIndex, wrong).faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining('Vous êtes à 4 minutes')])
  })
})

describe('the way to a break', () => {
  it.each(directions)('comes down in the zone, then at the initial point: from the %s', (from) => {
    for (const runway of ['07', '25']) {
      const s = flight(runway, 8, arriving(from))
      let wasIn = false
      let entryFt = 0
      const x = flyTo(s, (y) => {
        const { flight: f } = y
        // The zone has a ceiling: above it, the aircraft is not in it yet.
        const isIn = inside(s.zone!.corners, f) && f.altitudeFt < s.zone!.ceilingFt
        if (isIn && !wasIn) entryFt = f.altitudeFt
        wasIn = isIn
        return stepOf(s, y) === 'initial' && y.phase === 'decision'
      }, 'break')
      expect(entryFt, runway).toBeGreaterThan(1850)
      expect(entryFt, runway).toBeLessThan(2050)
      expect(Math.abs(x.flight.altitudeFt - 1500), runway).toBeLessThan(10)
    }
  })
})
