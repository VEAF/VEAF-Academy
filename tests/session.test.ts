import { describe, expect, it } from 'vitest'
import { aircraft, airfields, exercises, exerciseTexts, maps } from '../src/data'
import type { Aircraft, Airfield, Exercise } from '../src/data/schema'
import { flyPerfectly } from '../src/exercise/reference'
import { stepAt } from '../src/exercise/route'
import { buildScenario, inCircuit, loadScenario, newFlight, type Scenario } from '../src/exercise/scenario'
import { cardOfStep } from '../src/exercise/lesson'
import {
  backToDecision, chooseAction, currentLine, leaveRadio, lineOfStep, messageMissed, messagePassed, shuffled, skipAhead, startSession, tick, type Session,
} from '../src/exercise/session'
import { heightFt, warnings, type Warning } from '../src/sim/flight'

const ID = 'tour-de-piste'
const s = loadScenario(ID)

function correctId(sc: Scenario, session: Session) {
  return sc.exercise.steps[session.stepIndex]!.options.find((o) => o.correct)!.id
}

/** The session at the decision of this step. */
function at(stepId: string, sc = s, says?: string): Session {
  const known = perfect.get(sc) ?? new Map<string | undefined, Map<string, Session>>()
  perfect.set(sc, known)
  // The same flight for every step: flown once.
  if (!known.has(says)) {
    const steps = new Map<string, Session>()
    flyPerfectly(sc, (session) => steps.set(stepAt(sc, session.route, session.stepIndex).id, session), says)
    known.set(says, steps)
  }
  return known.get(says)!.get(stepId)!
}
const perfect = new WeakMap<Scenario, Map<string | undefined, Map<string, Session>>>()

/** Flies a wrong option. Returns the session, and every warning seen on the way. */
function mistake(stepId: string, optionId: string, sc = s, says?: string) {
  const before = at(stepId, sc, says)
  let session = chooseAction(sc, before, optionId)
  const seen = new Set<Warning>()
  while (session.phase === 'consequence') {
    session = tick(sc, session)
    warnings(session.flight, sc.world.performance).forEach((w) => seen.add(w))
  }
  return { before, after: session, seen, where: inCircuit(sc, session.flight) }
}

describe('a perfect circuit', () => {
  it('goes from the parking to the parking', () => {
    const end = flyPerfectly(s)
    const start = startSession(s).flight
    expect(Math.hypot(end.flight.x - start.x, end.flight.y - start.y)).toBeLessThan(2)
    expect(end.phase).toBe('finished')
    expect(end.flight.onGround).toBe(true)
    expect(end.scores).toEqual([])
  })

  it('stays on its side of the runway, near 1000 ft above it, and never breaks a limit', () => {
    let session = skipAhead(s, startSession(s))
    let highest = 0
    let landedAt: number | undefined
    let flown = false
    while (session.phase !== 'finished') {
      if (session.phase === 'decision') session = chooseAction(s, session, correctId(s, session))
      else if (session.phase === 'radio') session = messagePassed(s, session)
      else if (session.phase === 'radioDone') session = leaveRadio(s, session)
      else session = tick(s, session)
      const f = session.flight
      expect(warnings(f, s.world.performance)).toEqual([])
      highest = Math.max(highest, f.altitudeFt)
      if (!f.onGround) flown = true
      if (!f.onGround) expect(inCircuit(s, f).out).toBeGreaterThan(-40)
      if (flown && f.onGround) landedAt ??= inCircuit(s, f).along
    }
    expect(highest).toBeLessThan(s.patternAltitudeFt + 30)
    expect(highest).toBeGreaterThan(s.patternAltitudeFt - 30)
    expect(landedAt).toBeGreaterThan(100)
    expect(landedAt).toBeLessThan(800)
  })

  it('flies a normal final: between 2.5 and 5 degrees', () => {
    const { flight } = at('landing')
    const toGo = 300 - inCircuit(s, flight).along
    const slope = (Math.atan2(heightFt(flight, s.world) * 0.3048, toGo) * 180) / Math.PI
    expect(slope).toBeGreaterThan(2.5)
    expect(slope).toBeLessThan(5)
  })
})

