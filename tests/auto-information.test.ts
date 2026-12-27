import { describe, expect, it } from 'vitest'
import { exercises } from '../src/data'
import { drawConditions, weatherMessage } from '../src/exercise/conditions'
import { circuitCorners, flyPerfectly } from '../src/exercise/reference'
import { laps } from '../src/exercise/route'
import { everyRunway, inCircuit, loadScenario, runwayDirections, type Scenario } from '../src/exercise/scenario'
import { backToDecision, chooseAction, leaveRadio, messagePassed, skipAhead, startSession, tick, type Session } from '../src/exercise/session'
import {
  compose, finishNow, flyLiveOn, labels, lineOver, nextMessage, nothingLeft, pilotLine, readyToTalk, results, rightMessage, rightMessages, script, sentences, speak,
  startLive, tickLive, wholeRouteOf, type LiveSession,
} from '../src/exercise/live'
import { liveFilm, places, record, resumeFrom, retryIndex, toTheEnd, type Moment } from '../src/exercise/history'
import { legNow, onCrosswind } from '../src/exercise/turn'
import { heightFt, TOUCHDOWN_M, trackOf, turnRadius, warnings, type FlightState, type Warning } from '../src/sim/flight'
import { turnTo } from '../src/sim/geo'

const ID = 'auto-information'
const weather = exercises[ID]!.weather!.value
const s = loadScenario(ID)
const idOf = (sc: Scenario, session: { route: readonly number[]; stepIndex: number }) => sc.exercise.steps[session.route[session.stepIndex]!]!.id
const idsOf = (sc: Scenario, route: readonly number[]) => route.map((x) => sc.exercise.steps[x]!.id)

