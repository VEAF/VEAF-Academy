import { describe, expect, it } from 'vitest'
import { directions, fromField } from '../src/exercise/arrival'
import { rightWords } from '../src/components/titles'
import { closestIsBest, MOST_CHOICES, offeredAt } from '../src/exercise/direction'
import { comeBack, compose, dueIntent, labels, lineNow, lineOver, readyToTalk, results, rightMessage, rightMessages, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { reached } from '../src/exercise/events'
import { knowsRunway } from '../src/exercise/route'
import { callsignOf, inCircuit, initialFt, loadScenario, newFlight, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import type { PilotLine } from '../src/data/schema'
import { turnNow } from '../src/exercise/traffic'
import { warnings } from '../src/sim/flight'
import { inside } from '../src/sim/geo'

const ID = 'auto-information'
const NM = 1852
const field = loadScenario(ID).airfield
const nobody: Flight['others'] = []
const ninja: Flight['others'] = [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 0, s: 10 } }]

function flight(runway: string, other: Partial<Flight> = {}): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg), kt: 15 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  return loadScenario(ID, conditions, { start: 'arrival', weatherKnown: true, others: nobody, points: true, ...other })
}
const idOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const ids = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
const raw = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine
const at = (s: Scenario, name: string) => s.chart!.points.find((x) => x.name === name)!
const closest = (x: { trail: readonly { x: number; y: number }[] }, p: { x: number; y: number }) => Math.min(...x.trail.map((y) => Math.hypot(y.x - p.x, y.y - p.y)))

type Plan = Record<string, string>
const LAND: Plan = { downwind: 'stop', final: 'stop', break: 'stop', 'descend-downwind': 'stop', 'direct-final': 'stop' }