describe('mistakes', () => {
  it('flies every wrong option, explains it, and comes back to the same place', () => {
    const arrival = (waits: boolean) => loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: [], from: 'north', waits })
    const four = (x: { waits?: true; taken?: true; wingmen?: 1 } = {}) => loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: [], from: 'north', wingmen: 3, ...x })
    const flights = [[s, 'circuit'], [s, 'point'], [arrival(false), 'point'], [arrival(true), 'point'], [four(), 'break'], [four({ waits: true }), 'break'], [four({ taken: true }), 'break'], [four({ wingmen: 1 }), 'land'], [loadScenario(ID, undefined, { start: 'parking', weatherKnown: true, others: [], gate: 'OQIZO', wingmen: 3 }), 'point'], ...([0, 3] as const).map((wingmen) => [loadScenario(ID, undefined, { start: 'parking', weatherKnown: true, others: [], gate: 'OQIZO', wingmen, first: 'Bengal' }), 'point'] as const),
      // Back from a mission, alone and with wingmen.
      ...([0, 3] as const).map((wingmen) => [loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: [], from: 'west', wingmen, mission: true }), 'point'] as const),
      // Another aircraft takes off just before the pilot, or before they land.
      ...(['parking', 'arrival'] as const).map((start) => [loadScenario(ID, undefined, { start, weatherKnown: true, others: [], from: 'north', queue: { departs: { callsign: { short: 'Condor', spoken: 'Condor' }, aircraft: 'f16c' } } }), 'circuit'] as const)] as const
    const flown = flights.map(([sc, says]) => {
      const steps = new Set<string>()
      flyPerfectly(sc, (x) => steps.add(stepAt(sc, x.route, x.stepIndex).id), says)
      return steps
    })
    // The way to the AWACS is in real time only. Without a clearance only: here, the pilot always has it. Or in real time only, for who never says that they see the other aircraft.
    for (const step of s.exercise.steps.filter((x) => x.id !== 'tower-circuit-again' && !x.id.startsWith('handover') && !s.exercise.steps.some((y) => y.ifPassed === x.id))) {
      const [sc, says] = flights[flown.findIndex((x) => x.has(step.id))]!
      for (const option of step.options.filter((o) => !o.correct)) {
        const { before, after } = mistake(step.id, option.id, sc, says)
        expect(after.phase, `${step.id}/${option.id}`).toBe('correction')
        expect(after.flight, `${step.id}/${option.id}`).not.toEqual(before.flight)
        const back = backToDecision(after)
        expect(back.flight).toEqual(before.flight)
        expect(back.orders).toEqual(before.orders)
        expect(back.trail).toEqual(before.trail)
        expect(back.phase).toBe('decision')
        expect(back.scores).toEqual([{ step: back.route[back.stepIndex], lap: 1, actionErrors: 1, radioErrors: 0, missed: [] }])
      }
    }
  })

  // The texts claim these consequences: the flight model must really produce them.
  it('shows what the explanations say', () => {
    expect(Math.abs(mistake('holding-point', 'line-up').where.out)).toBeLessThan(10)
    expect(mistake('holding-point', 'take-off').after.flight.speedKt).toBeGreaterThan(20)
    expect(mistake('take-off', 'full-flaps').seen).toContain('flaps')
    expect(mistake('take-off', 'pull-early').after.flight.onGround).toBe(true)
    expect(mistake('crosswind', 'wrong-side').where.out).toBeLessThan(-500)
    expect(mistake('crosswind', 'level-off').after.flight.altitudeFt).toBeLessThan(s.patternAltitudeFt - 150)
    expect(mistake('downwind', 'keep-climbing').after.flight.altitudeFt).toBeGreaterThan(s.patternAltitudeFt + 250)
    expect(mistake('downwind', 'go-on').where.out).toBeGreaterThan(1852 * 1.2)
    expect(mistake('abeam', 'flaps-first').seen).toContain('flaps')
    expect(mistake('abeam', 'unchanged').after.flight.altitudeFt).toBeGreaterThan(s.patternAltitudeFt - 30)
    expect(mistake('final', 'late').where.out).toBeLessThan(-100)
    expect(mistake('final', 'too-fast').seen).toContain('flaps')
    expect(mistake('final', 'too-slow').seen).toContain('stall')
    expect(mistake('landing', 'pull-up').seen).toContain('stall')
    expect(mistake('landing', 'dive').after.flight.speedKt).toBeGreaterThan(75)
  })
})

