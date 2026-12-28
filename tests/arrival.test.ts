import { describe, expect, it } from 'vitest'
import { directions } from '../src/exercise/arrival'
import { anywhere, lineAt, offeredAt } from '../src/exercise/direction'
import { reached } from '../src/exercise/events'
import { giveOrders } from '../src/exercise/orders'
import { choicesOf, isEarly, readsChart } from '../src/exercise/route'
import { callsignOf, inCircuit, loadScenario, newFlight, otherNames, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { backToDecision, chooseAction, comeBack as comeBackSteps, leaveRadio, messagePassed, startSession, tick, type Session } from '../src/exercise/session'
import {
  comeBack, compose, dueIntent, FAST_SPEEDS, flyFor, labels, lineNow, lineOver, pilotLine, readyToTalk, results, rightMessage, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession,
} from '../src/exercise/live'
import { busy, hasPassed } from '../src/exercise/spacing'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { heightFt, STEP_S, warnings } from '../src/sim/flight'
import { inside, KT_TO_MS, turnTo } from '../src/sim/geo'
import { drawnOthers, whoDoes } from '../src/exercise/participants'

const ID = 'auto-information'
const NM = 1852
const field = loadScenario(ID).airfield
const conditions = (fromDeg: number) => ({ wind: { fromDeg, kt: 15 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 })
const ends = runwayDirections(field)
const colt = callsignOf({ name: 'Ninja' })
const nobody: Flight['others'] = []

function flight(runway: string, other: Partial<Flight> = {}, offDeg = 0): Scenario {
  const { deg } = ends.find((x) => x.name === runway)!
  return loadScenario(ID, conditions(Math.round(deg + offDeg)), { start: 'arrival', weatherKnown: true, others: nobody, ...other })
}
const idOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const ids = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
const line = (s: Scenario, step: string, nth = 0) => {
  const found = s.texts.steps[step]!.radio![nth]!
  if (found.who !== 'pilot') throw new Error('Not for the pilot')
  return lineAt(s, found, startState(s))
}
const offered = (s: Scenario, step: string) => choicesOf(line(s, step)).map((x) => x.intent)

type Plan = Record<string, string>
const LAND = { downwind: 'stop', final: 'stop', break: 'stop', 'descend-downwind': 'stop', 'direct-final': 'stop' }

const LAPS = ['downwind', 'final']

/** Flies in real time, without a mistake. `firstLap`: what the pilot announces before the first touch. */
function flyLive(s: Scenario, plan: Plan, visit?: (x: LiveSession) => void, start = startLive(s)): LiveSession {
  let x = start
  const said: Plan = { ...LAND, ...plan }
  for (;;) {
    if (x.phase !== 'flying') {
      const back = comeBack(s, x)
      if (back === x) return x
      x = back
    }
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const firstLap = x.route.some((i) => s.exercise.steps[i]!.id === 'touch-and-go') ? undefined : said.firstLap
      const step = idOf(s, { route: wholeRouteOf(s, x), stepIndex: script(s, wholeRouteOf(s, x))[x.lineIndex]!.stepIndex })
      x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), firstLap && LAPS.includes(step) ? firstLap : dueIntent(s, x) === 'delay' ? 'delay' : said[step], turnNow(s, lineNow(s, x), x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
  }
}

/** Flies step by step, without a mistake. */
function flySteps(s: Scenario, plan: Plan, visit?: (x: Session) => void): Session {
  let x = startSession(s)
  const said: Plan = { ...LAND, ...plan }
  for (;;) {
    visit?.(x)
    if (x.phase === 'finished') {
      const back = comeBackSteps(s, x)
      if (back === x) return x
      x = back
    } else if (x.phase === 'decision') x = chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
    else if (x.phase === 'radio') x = messagePassed(s, x, said[idOf(s, x)])
    else if (x.phase === 'radioDone') x = leaveRadio(s, x)
    else x = tick(s, x)
  }
}

const TO_THE_RUNWAY = ['contact', 'taxi', 'line-up', 'take-off', 'airborne']
const AWAY = ['leave', 'zone-exit', 'come-back', 'arrival']
const LANDING = ['short-final', 'roll-out', 'taxi-back', 'parked']
const WAYS: Record<string, string[]> = {
  downwind: ['join-downwind', 'enter-downwind', 'descend-downwind', 'abeam', 'base', 'final'],
  base: ['join-base', 'final'],
  final: ['join-final', 'direct-final'],
}
/** A break is for a flight: the leader and their wingmen. */
const BREAK = ['join-initial', 'lead-initial', 'break', 'short-downwind', 'last-turn', 'short-turn']

/** The bank of a turn at this rate, in degrees per second. */
const bankFor = (rate: number, kt: number) => (Math.atan(((Math.abs(rate) * Math.PI) / 180) * kt * KT_TO_MS / 9.81) * 180) / Math.PI

describe('a departure', () => {
  it('begins with the message after the take-off, and comes back with an arrival from the same side', () => {
    for (const { name } of ends) {
      const s = flight(name, { start: 'parking' })
      const plan = { airborne: 'leave', arrival: 'downwind' }
      const expected = [...TO_THE_RUNWAY, ...AWAY, ...WAYS.downwind!, ...LANDING]
      expect(ids(s, flySteps(s, plan))).toEqual(expected)
      let turned: Session | LiveSession | undefined
      const live = flyLive(s, plan, (x) => {
        if (idOf(s, x) === 'arrival') turned ??= x
      })
      expect(ids(s, live)).toEqual(expected)
      expect(live.faults).toEqual([])
      expect(results(s, live).every((x) => x.outcome === 'right')).toBe(true)
      expect(live.log.map((x) => x.text)).toContain('Kobuleti, Archer, airborne, je rappelle en sortie de zone.')
      expect(live.log.map((x) => x.text)).toContain(`Kobuleti, Archer, je quitte la zone par ${name === '07' ? "l'est" : "l'ouest"}, je quitte la fréquence, au revoir.`)
      // Straight ahead of the runway: the arrival says the same side.
      const { along, out } = inCircuit(s, turned!.flight)
      expect(along).toBeGreaterThan(10 * NM)
      expect(Math.abs(out)).toBeLessThan(along / 2)
    }
  })
  it('also works after a touch', () => {
    const s = flight('07', { start: 'parking' })
    const x = flyLive(s, { airborne: 'stay', downwind: 'touch', final: 'touch', 'touch-and-go': 'leave', arrival: 'final' })
    expect(ids(s, x).slice(11)).toEqual(['touch-and-go', ...AWAY, ...WAYS.final!, ...LANDING])
    expect(x.faults).toEqual([])
  })

  /** « Airborne » alone, then right after it. */
  function alone(s: Scenario): LiveSession {
    let x = startLive(s)
    let said = false
    while (!said || x.onAir) {
      if (x.onAir) x = lineOver(s, x)
      else if (readyToTalk(s, x)) {
        const now = lineNow(s, x)
        said = !isEarly(now) && offered(s, 'airborne').includes(choicesOf(now)[0]?.intent ?? '')
        x = speak(s, x, x.lineIndex, rightMessage(s, now, said ? null : undefined))
      } else x = tickLive(s, x)
    }
    return x
  }
  it('may still be announced after « airborne » alone, until the crosswind turn', () => {
    const s = flight('07', { start: 'parking' })
    let x = alone(s)
    while (x.openSinceT === undefined) x = tickLive(s, x)
    const now = lineNow(s, x)
    expect(now.optional).toBe(true)
    x = speak(s, x, x.lineIndex, rightMessage(s, now, 'leave'))
    expect(x.log.at(-1)).toMatchObject({ text: 'Kobuleti, Archer, je rappelle en sortie de zone.', passed: true })
    x = flyLive(s, { arrival: 'downwind' }, undefined, x)
    expect(ids(s, x)).toContain('zone-exit')
    expect(x.faults).toEqual([])
  })
  const exits = ends.flatMap(({ name }) => [-40, 40].flatMap((off): { name: string; off: number; after: string; plan: Plan }[] => [
    { name, off, after: 'the take-off', plan: { airborne: 'leave' } },
    { name, off, after: 'a touch', plan: { airborne: 'stay', downwind: 'touch', final: 'touch', 'touch-and-go': 'leave' } },
  ]))
  it.each(exits)('leaves the control zone by its side, at the highest altitude of the chart, after $after, runway $name, wind $off° off', ({ name, off, plan }) => {
    const s = flight(name, { start: 'parking' }, off)
    let opened: LiveSession | undefined
    const end = flyLive(s, { ...plan, arrival: 'final' }, (x) => {
      if (idOf(s, x) === 'leave' && x.openSinceT !== undefined) opened ??= x
    })
    expect(end.faults).toEqual([])
    expect(s.transitMaxFt).toBe(2000)
    // Accepted a little before the line, and long after the message that announces it.
    let x = opened!
    const announced = x.log.findLast((said) => said.text.includes('je rappelle en sortie de zone'))!.t
    expect(x.flight.t - announced).toBeGreaterThan(60)
    const said = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x)))
    expect(said.log.at(-1)).toMatchObject({ text: expect.stringContaining(', je quitte la zone par '), passed: true })
    const opens = x.flight.t
    while (inside(s.zone!.corners, x.flight)) {
      expect(x.flight.altitudeFt).toBeLessThan(2010)
      x = tickLive(s, x)
    }
    const left = x.flight.t
    expect(x.flight.altitudeFt).toBeGreaterThan(1990)
    expect(left - opens).toBeGreaterThan(3)
    expect(left - opens).toBeLessThan(7)
    // And a little after it.
    while (!x.faults.length) x = tickLive(s, x)
    expect(x.phase).toBe('finished')
    expect(x.flight.t - left).toBeGreaterThan(28)
    expect(x.flight.t - left).toBeLessThan(32)
  })
  it('leaves time between the two messages, even when the departure is announced at the last second', () => {
    const s = flight('07', { start: 'parking' })
    let x = alone(s)
    let last = x
    while (['take-off', 'airborne'].includes(idOf(s, x))) {
      if (x.openSinceT !== undefined && lineNow(s, x).optional) last = x
      x = tickLive(s, x)
    }
    x = speak(s, last, last.lineIndex, rightMessage(s, lineNow(s, last), 'leave'))
    expect(x.log.at(-1)).toMatchObject({ passed: true })
    x = lineOver(s, x)
    while (idOf(s, x) !== 'leave' || x.openSinceT === undefined) x = tickLive(s, x)
    expect(x.flight.t - last.flight.t).toBeGreaterThan(30)
  })
  it('shows the approach chart during the departure and the arrival, not in the circuit', () => {
    const s = flight('07', { start: 'parking' })
    const read = new Set<string>()
    flyLive(s, { airborne: 'leave', arrival: 'final' }, (x) => {
      if (readsChart(s, x.route)) read.add(idOf(s, x))
    })
    expect([...read]).toEqual([...AWAY, 'join-final', 'direct-final'])
  })
  it('ends at the ceiling of the zone too, whichever comes first', () => {
    const s = flight('07', { start: 'parking' })
    const { corners, ceilingFt } = s.zone!
    expect(ceilingFt).toBe(2500)
    expect(s.chart!.points.map((p) => [p.name, inside(corners, p)])).toEqual([['Black Sea', false], ['North-East', false], ['East', false], ['South', false]])
    const { flight: parked, orders } = startLive(s)
    const at = (alongNm: number, altitudeFt: number) => {
      const place = { x: Math.sin((s.world.runway.deg * Math.PI) / 180) * alongNm * NM, y: Math.cos((s.world.runway.deg * Math.PI) / 180) * alongNm * NM }
      return { ...parked, ...place, headingDeg: s.world.runway.deg, speedKt: 250, altitudeFt, onGround: false }
    }
    expect([[4, 1500], [6, 1500], [4, 2600]].map(([nm, ft]) => reached(s, at(nm!, ft!), orders, 'zoneLimit'))).toEqual([false, true, true])
    // Only the last seconds before it: five of them at 250 kt are 0.35 NM.
    const limitNm = Array.from({ length: 200 }, (_, i) => 4 + i / 100).find((nm) => reached(s, at(nm, 1500), orders, 'zoneLimit'))!
    expect([limitNm - 0.6, limitNm - 0.2].map((nm) => reached(s, at(nm, 1500), orders, 'nearZoneLimit'))).toEqual([false, true])
  })
  it('« airborne » alone keeps the aircraft in the circuit, and nobody blames the pilot', () => {
    const s = flight('07', { start: 'parking' })
    const x = flyLive(s, {}, undefined, alone(s))
    expect(ids(s, x)).toEqual([...TO_THE_RUNWAY, 'crosswind', 'downwind', 'abeam', 'base', 'final', ...LANDING])
    expect(x.faults).toEqual([])
    expect(results(s, x).every((r) => r.outcome === 'right')).toBe(true)
  })
})