/** Numbers that look random, always the same. */
function numbers(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

/** Flies step by step. `plan`: what the pilot announces each time the message lets them choose, in order. */
function flySteps(sc: Scenario, plan: string[], visit?: (session: Session) => void): Session {
  const left = [...plan]
  let session = startSession(sc)
  for (;;) {
    visit?.(session)
    if (session.phase === 'finished') return session
    if (session.phase === 'decision') {
      const { options } = sc.exercise.steps[session.route[session.stepIndex]!]!
      session = chooseAction(sc, session, options.find((o) => o.correct)!.id)
    } else if (session.phase === 'radio') {
      const chooses = ['downwind', 'final'].includes(idOf(sc, session))
      session = messagePassed(sc, session, chooses ? left.shift() : undefined)
    } else if (session.phase === 'radioDone') session = leaveRadio(sc, session)
    else session = tick(sc, session)
  }
}

/** Flies in real time. `say` gives the intention of each message that has a choice. Nothing: the message is not passed. */
function flyLive(sc: Scenario, say: (stepId: string, lap: number) => string | undefined, visit?: (session: LiveSession) => void): LiveSession {
  let session = startLive(sc)
  while (session.phase === 'flying') {
    visit?.(session)
    const line = script(sc, wholeRouteOf(sc, session))[session.lineIndex]
    if (session.onAir) session = session.flight.t - session.onAir.t >= 4 ? lineOver(sc, session) : tickLive(sc, session)
    else if (readyToTalk(sc, session) && !session.late && line?.who === 'pilot') {
      const intent = say(sc.exercise.steps[line.id.step]!.id, line.id.lap)
      session = intent === undefined ? tickLive(sc, session) : speak(sc, session, session.lineIndex, rightMessage(sc, line.line, intent))
    } else session = tickLive(sc, session)
  }
  return session
}

const TO_THE_CIRCUIT = ['contact', 'taxi', 'line-up', 'take-off', 'airborne']
const LAP = ['crosswind', 'downwind', 'abeam', 'base', 'final', 'short-final']

describe('the weather', () => {
  const directions = runwayDirections(s.airfield)

  it('gives both runways, and always one that is clearly into the wind', () => {
    const used = new Map<string, number>()
    for (let seed = 1; seed <= 200; seed++) {
      const conditions = drawConditions(weather, directions.map((x) => x.deg), numbers(seed * 7919))
      const sc = loadScenario(ID, conditions)
      const { fromDeg, kt } = conditions.wind
      const off = Math.abs(((directions.find((x) => x.name === sc.runway)!.deg - fromDeg + 540) % 360) - 180)
      expect(off).toBeLessThanOrEqual(weather.offRunwayDeg + 1)
      expect(fromDeg).toBeGreaterThan(0)
      expect(fromDeg).toBeLessThanOrEqual(360)
      expect(kt).toBeGreaterThanOrEqual(weather.windKt[0])
      expect(kt).toBeLessThanOrEqual(weather.windKt[1])
      used.set(sc.runway, (used.get(sc.runway) ?? 0) + 1)
    }
    expect([...used.keys()].sort()).toEqual(['07', '25'])
    expect(Math.min(...used.values())).toBeGreaterThan(50)
  })
  it('gives the same weather again with the same numbers', () => {
    const draw = () => drawConditions(weather, directions.map((x) => x.deg), numbers(5))
    expect(draw()).toEqual(draw())
  })
  it('is written as in DCS', () => {
    const lines = weatherMessage({ wind: { fromDeg: 65, kt: 8 }, temperatureC: 18, dewPointC: 11, qnhHpa: 1016 })
    expect(lines).toEqual(['Vent 065°M @ 8kts', 'CAVOK (aucun nuage sous 5\u00a0000\u00a0ft, visibilité 10\u00a0km ou plus)', 'Température 18°C, point de rosée 11°C', 'QNH 1016Hpa|30.00inHg'])
  })
})

/** Angle between the ground and the line from the aircraft to the place where it lands. */
const slopeDeg = (sc: Scenario, f: FlightState) =>
  (Math.atan2(heightFt(f, sc.world) * 0.3048, TOUCHDOWN_M - inCircuit(sc, f).along) * 180) / Math.PI

describe('the aircraft', () => {
  it('never banks more than 30° in the slow turns, and has room for its half turn', () => {
    const { performance } = s.world
    expect(performance.bankDeg).toBeLessThanOrEqual(30)
    expect(s.spacingM).toBeGreaterThan(2 * turnRadius(220, 30))
  })
  // The strongest wind, on both sides, for both runways.
  const winds = runwayDirections(s.airfield).flatMap(({ name, deg }) =>
    [-weather.offRunwayDeg, 0, weather.offRunwayDeg].map((off) => ({ name, fromDeg: Math.round(deg + off), kt: weather.windKt[1] })))

  it.each(winds)('flies a touch-and-go then a full stop on runway $name, wind $fromDeg / $kt kt', ({ name, ...wind }) => {
    const sc = loadScenario(ID, { wind, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 })
    expect(sc.runway).toBe(name)
    const speeds: Record<string, number> = {}
    const slopes: number[] = []
    const warned = new Set<Warning>()
    let touchdowns = 0
    let before = true
    const watch = ({ flight: f, ...session }: Session | LiveSession) => {
      warnings(f, sc.world.performance).forEach((w) => warned.add(w))
      if (session.phase === 'decision') {
        speeds[idOf(sc, session)] ??= f.speedKt
        if (idOf(sc, session) === 'short-final') slopes.push(slopeDeg(sc, f))
      }
      if (f.onGround && !before) {
        touchdowns++
        expect(inCircuit(sc, f).along).toBeGreaterThan(100)
        expect(inCircuit(sc, f).along).toBeLessThan(900)
        expect(Math.abs(inCircuit(sc, f).out)).toBeLessThan(15)
      }
      if (f.onGround) expect(inCircuit(sc, f).along).toBeLessThan(sc.runwayLengthM + 5)
      before = f.onGround
      // The circuit is on one side of the runway, and as wide as it has to be.
      if (!f.onGround) {
        expect(inCircuit(sc, f).out).toBeGreaterThan(-120)
        expect(inCircuit(sc, f).out).toBeLessThan(sc.spacingM + 400)
      }
    }
    const end = flySteps(sc, ['touch', 'touch', 'stop', 'stop'], watch)
    expect(idsOf(sc, end.route)).toEqual([...TO_THE_CIRCUIT, ...LAP, 'touch-and-go', ...LAP, 'roll-out', 'taxi-back', 'parked'])
    expect(end.scores).toEqual([])
    expect(touchdowns).toBe(2)
    expect([...warned]).toEqual([])
    expect(speeds.abeam).toBeCloseTo(220, 0)
    expect(slopes).toHaveLength(2)
    expect(Math.min(...slopes)).toBeGreaterThan(2.3)
    expect(Math.max(...slopes)).toBeLessThan(3.7)
    expect(speeds.base).toBeCloseTo(180, 0)
    expect(speeds.final).toBeCloseTo(180, 0)
    expect(speeds['short-final']).toBeCloseTo(140, 0)

    touchdowns = 0
    const live = flyLive(sc, (_, lap) => (lap === 1 ? 'touch' : 'stop'), watch)
    expect(live.faults).toEqual([])
    expect(live.route).toEqual(end.route)
    expect(touchdowns).toBe(2)
    expect([...warned]).toEqual([])
  })
  it('flies a normal final, and stops at the parking it left', () => {
    let slope = 0
    const end = flySteps(s, [], (session) => {
      if (session.phase !== 'decision' || idOf(s, session) !== 'short-final') return
      slope = slopeDeg(s, session.flight)
    })
    expect(slope).toBeGreaterThan(2.3)
    expect(slope).toBeLessThan(4)
    const start = startSession(s).flight
    expect(Math.hypot(end.flight.x - start.x, end.flight.y - start.y)).toBeLessThan(5)
    expect(end.flight.speedKt).toBeLessThan(0.5)
  })
})

describe('what the pilot announces', () => {
  it('decides what the aircraft does, as many times as wanted', () => {
    const live = flyLive(s, (_, lap) => (lap < 4 ? 'touch' : 'stop'))
    expect(live.phase).toBe('finished')
    expect(live.faults).toEqual([])
    expect(laps(live.route).at(-1)).toBe(4)
    expect(idsOf(s, live.route).filter((x) => x === 'touch-and-go')).toHaveLength(3)
    expect(results(s, live).every((x) => x.outcome === 'right')).toBe(true)
  })
  it.each([['touch', 'stop', 'roll-out'], ['stop', 'touch', 'touch-and-go']])(
    'may change between the downwind leg and the final: %s, then %s',
    (first, then, step) => {
      const plan = [first, then, 'stop', 'stop']
      expect(idsOf(s, flySteps(s, plan).route)).toContain(step)
      const live = flyLive(s, (id, lap) => (lap > 1 ? 'stop' : id === 'downwind' ? first : then))
      expect(live.faults).toEqual([])
      expect(idsOf(s, live.route)[11]).toBe(step)
    },
  )
  it('keeps the intention of the downwind leg when the final call is forgotten', () => {
    const live = flyLive(s, (id, lap) => (id === 'final' && lap === 1 ? undefined : lap === 1 ? 'touch' : 'stop'))
    expect(idsOf(s, live.route)[11]).toBe('touch-and-go')
    expect(live.faults).toMatchObject([{ kind: 'late', id: { lap: 1 } }])
  })
  it('lands for good when the pilot has announced nothing', () => {
    const live = flyLive(s, (id) => (['downwind', 'final'].includes(id) ? undefined : 'stay'))
    expect(idsOf(s, live.route)[11]).toBe('roll-out')
    expect(live.phase).toBe('finished')
    expect(live.faults).toHaveLength(2)
  })
  it('does not count when the message is wrong or too early', () => {
    let session = startLive(s)
    const downwind = script(s).findIndex((x) => idsOf(s, [x.id.step])[0] === 'downwind')
    session = speak(s, session, downwind, rightMessage(s, pilotLine(s, downwind), 'touch'))
    expect(session.faults).toMatchObject([{ kind: 'early' }])
    expect(session.intent).toBeUndefined()
  })
})

const AIRBORNE = [
  'Kobuleti, Archer, airborne, je reste dans le circuit.', 'Kobuleti, Archer, airborne, je rappelle en sortie de zone.', 'Kobuleti, Archer, airborne.',
]

describe('the messages', () => {
  const pilot = script(s).flatMap((x) => (x.who === 'pilot' ? [x.line] : []))
  const plan = pilot.find((line) => rightMessages(s, line).some((x) => x.intent === 'touch'))!

  it('are the ones of the VEAF, on both runways', () => {
    for (const sc of everyRunway(ID)) {
      const said = script(sc).flatMap((x) => (x.who === 'pilot' ? [rightMessages(sc, x.line).map((m) => m.text)] : []))
      const r = sc.runway
      const side = { '07': 'droite', '25': 'gauche' }[r]
      expect(said).toEqual([
        ['Kobuleti, Archer, un A-10 au parking, bonjour.'],
        // What they will do is optional.
        [`Kobuleti, Archer, je roule pour la ${r}, pour un tour de piste.`, `Kobuleti, Archer, je roule pour la ${r}, pour une sortie par ${{ '07': "l'est", '25': "l'ouest" }[r]}, 2\u00a0000\u00a0ft.`, `Kobuleti, Archer, je roule pour la ${r}.`],
        [`Kobuleti, Archer, point d'attente ${r}, je m'aligne.`],
        [`Kobuleti, Archer, aligné ${r}, je décolle.`],
        AIRBORNE,
        // For who said « airborne » alone.
        ['Kobuleti, Archer, je reste dans le circuit.', 'Kobuleti, Archer, je rappelle en sortie de zone.'],
        // When another aircraft has the next leg.
        [`Kobuleti, Archer, 360 de retardement en vent arrière ${r}.`],
        [`Kobuleti, Archer, vent arrière main ${side} piste ${r}, pour un complet.`, `Kobuleti, Archer, vent arrière main ${side} piste ${r}, pour un toucher.`],
        [`Kobuleti, Archer, 360 de retardement en vent arrière ${r}.`],
        [`Kobuleti, Archer, base main ${side} piste ${r}.`],
        [`Kobuleti, Archer, finale ${r}, pour un complet.`, `Kobuleti, Archer, finale ${r}, pour un toucher.`],
        // Both in one message, or one after the other.
        ['Kobuleti, Archer, piste dégagée.', 'Kobuleti, Archer, piste dégagée, je roule pour le parking.'],
        ['Kobuleti, Archer, je roule pour le parking.'],
        ['Kobuleti, Archer, au parking, je coupe, je quitte la fréquence, au revoir.'],
      ])
    }
  })
  it.each(['airborne', 'touch-and-go'])('« airborne » is mandatory, and the intention is not: %s', (step) => {
    const line = s.texts.steps[step]!.radio![0]!
    if (line.who !== 'pilot') throw new Error('Not for the pilot')
    const [station, callsign, airborne, stay, leave] = labels(s, line) as [string, string, string, string, string]
    expect(airborne).toBe('airborne')
    expect(rightMessages(s, line).map((x) => x.text)).toEqual(AIRBORNE)
    expect(compose(s, line, [station, callsign, airborne, stay, leave]).problems?.whys).toHaveLength(1)
    expect(compose(s, line, [station, callsign, airborne, stay])).toEqual(rightMessages(s, line)[0])
    expect(compose(s, line, [station, callsign, airborne])).toEqual(rightMessages(s, line)[2])
    expect(compose(s, line, [station, callsign, stay]).problems?.missing).toEqual(['Position'])
    expect(compose(s, line, [callsign, airborne])).toEqual({ text: 'Archer, airborne.', intent: null })
    expect(compose(s, line, [station, airborne, callsign]).problems?.order).toBe(true)
    expect(sentences(s, line).find((x) => x.text === 'Kobuleti, Archer, je reste dans le circuit.')?.problems).toBeDefined()
  })
  it('« airborne » alone keeps the aircraft in the circuit, after the take-off and after a touch', () => {
    let session = startLive(s)
    while (session.phase === 'flying') {
      if (session.onAir) session = lineOver(s, session)
      else if (session.openSinceT === undefined) session = tickLive(s, session)
      else {
        const line = pilotLine(s, session.lineIndex, wholeRouteOf(s, session))
        if (line.optional) {
          session = tickLive(s, session)
          continue
        }
        const alone = rightMessages(s, line).find((x) => x.intent === null)
        const lap = laps(session.route).at(-1)
        session = speak(s, session, session.lineIndex, alone ?? rightMessage(s, line, lap === 1 ? 'touch' : 'stop'))
      }
    }
    expect(session.log.filter((x) => x.text === 'Kobuleti, Archer, airborne.')).toHaveLength(2)
    expect(session.faults).toEqual([])
    expect(idsOf(s, session.route)).toEqual([...TO_THE_CIRCUIT, ...LAP, 'touch-and-go', ...LAP, 'roll-out', 'taxi-back', 'parked'])
  })
  it('« airborne » alone is kept as said, step by step', () => {
    let session = startSession(s)
    while (idOf(s, session) !== 'crosswind') {
      if (session.phase === 'decision') session = chooseAction(s, session, s.exercise.steps[session.route[session.stepIndex]!]!.options.find((o) => o.correct)!.id)
      else if (session.phase === 'radio') session = messagePassed(s, session, idOf(s, session) === 'airborne' ? null : undefined)
      else if (session.phase === 'radioDone') session = leaveRadio(s, session)
      else session = tick(s, session)
    }
    expect(session.log.at(-1)).toMatchObject({ who: 'pilot', text: 'Kobuleti, Archer, airborne.' })
    expect(session.intent).toBeUndefined()
  })
  it('have no tower to answer them', () => {
    expect(Object.values(s.texts.steps).flatMap((x) => x.radio ?? []).every((x) => x.who === 'pilot')).toBe(true)
  })
  it('accept both intentions, chosen or composed, but not at the same time', () => {
    expect(sentences(s, plan).filter((x) => !x.problems && !x.turn)).toEqual(rightMessages(s, plan))
    const [station, callsign, position, short, stop, touch] = labels(s, plan) as [string, string, string, string, string, string]
    expect(compose(s, plan, [station, callsign, short, touch])).toMatchObject({ intent: 'touch' })
    expect(compose(s, plan, [station, callsign, position, touch])).toEqual(rightMessages(s, plan)[1])
    expect(compose(s, plan, [station, callsign, position, stop])).toEqual(rightMessages(s, plan)[0])
    expect(compose(s, plan, [station, callsign, position]).problems?.missing).toEqual(['Intention'])
    expect(compose(s, plan, [station, callsign, position, stop, touch]).problems?.whys).toHaveLength(1)
    expect(compose(s, plan, [callsign, station, position, stop]).problems?.order).toBe(true)
  })
  it('never have the same label twice, nor a right sentence among the wrong ones', () => {
    for (const line of pilot) {
      expect(new Set(labels(s, line)).size).toBe(labels(s, line).length)
      expect(new Set(sentences(s, line).map((x) => x.text)).size).toBe(sentences(s, line).length)
    }
  })
  it('« piste dégagée » is too early on the runway', () => {
    let session = startLive(s)
    flyLive(s, () => 'stop', (x) => {
      if (idOf(s, x) === 'roll-out' && !x.onAir && x.openSinceT === undefined && session.stepIndex === 0) session = x
    })
    const index = nextMessage(s, session)!
    session = speak(s, session, index, rightMessage(s, pilotLine(s, index)))
    expect(session.log.at(-1)!.text).toContain('piste dégagée')
    expect(session.faults).toMatchObject([{ kind: 'early' }])
  })
})

describe('a call made while arriving', () => {
  it.each(everyRunway(ID).map((sc) => [sc.runway, sc] as const))('is accepted a little ahead, and the aircraft does not hurry, runway %s', (_, sc) => {
    const said: Record<string, FlightState> = {}
    const ordered: Record<string, FlightState> = {}
    let before: LiveSession | undefined
    const end = flyLive(sc, (_id, lap) => (lap === 1 ? 'touch' : 'stop'), (x) => {
      const line = x.onAir && script(sc, wholeRouteOf(sc, x))[x.onAir.line]
      if (line) said[`${sc.exercise.steps[line.id.step]!.id} ${line.id.lap}`] ??= x.flight
      if (x.ordered && !(before?.ordered && before.stepIndex === x.stepIndex)) ordered[`${idOf(sc, x)} ${laps(x.route).at(-1)}`] ??= x.flight
      before = x
    })
    expect(end.faults).toEqual([])
    const out = (f: FlightState) => Math.abs(inCircuit(sc, f).out)
    // Still taxiing, past the last turn; then on the runway, before the line; then as soon as the wheels leave the ground.
    expect(said['line-up 1']!.speedKt).toBeGreaterThan(5)
    expect(out(said['line-up 1']!)).toBeLessThan(150)
    expect(out(said['take-off 1']!)).toBeGreaterThan(20)
    expect(out(said['take-off 1']!)).toBeLessThan(30)
    for (const call of ['airborne 1', 'touch-and-go 1']) expect(heightFt(said[call]!, sc.world)).toBeLessThan(25)
    // Out of the turn, wings almost level.
    for (const [call, deg] of [['downwind 1', 180], ['base 1', 270], ['final 1', 0]] as const) {
      const track = trackOf(said[call]!, sc.world.wind)
      expect(Math.abs(turnTo(track, sc.world.runway.deg + deg * sc.circuitSign)), call).toBeLessThan(11)
    }
    // Not before the aircraft has left the runway.
    expect(out(said['roll-out 2']!)).toBeGreaterThanOrEqual(30)
    // The orders wait for their own event.
    expect(ordered['line-up 1']!.speedKt).toBeLessThan(0.5)
    expect(out(ordered['take-off 1']!)).toBeLessThan(3)
    expect(heightFt(ordered['airborne 1']!, sc.world)).toBeGreaterThanOrEqual(50)
    expect(-inCircuit(sc, ordered['base 1']!).along).toBeGreaterThanOrEqual(out(ordered['base 1']!) - 30)
  })
  it.each(['contact', 'roll-out'])('is accepted as soon as the message before is over: %s', (first) => {
    let session = startLive(s)
    let over: LiveSession | undefined
    flyLive(s, () => 'stop', (x) => {
      if (over || idOf(s, x) !== first || !x.onAir || x.flight.t - x.onAir.t < 4) return
      over = lineOver(s, x)
    })
    session = over!
    const index = nextMessage(s, session)!
    session = speak(s, session, index, rightMessage(s, pilotLine(s, index, wholeRouteOf(s, session))))
    expect(session.onAir?.passed).toBe(true)
    expect(session.faults).toEqual([])
  })
  it('is too early before that, and keeps its whole time after the aircraft has arrived', () => {
    let session = startLive(s)
    let taxiing: LiveSession | undefined
    let arrived: LiveSession | undefined
    let late: LiveSession | undefined
    flyLive(s, (id) => (id === 'line-up' ? undefined : 'stop'), (x) => {
      if (x.stepIndex === 1 && x.ordered && x.flight.speedKt > 10) taxiing ??= x
      if (x.stepIndex === 2) arrived ??= x
      if (x.late) late ??= x
    })
    session = taxiing!
    const index = nextMessage(s, session)!
    session = speak(s, session, index, rightMessage(s, pilotLine(s, index)))
    expect(session.faults).toMatchObject([{ kind: 'early' }])
    expect(late!.flight.t - arrived!.flight.t).toBeCloseTo(30, 0)
  })
})

describe('the shape of the circuit', () => {
  const winds = runwayDirections(s.airfield).flatMap(({ deg }) =>
    [-weather.offRunwayDeg, 0, weather.offRunwayDeg].map((off) => ({ fromDeg: Math.round(deg + off), kt: weather.windKt[1] })))
  it.each(winds)('is a rectangle: straight in the crosswind and in the base leg, wind $fromDeg / $kt kt', (wind) => {
    const sc = loadScenario(ID, { wind, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 })
    const straight = { crosswind: 0, base: 0 }
    let before: Session | undefined
    flySteps(sc, [], (x) => {
      const leg = legNow(sc, x.flight) ?? (onCrosswind(sc, x.flight) ? 'crosswind' : undefined)
      const turned = before && Math.abs(x.flight.headingDeg - before.flight.headingDeg)
      if (before && turned! < 0.01 && x.flight.t > before.flight.t && (leg === 'crosswind' || leg === 'base')) straight[leg] += Math.hypot(x.flight.x - before.flight.x, x.flight.y - before.flight.y)
      before = x
    })
    expect(straight.crosswind).toBeGreaterThan(700)
    expect(straight.base).toBeGreaterThan(700)
  })
  it.each(everyRunway(ID).map((sc) => [sc.runway, sc] as const))('is drawn as a rectangle, with the aircraft close to it, runway %s', (_, sc) => {
    const corners = circuitCorners(sc).map((p) => inCircuit(sc, p))
    const [far, near] = [corners[0]!.along, corners[3]!.along]
    expect(far).toBeGreaterThan(sc.runwayLengthM)
    expect(near).toBeLessThan(-sc.spacingM)
    corners.forEach((c, i) => {
      expect(c.along).toBeCloseTo(i < 2 ? far : near, 3)
      expect(c.out).toBeCloseTo(i === 1 || i === 2 ? sc.spacingM : 0, 3)
    })
    // Off the rectangle in the turns only: by less than a mile, and never far outside.
    for (const p of flyPerfectly(sc).trail) {
      const { along, out } = inCircuit(sc, p)
      expect(Math.min(far - along, along - near, Math.abs(out), Math.abs(sc.spacingM - out))).toBeLessThan(0.8 * 1852)
      expect(out).toBeLessThan(sc.spacingM + 200)
    }
  })
  it('fits on the map, with its rivers all around', () => {
    const points = s.map.rivers.flat()
    const ends = s.airfield.runway.value.ends
    // 3 NM of circuit and the room for a turn, in degrees.
    const lat = 9000 / 111_000
    expect(Math.min(...points.map((x) => x[0]))).toBeLessThan(ends[0].lat - lat)
    expect(Math.min(...points.map((x) => x[1]))).toBeLessThan(ends[0].lon - lat)
    expect(Math.max(...points.map((x) => x[1]))).toBeGreaterThan(ends[1].lon + lat)
  })
})

describe('the final call', () => {
  const winds = runwayDirections(s.airfield).flatMap(({ deg }) => weather.windKt.flatMap((kt) =>
    [-weather.offRunwayDeg, 0, weather.offRunwayDeg].map((off) => ({ fromDeg: Math.round(deg + off), kt }))))

  it.each(winds)('is made out of the last turn, for 30 seconds at least: wind $fromDeg / $kt kt', (wind) => {
    const sc = loadScenario(ID, { wind, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 })
    let opened: LiveSession | undefined
    let closed: LiveSession | undefined
    flyLive(sc, (id) => (id === 'final' ? undefined : 'stop'), (x) => {
      const line = script(sc, wholeRouteOf(sc, x))[x.lineIndex]
      if (!line || sc.exercise.steps[line.id.step]!.id !== 'final' || x.openSinceT === undefined) return
      if (x.late) closed ??= x
      else opened ??= x
    })
    expect(closed!.flight.t - opened!.flight.t).toBeGreaterThan(30)
    // Almost on the runway line. The aircraft comes down later.
    expect(inCircuit(sc, opened!.flight).out).toBeLessThan(400)
    expect(opened!.pending).toMatchObject({ at: 'descentPoint', orders: [{ do: 'land' }] })
    expect(Math.abs(((opened!.flight.headingDeg - sc.world.runway.deg + 540) % 360) - 180)).toBeLessThan(17)
  })
})

describe('another try after a wrong message', () => {
  /** Flies to the message of this step, always talking at once, and gets it wrong at once. */
  function wrongAtOnce(stepId: string, delayS = 0) {
    let film: Moment<LiveSession>[] = []
    let session = startLive(s)
    const to = (next: LiveSession) => { session = next; film = liveFilm.record(film, next) }
    to(session)
    for (;;) {
      const line = script(s, wholeRouteOf(s, session))[session.lineIndex]
      const open = line?.who === 'pilot' && !session.onAir && session.openSinceT !== undefined
      const here = open && s.exercise.steps[line.id.step]!.id === stepId
      if (session.onAir) to(session.flight.t - session.onAir.t >= 4 ? lineOver(s, session) : tickLive(s, session))
      else if (here && session.flight.t - session.openSinceT! >= delayS) break
      else if (open && !here) to(speak(s, session, session.lineIndex, rightMessage(s, line.line, 'stop')))
      else to(tickLive(s, session))
    }
    const index = session.lineIndex
    const wrong = () => sentences(s, pilotLine(s, index, wholeRouteOf(s, session))).find((x) => x.problems)!
    to(speak(s, session, index, wrong()))
    const retry = () => {
      film = liveFilm.resumeFrom(film, retryIndex(film, session.faults.at(-1)!.backToT))
      session = film.at(-1)!.session
      return session
    }
    return { index, retry, again: () => to(speak(s, session, index, wrong())), run: (seconds: number) => {
      const { t } = session.flight
      while (session.flight.t < t + seconds) to(session.onAir && session.flight.t - session.onAir.t >= 4 ? lineOver(s, session) : tickLive(s, session))
    } }
  }
  it('comes back after the last message, for one that was forgotten right behind it', () => {
    let film: Moment<LiveSession>[] = []
    let x = startLive(s)
    const to = (next: LiveSession) => { x = next; film = liveFilm.record(film, next) }
    to(x)
    while (x.openSinceT === undefined || x.flight.t < 1) to(tickLive(s, x))
    to(speak(s, x, 0, rightMessage(s, pilotLine(s, 0, wholeRouteOf(s, x)))))
    while (!x.faults.length) to(x.onAir && x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x))
    expect(x.faults[0]).toMatchObject({ kind: 'late', line: 1 })
    const back = film[retryIndex(film, x.faults[0]!.backToT)]!.session
    usable(back, 1)
    expect(back.log).toHaveLength(1)
  })
  const usable = (x: LiveSession, index: number) => {
    expect(x.onAir).toBeUndefined()
    expect(x.lineIndex).toBe(index)
    expect(x.openSinceT).toBeDefined()
    const said = speak(s, x, index, rightMessage(s, pilotLine(s, index, wholeRouteOf(s, x)), 'stop'))
    expect(said.onAir?.passed).toBe(true)
    expect(said.faults).toEqual(x.faults)
  }

  it.each(['contact', 'taxi', 'roll-out', 'taxi-back', 'parked'].flatMap((id) => [0, 0.5, 3].map((delay) => [id, delay] as const)))(
    '%s, wrong %s s after its window opens: the right one is accepted at once',
    (id, delay) => {
      const flown = wrongAtOnce(id, delay)
      usable(flown.retry(), flown.index)
      // Wrong again at once, then heard to its end and wrong again: still the same place to go back to.
      flown.again()
      usable(flown.retry(), flown.index)
      flown.again()
      flown.run(4.2)
      flown.again()
      usable(flown.retry(), flown.index)
    },
  )
})