describe('radio', () => {
  it('counts a missed message and keeps waiting for the same one', () => {
    let session = chooseAction(s, at('holding-point'), 'wait')
    expect(session.phase).toBe('radio')
    const line = currentLine(s, session)
    session = messageMissed(session)
    expect(currentLine(s, session)).toBe(line)
    expect(session.scores[0]!.radioErrors).toBe(1)
    expect(messagePassed(s, session).phase).toBe('radioDone')
  })
  it('remembers which messages of a step were wrong, for the card of each one in the report', () => {
    const calling = chooseAction(s, skipAhead(s, startSession(s)), 'call')
    const miss = (x: Session) => messageMissed(x, undefined, undefined, lineOfStep(s, x))
    const asking = messagePassed(s, miss(miss(calling)), null)
    const reading = messagePassed(s, asking)
    const titles = (x: Session) => x.scores[0]!.missed.map((nth) => {
      const { lesson, card } = cardOfStep(s, x.route, x.scores[0]!.step, nth)!
      return lesson.pauses[card!]!.title
    })
    expect(titles(asking)).toEqual(['Appeler la tour'])
    expect(titles(miss(asking))).toEqual(['Appeler la tour', 'Demander à rouler'])
    expect(titles(miss(reading))).toEqual(['Appeler la tour', 'Collationner'])
    expect(miss(reading).scores[0]!.radioErrors).toBe(3)
  })
  it('takes the first contact and the request to taxi in one message, or in two', () => {
    const calling = chooseAction(s, skipAhead(s, startSession(s)), 'call')
    const two = messagePassed(s, calling, null)
    expect(two.log.map((x) => x.text)).toEqual(['Kutaisi, Archer, bonjour.', 'Archer, Kutaisi, bonjour.'])
    const weather = 'Archer, piste en service 07, vent 070 degrés 8 nœuds, QNH 1013, roulez point d\'attente piste 07, rappelez prêt.'
    for (const told of [messagePassed(s, two), messagePassed(s, calling, 'taxi:circuit')]) {
      expect(told.log.at(-1)!.text).toBe(weather)
      const end = messagePassed(s, told)
      expect(end.phase).toBe('radioDone')
      expect(s.exercise.steps[leaveRadio(s, end).stepIndex]!.id).toBe('taxi')
    }
  })
  it('waits for the pilot to pass both messages of the downwind leg', () => {
    let session = skipAhead(s, chooseAction(s, at('downwind'), 'turn'))
    expect(session.lineIndex).toBe(0)
    session = messagePassed(s, session)
    expect(session.phase).toBe('radio')
    expect(session.lineIndex).toBe(2)
  })
  it('waits while the pilot looks for a sentence, however long: Kobuleti, two aircraft, by Black Sea, runway 07', () => {
    const windy = [0, 1, 2, 3, 4, 5].map((i) => newFlight('auto-information', () => (i + 0.5) / 6, { start: 'arrival', from: 'west', points: true, wingmen: 1, traffic: 'some' })).find((x) => x.runway === '07')!
    let asked = skipAhead(windy, startSession(windy))
    let messages = 0
    while (asked.phase !== 'finished') {
      if (asked.phase === 'decision') asked = skipAhead(windy, chooseAction(windy, asked, stepAt(windy, asked.route, asked.stepIndex).options.find((o) => o.correct)!.id))
      else if (asked.phase === 'radioDone') asked = skipAhead(windy, leaveRadio(windy, asked))
      else {
        messages++
        // Neither the aircraft, nor its wingman, nor the others, nor the time.
        for (let i = 0; i < 100; i++) expect(tick(windy, asked)).toBe(asked)
        asked = messagePassed(windy, asked)
      }
    }
    expect(messages).toBeGreaterThan(4)
  })
  it('flies while the messages are heard, on the same path, and waits at the next decision', () => {
    const calling = skipAhead(s, chooseAction(s, at('downwind'), 'turn'))
    let talking = calling
    for (let i = 0; i < 20; i++) talking = tick(s, talking, true)
    expect(talking.phase).toBe('radio')
    expect(talking.flight.t).toBeCloseTo(calling.flight.t + 2)
    for (let i = 0; i < 5000; i++) talking = tick(s, talking, true)
    // However long the message takes, the next step starts from the same place.
    expect(talking.flight).toEqual(at('abeam').flight)
  })
  it('stays where it is while the pilot talks on the ground', () => {
    const waiting = chooseAction(s, at('holding-point'), 'wait')
    expect(waiting.phase).toBe('radio')
    expect(tick(s, waiting)).toBe(waiting)
  })
  it('ignores a click that comes at the wrong time', () => {
    const session = at('take-off')
    expect(messagePassed(s, session)).toBe(session)
    expect(leaveRadio(s, session)).toBe(session)
    expect(backToDecision(session)).toBe(session)
  })
})

describe('other data, same code', () => {
  const build = (exercise: Exercise, plane: Aircraft, field: Airfield) =>
    buildScenario(exercise, exerciseTexts[ID]!, plane, field, maps[field.map]!)

  it('flies another airfield: Batumi, runway 13, circuit on the right', () => {
    const wind = { ...exercises[ID]!.wind!, value: { fromDeg: 130, kt: 8 } }
    const other = build({ ...exercises[ID]!, runway: '13', airfield: 'batumi', wind, arrival: undefined }, aircraft.a10c!, airfields.batumi!)
    expect(other.circuitSign).toBe(1)
    expect(other.interpolate('{side}')).toBe('droite')
    expect(flyPerfectly(other).phase).toBe('finished')
  })
  it('flies a slower aircraft with a fixed gear', () => {
    const base = structuredClone(aircraft.a10c!)
    base.gear.value = { type: 'fixed' }
    for (const phase of Object.values(base.phases)) {
      phase!.value.gearDown = true
      phase!.value.speedKt -= 20
    }
    const other = build(exercises[ID]!, base, airfields.kutaisi!)
    expect(at('downwind', other).flight.gearDown).toBe(true)
    expect(flyPerfectly(other).phase).toBe('finished')
  })
})

describe('shuffled', () => {
  it('keeps every item and repeats itself with the same seed', () => {
    const items = ['a', 'b', 'c', 'd']
    expect(shuffled(items, 7)).toEqual(shuffled(items, 7))
    expect([...shuffled(items, 7)].sort()).toEqual(items)
  })
  it('puts the first item everywhere', () => {
    const places = new Set(Array.from({ length: 60 }, (_, seed) => shuffled(['x', 'b', 'c', 'd'], seed).indexOf('x')))
    expect(places.size).toBe(4)
  })
})