describe('an arrival', () => {
  const cases = ends.flatMap(({ name }) => directions.flatMap((from) => [-40, 0, 40].map((off) => ({ name, from, off }))))

  it.each(cases)('joins the circuit in every way, runway $name, from the $from, wind $off° off', ({ name, from, off }) => {
    const known = flight(name, { from }, off)
    const lost = flight(name, { from, weatherKnown: false }, off)
    const ways = [
      ...offered(known, 'arrival').filter((x) => x !== 'overhead').map((way) => ({ s: known, plan: { arrival: way }, steps: ['arrival', ...WAYS[way]!, ...LANDING] })),
      ...offered(lost, 'overhead').map((way) => ({ s: lost, plan: { arrival: 'overhead', overhead: way }, steps: ['arrival', 'overhead', ...WAYS[way]!, ...LANDING] })),
    ]
    expect(ways.length).toBeGreaterThanOrEqual(5)
    for (const { s, plan, steps } of ways) {
      const about = JSON.stringify(plan)
      let touchdown: number | undefined
      let slow: number | undefined
      const x = flyLive(s, plan, ({ flight: f, ...session }) => {
        expect(warnings(f, s.world.performance), about).toEqual([])
        const step = idOf(s, session)
        if (step === 'short-final' || (step === 'short-turn' && heightFt(f, s.world) < 200)) slow ??= f.speedKt
        else if (!f.onGround && !step.includes('final') && !['last-turn', 'short-turn', 'roll-out'].includes(step)) expect(f.altitudeFt, about).toBeGreaterThan(990)
        if (f.onGround) touchdown ??= inCircuit(s, f).along
      })
      expect(ids(s, x), about).toEqual(steps)
      expect(x.faults, about).toEqual([])
      expect(slow, about).toBeCloseTo(140, 0)
      expect(touchdown, about).toBeGreaterThan(100)
      expect(touchdown, about).toBeLessThan(900)
    }
  })
  /** Seconds from above the airfield to the downwind leg, when the pilot talks there. The half turns that this takes decide of it. */
  const LASTS: Record<string, [number, number]> = { '07 west': [85, 125], '25 east': [85, 125], '07 south': [85, 185], '25 south': [85, 185], '07 east': [130, 235], '25 west': [130, 235], '07 north': [140, 205], '25 north': [110, 170] }

  it.each(cases)('turns wide on the circuit side, and comes down at the end of the turn, runway $name, from the $from, wind $off° off', ({ name, from, off }) => {
    // Straight to the downwind leg, or from above the airfield: talking at once, or as late as possible.
    for (const [arrival, waitS] of [['downwind', 0], ['overhead', 0], ['overhead', 39]] as const) {
      const s = flight(name, { from }, off)
      let x = startLive(s)
      let above = 0
      let closest = Infinity
      let began: number | undefined
      let entry: number | undefined
      // Every degree, left and right.
      let turned = 0
      while (entry === undefined) {
        const step = idOf(s, x)
        const before = x.flight
        if (x.onAir && x.flight.t - x.onAir.t >= 4) x = lineOver(s, x)
        else if (!x.onAir && readyToTalk(s, x) && (step !== 'overhead' || x.flight.t - x.openSinceT! >= waitS)) {
          x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), step === 'arrival' ? arrival : 'downwind'))
        } else x = tickLive(s, x)
        const { flight: f } = x
        const { along, out } = inCircuit(s, f)
        const away = Math.hypot(along - s.runwayLengthM / 2, out)
        if (away < closest && (began === undefined || f.t < began + 40)) [closest, above] = [away, f.t]
        const height = f.altitudeFt
        // From outside, no higher than the arrivals of the chart in the control zone. From above the airfield, it stays there.
        if (['overhead', 'join-downwind', 'enter-downwind'].includes(step)) {
          if (arrival === 'overhead') expect(height).toBeCloseTo(3000, -1)
          else if (inside(s.zone!.corners, f)) expect(Math.abs(height - 2000)).toBeLessThan(15)
        }
        if (arrival === 'overhead' && ['overhead', 'join-downwind', 'enter-downwind', 'descend-downwind'].includes(step)) expect(away).toBeLessThan(6.2 * NM)
        if (['join-downwind', 'enter-downwind', 'descend-downwind'].includes(step)) {
          began ??= f.t
          const degrees = turnTo(before.headingDeg, f.headingDeg) * s.circuitSign
          turned += Math.abs(degrees)
          if (f.t > before.t) expect(bankFor(degrees / STEP_S, f.speedKt)).toBeLessThan(30.1)
        }
        // At the height of the circuit, and at the beginning of the downwind leg.
        if (step === 'descend-downwind' && x.orders.lateral.mode === 'line') {
          entry = f.t
          // The turn is not over: the last feet are still to lose.
          expect(height).toBeGreaterThan(990)
          expect(height).toBeLessThan(1150)
          expect(along).toBeGreaterThan(s.runwayLengthM + 1500)
          expect(out).toBeGreaterThan(s.spacingM * 0.9)
        }
        expect(f.t).toBeLessThan(900)
      }
      // Time to look and to ask for a 360, then to come down.
      expect(entry - began!).toBeGreaterThan(60)
      // Nobody asked for a whole turn. Coming in the direction of the downwind leg, two half turns are needed.
      expect(turned).toBeLessThan(360)
      if (arrival === 'overhead') {
        const [least, most] = LASTS[`${name} ${from}`]!
        expect(entry - above).toBeGreaterThan(least)
        expect(entry - above).toBeLessThan(most)
      }
      expect(x.faults).toEqual([])
    }
  })
  it.each(ends.flatMap(({ name }) => ([['Black Sea', 'west'], ['South', 'south'], ['North-East', 'north'], ['East', 'east']] as const).map(([point, from]) => ({ name, point, from }))))(
    'never makes a whole turn that nobody asked for, by $point, runway $name',
    ({ name, point, from }) => {
      for (const [wingmen, off] of [[undefined, 0], [1, 70], [1, -70]] as const) {
        const s = flight(name, { from, points: true, weatherKnown: false, wingmen }, off)
        let turned = 0
        let before: LiveSession | undefined
        flyLive(s, { 'entry-point': point, 'to-point': 'overhead', overhead: 'downwind' }, (x) => {
          if (['join-downwind', 'enter-downwind', 'descend-downwind'].includes(idOf(s, x)) && x.orders.lateral.mode === 'orbit') turned += Math.abs(turnTo(before!.flight.headingDeg, x.flight.headingDeg))
          before = x
        })
        expect(turned).toBeGreaterThan(90)
        expect(turned).toBeLessThan(360)
      }
    },
  )
  it('goes from Black Sea to the downwind leg of the runway 07 by a small turn to the left, then a wide one to the right', () => {
    const s = flight('07', { from: 'west', points: true, weatherKnown: false })
    let least = 0
    let turned = 0
    let before: LiveSession | undefined
    flyLive(s, { 'entry-point': 'Black Sea', 'to-point': 'overhead', overhead: 'downwind' }, (x) => {
      if (before && x.orders.lateral.mode === 'orbit') turned += turnTo(before.flight.headingDeg, x.flight.headingDeg)
      least = Math.min(least, turned)
      before = x
    })
    expect(least).toBeLessThan(-20)
    expect(least).toBeGreaterThan(-90)
    // Not the whole turn that the other side would take.
    expect(turned).toBeLessThan(180)
  })
  it('calls the beginning of the downwind leg there, not before', () => {
    const s = flight('25', { from: 'east' })
    let x = startLive(s)
    const said: { text: string; along: number }[] = []
    flyLive(s, { arrival: 'overhead', overhead: 'downwind', 'descend-downwind': 'touch' }, (now) => {
      if (now.onAir && now.onAir.t === now.flight.t) said.push({ text: now.onAir.text, along: inCircuit(s, now.flight).along })
      if (idOf(s, now) === 'enter-downwind') x = now
    })
    const call = said.find((l) => l.text === 'Kobuleti, Archer, début de vent arrière main gauche piste 25, pour un toucher.')
    expect(call!.along).toBeGreaterThan(s.runwayLengthM + 1500)
    // In the turn, the same sentence is too early, chosen or composed.
    const turn = lineNow(s, x)
    expect(turn.optional).toBe(true)
    const parts = ['Kobuleti', 'Archer', 'début de vent arrière main gauche piste 25', 'pour un toucher']
    for (const message of [sentences(s, turn).find((m) => m.text === call!.text)!, compose(s, turn, parts)]) {
      const early = speak(s, x, x.lineIndex, message)
      expect(early.faults).toMatchObject([{ kind: 'early' }])
      expect(early.onAir!.passed).toBe(false)
      // Prepared in the turn, sent in time.
      let later = x
      while (later.lineIndex === x.lineIndex || later.openSinceT === undefined) later = tickLive(s, later)
      const right = speak(s, later, x.lineIndex, message)
      expect(right.faults).toEqual([])
      expect(right).toMatchObject({ intent: 'touch', onAir: { passed: true } })
    }
  })
  it('offers the same sentences before and after the descent: the list never says which one is due', () => {
    const s = flight('07', { from: 'south' })
    const [turn, entry] = [line(s, 'enter-downwind'), line(s, 'descend-downwind')]
    expect(new Set(sentences(s, turn).map((x) => x.text))).toEqual(new Set(sentences(s, entry).map((x) => x.text)))
    expect(new Set(labels(s, turn))).toEqual(new Set(labels(s, entry)))
  })
  it('flies the same steps in the step-by-step mode', () => {
    for (const [way, steps] of Object.entries(WAYS)) {
      const s = flight('25', { from: 'south' })
      expect(ids(s, flySteps(s, { arrival: way }))).toEqual(['arrival', ...steps, ...LANDING])
    }
  })
  it('explains each mistake, and leads back to the same place', () => {
    const s = flight('07', { from: 'south', weatherKnown: false })
    const plans: Plan[] = Object.keys(WAYS).map((way) => ({ arrival: 'overhead', overhead: way }))
    const parked = flight('07', { start: 'parking' })
    const seen = new Set<string>()
    const check = (sc: Scenario) => (x: Session) => {
      const step = sc.exercise.steps[x.route[x.stepIndex]!]!
      if (x.phase !== 'decision' || seen.has(step.id)) return
      seen.add(step.id)
      for (const option of step.options.filter((o) => !o.correct)) {
        let wrong = chooseAction(sc, x, option.id)
        const found = new Set<string>()
        while (wrong.phase === 'consequence') {
          wrong = tick(sc, wrong)
          warnings(wrong.flight, sc.world.performance).forEach((w) => found.add(w))
        }
        expect(wrong.phase, `${step.id}/${option.id}`).toBe('correction')
        expect(backToDecision(wrong).flight).toEqual(x.flight)
        // What the explanations say.
        const { out } = inCircuit(sc, wrong.flight)
        const height = heightFt(wrong.flight, sc.world)
        if (option.id === 'flaps-first') expect([...found]).toContain('flaps')
        if (step.id === 'overhead' && option.id === 'descend') expect(height).toBeLessThan(1000)
        if (step.id === 'break' && option.id === 'wrong-side') expect(out).toBeLessThan(-NM / 2)
        if (step.id === 'break' && option.id === 'descend') expect(height).toBeLessThan(950)
        if (step.id === 'descend-downwind' && option.id === 'high') expect(height).toBeGreaterThan(1500)
        if (step.id === 'leave' && option.id === 'crosswind') expect(out).toBeGreaterThan(NM)
      }
    }
    plans.forEach((plan) => flySteps(s, plan, check(s)))
    const four = flight('07', { from: 'south', weatherKnown: false, wingmen: 3 })
    flySteps(four, { arrival: 'overhead', overhead: 'break' }, check(four))
    flySteps(parked, { airborne: 'leave', arrival: 'downwind' }, check(parked))
    expect(['leave', 'zone-exit', 'come-back', 'arrival', 'overhead', /* The aircraft stays high. */ 'leave-to-initial', ...Object.values(WAYS).flat(), ...BREAK].filter((x) => x !== 'join-initial' && !seen.has(x))).toEqual([])
  })
})