describe('the ground', () => {
  it('nobody moves before the end of the announcement, and the pilot has the time to read the weather', () => {
    let moved = 0
    flyLive(s, () => 'stop', (x) => {
      if (!moved && x.flight.speedKt > 0) moved = x.stepIndex
      if (!moved) return
      expect(x.log.length).toBeGreaterThanOrEqual(2)
    })
    expect(moved).toBe(1)
  })
  it('goes on without the message when it is forgotten', () => {
    const live = flyLive(s, () => undefined)
    expect(live.phase).toBe('finished')
    expect(live.faults.every((x) => x.kind === 'late')).toBe(true)
    expect(live.faults).toHaveLength(11)
  })
  it('lets the pilot read the results once everything is said', () => {
    let first: LiveSession | undefined
    const end = flyLive(s, () => 'stop', (x) => {
      if (nothingLeft(s, x)) first ??= x
      else expect(finishNow(s, x)).toBe(x)
    })
    expect(finishNow(s, first!).phase).toBe('finished')
    expect(results(s, finishNow(s, first!))).toEqual(results(s, end))
  })
})

describe('mistakes', () => {
  const decisions = new Map<typeof s, Map<string, Session>>()
  /** The session at the first decision of this step. One flight goes through them all. */
  function at(stepId: string, sc = s) {
    let found = decisions.get(sc)
    if (!found) {
      const first = (found = new Map<string, Session>())
      decisions.set(sc, first)
      flySteps(sc, ['touch', 'touch', 'stop', 'stop'], (x) => {
        if (x.phase === 'decision' && !first.has(idOf(sc, x))) first.set(idOf(sc, x), x)
      })
    }
    return found.get(stepId)!
  }
  function mistake(stepId: string, optionId: string, sc = s) {
    const before = at(stepId, sc)
    let session = chooseAction(sc, before, optionId)
    const seen = new Set<Warning>()
    while (session.phase === 'consequence') {
      session = tick(sc, session)
      warnings(session.flight, sc.world.performance).forEach((w) => seen.add(w))
    }
    return { before, after: session, seen, where: inCircuit(sc, session.flight), height: heightFt(session.flight, sc.world) }
  }

  it('are all explained, and lead back to the same place', () => {
    // The ones of a departure and of an arrival: see arrival.test.ts.
    for (const step of s.exercise.steps.filter((x) => at(x.id))) {
      for (const option of step.options.filter((o) => !o.correct)) {
        const { before, after } = mistake(step.id, option.id)
        expect(after.phase, `${step.id}/${option.id}`).toBe('correction')
        expect(backToDecision(after).flight).toEqual(before.flight)
      }
    }
  })
  // The texts claim these consequences: the flight model must really produce them.
  it.each(everyRunway(ID).map((sc) => [sc.runway, sc] as const))('show what the explanations say, runway %s', (_, sc) => {
    const m = (step: string, option: string) => mistake(step, option, sc)
    expect(m('contact', 'roll').after.flight.speedKt).toBeGreaterThan(5)
    expect(m('taxi', 'downwind').where.along).toBeGreaterThan(sc.runwayLengthM / 2 + 200)
    expect(m('line-up', 'silent').after.flight.speedKt).toBeGreaterThan(40)
    expect(m('take-off', 'pull-early').after.flight.onGround).toBe(true)
    expect(m('take-off', 'full-flaps').seen).toContain('flaps')
    expect(m('airborne', 'early-turn').height).toBeLessThan(sc.patternAltitudeFt - 400)
    expect(m('airborne', 'stay-low').height).toBeLessThan(400)
    expect(m('crosswind', 'wrong-side').where.out).toBeLessThan(-1000)
    expect(m('crosswind', 'level-off').height).toBeLessThan(1000 - 100)
    expect(m('downwind', 'keep-climbing').height).toBeGreaterThan(1000 + 400)
    expect(m('downwind', 'go-on').where.out).toBeGreaterThan(sc.spacingM + 1500)
    expect(m('base', 'too-low').height).toBeLessThan(700)
    expect(m('abeam', 'flaps-first').seen).toContain('flaps')
    expect(m('abeam', 'turn-now').where.out).toBeLessThan(sc.spacingM / 2)
    expect(m('final', 'late').where.out).toBeLessThan(-300)
    expect(m('final', 'too-fast').seen).toContain('flaps')
    expect(m('final', 'too-slow').seen).toContain('stall')
    expect(m('short-final', 'pull-up').seen).toContain('stall')
    expect(m('short-final', 'dive').after.flight.speedKt).toBeGreaterThan(150)
    expect(m('touch-and-go', 'full-flaps').seen).toContain('flaps')
    expect(m('touch-and-go', 'brake').after.flight.speedKt).toBeLessThan(60)
    expect(m('roll-out', 'go').after.flight.onGround).toBe(false)
    expect(Math.abs(m('roll-out', 'stop').where.out)).toBeLessThan(15)
    expect(m('roll-out', 'stop').after.flight.speedKt).toBe(0)
    expect(m('taxi-back', 'runway').where.out ** 2).toBeLessThan(40 ** 2)
  })
})