/** Flies in real time, without a mistake, up to the end or to the way out of the zone. */
function flyLive(s: Scenario, plan: Plan, visit?: (x: LiveSession) => void, x = startLive(s)): LiveSession {
  const said = { ...LAND, ...plan }
  while (x.phase === 'flying') {
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const step = idOf(s, { route, stepIndex: script(s, route)[x.lineIndex]!.stepIndex })
      const now = lineNow(s, x)
      x = speak(s, x, x.lineIndex, rightMessage(s, now, dueIntent(s, x) === 'delay' ? 'delay' : said[step], turnNow(s, now, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
  }
  return x
}

function flySteps(s: Scenario, plan: Plan, x = steps.startSession(s)): steps.Session {
  const said = { ...LAND, ...plan }
  while (x.phase !== 'finished') {
    if (x.phase === 'decision') x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
    else if (x.phase === 'radio') x = steps.messagePassed(s, x, said[idOf(s, x)])
    else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
    else x = steps.tick(s, x)
    if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
  }
  return x
}

const ENTRIES = { '07': ['Black Sea', 'South'], '25': ['North-East', 'East'] }
const EXITS = { '07': ['North-East', 'East'], '25': ['Black Sea', 'South'] }
/** A pilot says a compass point in French. The chart keeps its own name. */
const SAID: Record<string, string> = { 'Black Sea': 'Black Sea', 'North-East': 'Nord-Est', East: 'Est', South: 'Sud' }
const RUNWAYS = ['07', '25'] as const

describe('an arrival by the reporting points', () => {
  const ways = RUNWAYS.flatMap((runway) => ENTRIES[runway].flatMap((point) => directions.map((from) => [runway, point, from] as const)))
  it.each(ways)('runway %s by %s, from the %s: around the zone, then above the point, never too high', (runway, point, from) => {
    const s = flight(runway, { from })
    let entered: { x: number; y: number } | undefined
    const end = flyLive(s, { 'entry-point': point, 'to-point': 'downwind' }, (x) => {
      if (!entered && inside(s.zone!.corners, x.flight)) entered = x.flight
      expect(x.flight.altitudeFt).toBeLessThanOrEqual(s.transitMaxFt! + 10)
    })
    expect(end.faults).toEqual([])
    expect(ids(s, end).slice(0, 3)).toEqual(['entry-point', 'to-point', 'join-downwind'])
    expect(ids(s, end).at(-1)).toBe('taxi-back')
    expect(results(s, end).every((x) => x.outcome === 'right')).toBe(true)
    expect(closest(end, at(s, point))).toBeLessThan(NM)
    // Into the zone on the side of the point, not somewhere else on the way to it.
    expect(Math.hypot(entered!.x - at(s, point).x, entered!.y - at(s, point).y)).toBeLessThan(5 * NM)
    expect(end.log.map((x) => x.text)).toContain(`Kobuleti, Archer, un A-10 au point d'entrée ${SAID[point]}, je rappelle en début de vent arrière ${runway}.`)
  })
  it('joins in every way from every point, in both modes', () => {
    for (const runway of RUNWAYS) for (const point of ENTRIES[runway]) for (const way of ['base', 'final', 'break', 'overhead']) {
      // The base leg is on the side of the circuit: the other way is a mistake, explained.
      if (way === 'base' && ['Black Sea', 'North-East'].includes(point)) continue
      const s = flight(runway, { from: 'south' })
      const plan = { 'entry-point': point, 'to-point': way, overhead: 'downwind' }
      const end = flyLive(s, plan, (x) => expect(warnings(x.flight, s.world.performance), `${runway} ${point} ${way}`).toEqual([]))
      expect(end.faults, `${runway} ${point} ${way}`).toEqual([])
      expect(ids(s, end).at(-1)).toBe('taxi-back')
      expect(ids(s, flySteps(s, plan))).toEqual(ids(s, end))
    }
  })
  it('explains a point of the other runway, when the pilot can know which one is in use', () => {
    for (const runway of RUNWAYS) for (const other of [{}, { weatherKnown: false, others: ninja }]) {
      const s = flight(runway, other)
      const line = raw(s, 'entry-point')
      const all = sentences(s, line)
      for (const { name: point, said } of s.chart!.points) {
        const message = all.find((x) => x.text.endsWith(`je rappelle au point d'entrée ${said}.`))!
        const why = message.problems?.whys[0]
        if (ENTRIES[runway].includes(point)) expect(why).toBeUndefined()
        else expect(why).toContain(`entrez par ${ENTRIES[runway].map((x) => SAID[x]).join(' ou ')}`)
        const composed = compose(s, line, ['Kobuleti', 'Archer', 'un A-10 en arrivée', `je rappelle au point d'entrée ${said}`])
        expect(composed.problems?.whys[0]).toBe(why)
      }
    }
  })
  it('accepts every point when nothing tells the runway, and the chart does not give it away', () => {
    const s = flight('07', { weatherKnown: false })
    const line = raw(s, 'entry-point')
    expect(sentences(s, line).filter((x) => !x.problems)).toHaveLength(4)
    const end = flyLive(s, { 'entry-point': 'East', 'to-point': 'overhead', overhead: 'downwind' }, (x) => {
      if (['entry-point', 'to-point'].includes(idOf(s, x))) expect(knowsRunway(s, x.route)).toBe(false)
    })
    expect(end.faults).toEqual([])
    expect(ids(s, end).slice(0, 4)).toEqual(['entry-point', 'to-point', 'overhead', 'join-downwind'])
  })
  it('goes by a point of the runway in use when the pilot says nothing', () => {
    const s = flight('07', { from: 'south' })
    let x = startLive(s)
    while (idOf(s, x) !== 'overhead') x = tickLive(s, x)
    expect(x.faults.map((f) => f.kind)).toEqual(['late', 'late'])
    expect(closest(x, at(s, 'Black Sea'))).toBeLessThan(NM)
  })
  it('works with somebody in the circuit', () => {
    for (const runway of RUNWAYS) {
      const s = flight(runway, { others: ninja })
      const end = flyLive(s, { 'entry-point': ENTRIES[runway][1]!, 'to-point': 'downwind' })
      expect(end.faults).toEqual([])
      expect(ids(s, end).at(-1)).toBe('taxi-back')
    }
  })
})

describe('an arrival by the reporting points, when nothing gives the runway', () => {
  it.each([['north', 'Black Sea'], ['east', 'East'], ['south', 'South']] as const)('shows the closest point from the %s, and still accepts the others', (from, point) => {
    const s = flight('07', { weatherKnown: false, from })
    const x = startLive(s)
    const line = lineNow(s, x)
    expect(closestIsBest(s, line)).toBe(true)
    const rights = rightMessages(s, line)
    expect(rights.map((m) => m.intent).toSorted()).toEqual(['Black Sea', 'East', 'North-East', 'South'])
    const away = rights.map((m) => at(s, m.intent!)).map((p) => Math.hypot(p.x - x.flight.x, p.y - x.flight.y))
    expect(away).toEqual(away.toSorted((a, b) => a - b))
    expect(rights[0]!.intent).toBe(point)
    expect(rightWords(rights, undefined, true)).toBe(rights[0]!.text)
    // A pilot who has chosen another one sees their own.
    expect(rightWords(rights, rights[2]!.intent, true)).toBe(rights[2]!.text)
    for (const m of rights) expect(speak(s, x, x.lineIndex, m).faults).toEqual([])
    // Step by step, the app takes the closest one too.
    expect(flySteps(s, {}).log.map((l) => l.text)).toContain(rights[0]!.text)
    expect(s.texts.noRunway!.value).toContain('Prenez le point le plus proche, puis passez verticale terrain')
  })
  it('says nothing of it when the weather or somebody else gives the runway', () => {
    for (const other of [{}, { weatherKnown: false, others: ninja }]) {
      const s = flight('07', other)
      expect(closestIsBest(s, lineNow(s, startLive(s)))).toBe(false)
    }
  })
})

describe('from above the airfield to the initial point', () => {
  const ways = RUNWAYS.flatMap((runway) => [true, false].flatMap((points) => ([0, 3] as const).map((wingmen) => [runway, points, wingmen] as const)))
  it.each(ways)('stays above the zone, then comes down in time: runway %s, by the points: %s, %i wingmen', (runway, points, wingmen) => {
    for (const from of directions) {
      const s = flight(runway, { points, wingmen, from })
      const high = points ? 3000 : s.patternAltitudeFt + 2000
      let over = 0
      let initial = 0
      let steepest = 0
      let descent = 0
      let startsAt: { along: number; t: number } | undefined
      flyLive(s, { arrival: 'overhead', 'to-point': 'overhead', overhead: 'break' }, ({ flight: f, orders, route }) => {
        const here = ids(s, { route })
        if (here.includes('break')) return
        if (reached(s, f, orders, 'overField') && here.at(-1) === 'overhead') over ||= f.altitudeFt
        if (!here.includes('leave-to-initial')) return
        const { along } = inCircuit(s, f)
        if (here.at(-1) === 'leave-to-initial') {
          if (f.verticalFpm < -100) startsAt ??= { along, t: f.t }
          if (!startsAt) expect(f.altitudeFt).toBeGreaterThan(high - 50)
          steepest = Math.min(steepest, f.verticalFpm)
        } else if (!initial) {
          initial = f.altitudeFt
          descent = f.t - startsAt!.t
        }
      })
      expect(Math.abs(over - high), from).toBeLessThan(60)
      expect(Math.abs(initial - initialFt(s)), from).toBeLessThan(60)
      expect(steepest, from).toBeGreaterThan(-2600)
      expect(descent, from).toBeGreaterThan(40)
      expect(descent, from).toBeLessThan(60)
    }
  })
})

describe('a departure by the reporting points', () => {
  it('goes out by each point of the runway, says where it is, and may come back by another one', () => {
    for (const runway of RUNWAYS) for (const point of EXITS[runway]) {
      const s = flight(runway, { start: 'parking' })
      const plan = { airborne: 'leave', 'exit-point': point, 'entry-point': ENTRIES[runway][0]!, 'to-point': 'downwind' }
      const end = flyLive(s, plan, (x) => expect(x.flight.altitudeFt).toBeLessThanOrEqual(s.transitMaxFt! + 10))
      expect(end.faults).toEqual([])
      expect(ids(s, end).slice(-3)).toEqual(['airborne', 'exit-point', 'to-exit'])
      expect(end.log.at(-1)!.text).toBe(`Kobuleti, Archer, au point de sortie ${SAID[point]}, je quitte la zone, je quitte la fréquence.`)
      expect(closest(end, at(s, point))).toBeLessThan(2 * NM)
      const back = flyLive(s, plan, undefined, comeBack(s, end))
      expect(back.faults).toEqual([])
      expect(ids(s, back)).toContain('entry-point')
      expect(ids(s, back).at(-1)).toBe('taxi-back')
      const out = flySteps(s, plan)
      expect(ids(s, out)).toEqual(ids(s, end))
      expect(ids(s, flySteps(s, plan, steps.comeBack(s, out))).at(-1)).toBe('taxi-back')
    }
  })
  it('explains a point where the chart does not go after this take-off', () => {
    const s = flight('07', { start: 'parking' })
    const wrong = sentences(s, raw(s, 'exit-point')).find((x) => x.text.endsWith('je rappelle au point de sortie Sud.'))!
    expect(wrong.problems?.whys[0]).toContain('Sortez par Nord-Est ou Est')
  })
})

describe('the option', () => {
  it('is off unless the pilot asks for it, and draws the same flight', () => {
    const drawn = (points?: boolean) => {
      let state = 7
      const random = () => (state = (state * 16807) % 2147483647) / 2147483647
      return newFlight(ID, random, { start: 'arrival', from: 'any', traffic: 'any', points })
    }
    const [off, on] = [drawn(), drawn(true)]
    expect([off.points, on.points]).toEqual([false, true])
    expect([on.from, on.others, on.conditions]).toEqual([off.from, off.others, off.conditions])
    const miles = (s: Scenario) => fromField(s, startState(s)).m / NM
    expect(miles(off)).toBeCloseTo(15)
    expect(miles(on)).toBeCloseTo(20)
    expect(startState(on).altitudeFt).toBe(on.transitMaxFt)
  })
  it('never makes a list longer than the digits', () => {
    for (const runway of RUNWAYS) for (const others of [nobody, ninja]) for (const weatherKnown of [true, false]) {
      const s = flight(runway, { others, weatherKnown })
      for (const step of ['entry-point', 'to-point', 'exit-point', 'to-exit']) for (const place of s.chart!.points) {
        const line = offeredAt(s, raw(s, step), { ...startState(s), ...place })
        for (const list of [labels(s, line), sentences(s, line).map((x) => x.text)]) {
          expect(list.length, list.join(' | ')).toBeLessThanOrEqual(MOST_CHOICES)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
})