describe('what an arrival may announce', () => {
  const why = (s: Scenario, step: string, words: string) => sentences(s, line(s, step)).find((x) => x.text.includes(words))?.problems?.whys.join()

  it('depends on what the pilot can know, and on who is there', () => {
    const alone = flight('07', { from: 'south' })
    expect(offered(alone, 'arrival')).toEqual(['downwind', 'final', 'base', 'overhead'])
    const lost = flight('07', { from: 'south', weatherKnown: false })
    expect(offered(lost, 'arrival')).toEqual(['overhead'])
    expect(why(lost, 'arrival', 'je rappelle en finale')).toContain('verticale')
    // Once above the airfield, the pilot has seen the windsock.
    expect(offered(lost, 'overhead')).toEqual(['downwind', 'final', 'base'])
    const together = flight('07', { from: 'south', weatherKnown: false, others: [{ callsign: colt, before: { call: 0, s: 10 } }] })
    expect(offered(together, 'arrival')).toEqual(['downwind', 'overhead'])
    expect(offered(together, 'overhead')).toEqual(['downwind'])
    expect(why(together, 'arrival', 'je rappelle en finale')).toContain('début de vent arrière')
  })
  it('refuses the base leg from the other side of the runway', () => {
    for (const { name } of ends) {
      const from = directions.filter((x) => offered(flight(name, { from: x }), 'arrival').includes('base'))
      expect(from).toContain('south')
      expect(from).not.toContain('north')
      expect(from).toHaveLength(name === '07' ? 2 : from.length)
    }
  })
  it('never gives the runway away to a pilot who has to find it', () => {
    const s = loadScenario(ID)
    // Nor do the sentences to choose from: both ends of the runway are there, as often or nearly.
    const others = [{ callsign: colt, before: { call: 0, s: 10 } }]
    for (const { name } of ends) {
      for (const [step, x] of [['arrival', { others }], ['arrival', {}], ['overhead', {}], ['overhead', { others }]] as const) {
        const today = flight(name, { from: 'south', weatherKnown: false, ...x })
        const raw = today.texts.steps[step]!.radio![0]!
        if (raw.who !== 'pilot') throw new Error(step)
        const count = (end: string) => sentences(today, offeredAt(today, raw, startState(today))).filter((m) => m.text.includes(end)).length
        expect(Math.abs(count('07') - count('25')), step).toBeLessThanOrEqual(1)
      }
    }
    for (const id of ['arrival', 'overhead']) {
      const { situation, question } = s.texts.steps[id]!
      expect(situation + question).not.toMatch(/runway|windDeg/)
    }
  })
})