describe('the film of several laps', () => {
  function film(plan: string[]) {
    let all: Moment[] = []
    flySteps(s, plan, (x) => (all = record(all, x)))
    return all
  }
  const plan = ['touch', 'touch', 'touch', 'touch', 'stop', 'stop']
  const flown = film(plan)

  it('has one place on the bar for each step gone through', () => {
    const where = places(flown)
    where.slice(1).forEach((place, i) => expect(place).toBeGreaterThan(where[i]!))
    expect(where.at(-1)).toBe(flown.at(-1)!.session.route.length)
  })
  it('announces something else after going back, and forgets the laps that follow', () => {
    // Back to the first final call.
    const index = flown.findIndex(({ session }) => session.phase === 'radio' && idOf(s, session) === 'final')
    let session = resumeFrom(flown, index).at(-1)!.session
    session = skipAhead(s, leaveRadio(s, messagePassed(s, session, 'stop')))
    const whole = toTheEnd(s, record(resumeFrom(flown, index), session))
    expect(laps(whole.at(-1)!.session.route).at(-1)).toBe(1)
    expect(idsOf(s, whole.at(-1)!.session.route).slice(-3)).toEqual(['roll-out', 'taxi-back', 'parked'])
  })
  it('keeps a mistake made in a lap that no longer exists', () => {
    let all: Moment<LiveSession>[] = []
    const missed = flyLive(s, (id, lap) => (id === 'base' && lap === 2 ? undefined : lap === 1 ? 'touch' : 'stop'), (x) => (all = liveFilm.record(all, x)))
    all = liveFilm.record(all, missed)
    const index = all.findIndex(({ session: x }) => idOf(s, x) === 'final')
    let { session } = liveFilm.resumeFrom(all, index).at(-1)!
    while (session.openSinceT === undefined) session = tickLive(s, session)
    session = speak(s, session, session.lineIndex, rightMessage(s, pilotLine(s, session.lineIndex, wholeRouteOf(s, session)), 'stop'))
    const end = flyLiveOn(s, session)
    expect(laps(end.route).at(-1)).toBe(1)
    const faulty = results(s, end).filter((x) => x.outcome === 'faulty')
    expect(faulty).toHaveLength(1)
    expect(faulty[0]).toMatchObject({ id: { lap: 2 }, faults: [{ kind: 'late' }] })
    expect(faulty[0]!.line).toBeUndefined()
  })
  it('flies the reference to a full stop', () => {
    expect(idsOf(s, flyPerfectly(s).route)).toEqual([...TO_THE_CIRCUIT, ...LAP, 'roll-out', 'taxi-back', 'parked'])
  })
})