describe('the other aircraft', () => {
  const starts: Partial<Flight>[] = [{ start: 'parking' }, ...directions.map((from) => ({ start: 'arrival' as const, from }))]

  it.each(ends.flatMap(({ name }) => starts.map((x) => [name, x.from ?? 'the parking', x] as const)))(
    'never comes close when the pilot waits for their turn, runway %s, from %s',
    (name, _, start) => {
      const plans: Plan[] = start.start === 'parking'
        ? [{ airborne: 'leave', arrival: 'downwind' }, { ...LAND, 'touch-and-go': 'leave', arrival: 'downwind', firstLap: 'touch' }, { firstLap: 'touch' }, {}]
        : [{ arrival: 'downwind' }, { arrival: 'overhead', overhead: 'downwind' }]
      for (const [call, plan] of [0, 1, 2].flatMap((c) => plans.map((p) => [c, p] as const))) {
        const s = flight(name, { ...start, weatherKnown: false, others: [{ callsign: colt, before: { call, s: 15 } }] })
        let second = -1
        const x = flyLive(s, plan, ({ flight: f, detours }) => {
          if (Math.floor(f.t) === second) return
          second = Math.floor(f.t)
          const [other] = othersAt(s, f.t, detours)
          const onRunway = f.onGround && Math.abs(inCircuit(s, f).out) < 40
          // The pilot lines up behind an aircraft that has passed, and takes off once it is no longer on the runway.
          const ahead = onRunway && hasPassed(s, other!.flight) && inCircuit(s, other!.flight).along > inCircuit(s, f).along
          if (onRunway && !(ahead && f.speedKt < 40)) expect(other!.flight.onGround).toBe(false)
          if (f.onGround && !onRunway) return
          const apart = Math.hypot(f.x - other!.flight.x, f.y - other!.flight.y)
          if (Math.abs(f.altitudeFt - other!.flight.altitudeFt) < 400) expect(apart, `${JSON.stringify(plan)} t ${f.t}`).toBeGreaterThan(ahead ? 500 : NM)
        })
        expect(x.faults).toEqual([])
        expect(x.log.some((said) => said.who === 'other' && said.callsign === 'Ninja' && said.text.startsWith('Kobuleti, Ninja, '))).toBe(true)
      }
    },
  )
  it('sees an arrival that is already on the downwind leg, but has not passed yet the place of its turn', () => {
    const { deg } = ends.find((x) => x.name === '07')!
    for (const [call, s] of [[1, 11], [2, 71]] as const) {
      const plane = { callsign: colt, before: { call, s } }
      const scenario = loadScenario(ID, { ...conditions(Math.round(deg)), wind: { fromDeg: Math.round(deg), kt: 15 } }, { start: 'arrival', from: 'east', weatherKnown: true, others: [plane] })
      let least = Infinity
      flyLive(scenario, { arrival: 'downwind' }, (x) => {
        const other = othersAt(scenario, x.flight.t, x.detours)[0]!.flight
        if (x.flight.onGround || other.onGround || Math.abs(x.flight.altitudeFt - other.altitudeFt) > 400) return
        least = Math.min(least, Math.hypot(x.flight.x - other.x, x.flight.y - other.y))
      })
      expect(least).toBeGreaterThan(NM)
    }
  })
  it('says the runway soon enough for a pilot without the weather', () => {
    for (const call of [0, 1, 2]) {
      const s = flight('25', { from: 'east', weatherKnown: false, others: [{ callsign: colt, before: { call, s: 10 } }] })
      let x = startLive(s)
      while (!x.log.some((said) => said.who === 'other' && said.text.includes('25'))) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
      expect(x.flight.t).toBeLessThan(15)
      expect(x.late).toBe(false)
    }
  })

  const s = flight('07', { from: 'south', others: [{ callsign: colt, before: { call: 2, s: 10 } }] })
  /** The first moment like this one, for a pilot who waits. */
  function firstTime(like: (x: LiveSession) => boolean): LiveSession {
    let x = startLive(s)
    while (!like(x)) {
      if (x.phase !== 'flying') throw new Error('Never seen')
      if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
      else if (readyToTalk(s, x) && idOf(s, x) === 'arrival') x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'downwind'))
      else x = tickLive(s, x)
    }
    return x
  }
  it('makes a message unreadable when both talk, and the pilot may say it again', () => {
    let x = startLive(s)
    while (x.onAir?.who !== 'other') x = tickLive(s, x)
    const message = rightMessage(s, lineNow(s, x), 'downwind')
    const after = speak(s, x, x.lineIndex, message)
    expect(after.faults).toMatchObject([{ kind: 'over' }])
    expect(after.log).toEqual(x.log)
    expect(after.intent).toBeUndefined()
    const again = speak(s, lineOver(s, after), x.lineIndex, message)
    expect(again.onAir).toMatchObject({ who: 'pilot', passed: true })
  })
  it('has the priority: who comes down in front of it is told why, and may go back to the turn for a 360', () => {
    const turn = firstTime((now) => idOf(s, now) === 'enter-downwind' && now.openSinceT !== undefined && !now.onAir && busy(s, 'entry', now.flight, now.orders, now.detours))
    // Nobody says anything: the aircraft comes down.
    let x = turn
    while (!x.faults.length) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
    expect(idOf(s, x)).toBe('descend-downwind')
    expect(x.faults).toMatchObject([{ kind: 'busy', id: { step: s.exercise.steps.findIndex((e) => e.id === 'enter-downwind') } }])
    expect(x.faults[0]!.backToT).toBe(turn.openSinceT)
    expect(s.texts.steps['enter-downwind']!.busy).toBeDefined()
    expect(results(s, x).filter((r) => r.outcome === 'faulty')).toHaveLength(1)
    // Now it is too late for a 360.
    while (x.onAir) x = lineOver(s, x)
    const after = speak(s, x, x.lineIndex, sentences(s, lineNow(s, x)).find((m) => m.text.includes('360'))!)
    expect(after.onAir?.passed).toBe(false)
    expect(after.faults.at(-1)!.message!.problems!.whys.join()).toContain('Trop tard')
    // The same when the pilot had prepared it in the turn.
    expect(speak(s, x, turn.lineIndex, rightMessage(s, pilotLine(s, turn.lineIndex, wholeRouteOf(s, turn)))).faults.at(-1)).toMatchObject({ kind: 'wrong' })
    // Back in the turn: a whole turn at the same height, then the pilot judges again.
    let least = Infinity
    const end = flyLive(s, {}, (now) => {
      if (['enter-downwind', 'delay'].includes(idOf(s, now))) least = Math.min(least, now.flight.altitudeFt)
    }, turn)
    expect(least).toBeGreaterThan(1990)
    expect(ids(s, end).join()).toContain('enter-downwind,delay,enter-downwind')
    expect(end.log.map((l) => l.text)).toContain('Kobuleti, Archer, 360 de retardement en vent arrière 07.')
    expect(end.faults).toEqual([])
  })
  it('lets the pilot turn as often as they want, and keeps what they announce for the runway', () => {
    for (const arrival of ['downwind', 'overhead']) {
      let turns = 0
      const alone = flight('25', { from: 'south' })
      let x = startLive(alone)
      while (idOf(alone, x) !== 'final') {
        const line = script(alone, wholeRouteOf(alone, x))[x.lineIndex]!
        const step = idOf(alone, x)
        if (x.onAir) x = lineOver(alone, x)
        else if (x.openSinceT !== undefined && line.who === 'pilot' && (!line.line.optional || turns < 2)) {
          if (line.line.optional) turns++
          const intent = line.line.optional ? 'delay' : step === 'arrival' ? arrival : step === 'overhead' ? 'downwind' : 'touch'
          x = speak(alone, x, x.lineIndex, rightMessage(alone, lineNow(alone, x), intent))
        } else x = tickLive(alone, x)
      }
      expect(ids(alone, x).filter((id) => id === 'delay')).toHaveLength(2)
      expect(x.faults).toEqual([])
      expect(x.intent).toBe('touch')
    }
  })
  it('asks for a 360 in the step-by-step mode too, only when the place is taken', () => {
    let asked = 0
    for (const [call, from] of [0, 1, 2].flatMap((c) => directions.map((d) => [c, d] as const))) {
      const sc = flight('07', { from, others: [{ callsign: colt, before: { call, s: 15 } }] })
      let taken: boolean | undefined
      flySteps(sc, { arrival: 'overhead', overhead: 'downwind' }, (x) => {
        const step = idOf(sc, x)
        if (step === 'enter-downwind' && x.phase === 'decision') taken = busy(sc, 'entry', x.flight, x.orders, x.detours)
        if (step === 'enter-downwind' && x.phase === 'radio') asked++
        if (step === 'delay' && x.phase === 'decision') expect(taken).toBe(true)
        if (step === 'descend-downwind' && x.phase === 'decision') expect(taken).toBe(false)
      })
    }
    expect(asked).toBeGreaterThan(0)
  })
  it('leaves the entry free most of the time', () => {
    let free = 0
    const at = flight('07', { others: drawnOthers(s).others })
    const x = startSession(at)
    const orders = giveOrders(at, x.flight, x.orders, [{ do: 'orbit', place: 'entry' }])
    if (orders.lateral.mode !== 'orbit') throw new Error('Not on the way')
    for (let arriveT = 0; arriveT < 700; arriveT += 5) {
      if (!busy(at, 'entry', x.flight, { ...orders, lateral: { ...orders.lateral, arriveT } })) free++
    }
    expect(free / 140).toBeGreaterThan(0.5)
  })
})

describe('the fast time', () => {
  /** Everything that happens to a pilot who only says how they arrive, with frames of this many seconds. */
  function events(frameS: number) {
    const s = flight('07', { from: 'south', weatherKnown: false, others: [{ callsign: colt, before: { call: 1, s: 12 } }] })
    let x = startLive(s)
    let owed = 0
    const seen: string[] = []
    while (x.phase === 'flying') {
      if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
      while (x.onAir) {
        // Whoever starts to talk stops the fast time at once: nothing is left to fly.
        expect(x.flight.t - x.onAir.t).toBeLessThan(0.05)
        const until = x.flight.t + 4
        while (x.flight.t < until) x = tickLive(s, x)
        x = lineOver(s, x)
        owed = 0
      }
      owed = flyFor(s, x, owed + frameS, (now) => {
        const about = [idOf(s, now), now.lineIndex, now.openSinceT, now.dueSinceT, now.late, now.log.map((l) => `${l.t} ${l.text}`), now.faults.map((f) => f.kind)]
        if (seen.at(-1) !== JSON.stringify(about)) seen.push(JSON.stringify(about))
        x = now
      })
    }
    return seen
  }
  it('skips nothing: calls that open, mistakes and the other aircraft come at the same second', () => {
    const slow = events(STEP_S)
    expect(slow.some((x) => x.includes('late'))).toBe(true)
    // Even a pilot who never speaks gets into the circuit, and lands.
    expect(slow.at(-1)).toContain('parked')
    expect(slow.some((x) => x.includes('Ninja'))).toBe(true)
    // An ordinary screen, then the longest frame the interface allows.
    for (const rate of FAST_SPEEDS) for (const frame of [1 / 60, 0.25]) expect(events(rate * frame).join('\n') === slow.join('\n'), `x${rate}`).toBe(true)
  })
})

describe('the draw', () => {
  /** Numbers that look random, always the same. */
  function numbers(seed: number) {
    let state = seed
    return () => (state = (state * 16807) % 2147483647) / 2147483647
  }
  const draw = (seed: number, wishes?: Parameters<typeof newFlight>[2]) => newFlight(ID, numbers(seed * 7919), wishes)
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1)

  it('gives the same flight again with the same numbers', () => {
    const about = ({ from, others, weatherKnown, runway, wind }: Scenario) => ({ from, others, weatherKnown, runway, wind })
    expect(about(draw(5))).toEqual(about(draw(5)))
  })
  it('sometimes has somebody, sometimes nobody, unless the pilot asks for it', () => {
    const count = (traffic: 'any' | 'none' | 'some') => seeds.filter((x) => whoDoes(draw(x, { start: 'arrival', from: 'any', traffic }), 'laps')).length
    expect(count('none')).toBe(0)
    expect(count('some')).toBe(seeds.length)
    expect(count('any')).toBeGreaterThan(60)
    expect(count('any')).toBeLessThan(140)
  })
  it('never gives the flight of the pilot to somebody else, and may give any other one', () => {
    const flights = (name: string) =>
      new Set(seeds.map((x) => draw(x, { start: 'arrival', from: 'any', traffic: 'some', callsign: { name } }).others[0]!.callsign.short))
    expect(flights('Archer')).toEqual(new Set(otherNames.map((x) => x.short).filter((x) => x !== 'Archer')))
    expect(flights('Archer')).not.toContain('Archer')
    expect(flights('Ninja')).toContain('Archer')
    expect(flights('Ninja')).not.toContain('Ninja')
  })
  it('gives each aircraft its own name, and no number', () => {
    for (const seed of seeds) {
      const s = draw(seed, { start: seed % 2 ? 'arrival' : 'parking', from: 'any', traffic: 'any', slips: true, callsign: { name: 'Nickel' } })
      const all = [s.callsign, ...s.others.map((x) => x.callsign)].map((x) => x.short)
      expect(new Set(all).size, all.join()).toBe(all.length)
      expect(all.join()).not.toMatch(/[\d ]/)
    }
  })
  it('takes the callsign of the pilot everywhere, and the default one when it is unknown', () => {
    const as = (name: string) => draw(1, { start: 'parking', from: 'any', traffic: 'none', callsign: { name }, aircraft: 'none' })
    const s = as('Nitro')
    const words = s.fill(anywhere(JSON.stringify(s.texts.steps)), { other: '', where: '' })
    expect(words).toContain('Kobuleti, Nitro, ')
    expect(words).not.toContain('Archer')
    expect(as('Enfield')).toMatchObject({ callsign: { short: 'Archer', spoken: 'Artcheur' }, aircraft: { id: 'a10c' } })
    expect(newFlight('tour-de-piste', Math.random, { start: 'parking', from: 'any', traffic: 'any', callsign: { name: 'Nitro' } }).callsign.short).toBe('Nitro')
  })
  it('comes from where the pilot asks, or from anywhere', () => {
    expect(seeds.every((x) => draw(x, { start: 'arrival', from: 'west', traffic: 'any' }).from === 'west')).toBe(true)
    expect(new Set(seeds.map((x) => draw(x, { start: 'arrival', from: 'any', traffic: 'any' }).from)).size).toBe(4)
  })
  it('always gives the weather at the parking, and not always to an arrival', () => {
    expect(seeds.every((x) => draw(x).weatherKnown)).toBe(true)
    const lost = seeds.filter((x) => !draw(x, { start: 'arrival', from: 'any', traffic: 'any' }).weatherKnown).length
    expect(lost).toBeGreaterThan(40)
    expect(lost).toBeLessThan(100)
  })
})
