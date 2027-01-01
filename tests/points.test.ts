import { describe, expect, it, vi } from 'vitest'
import { soundOf } from '../src/audio/lines'
import { directions, fromField, metresTo, pointAhead, usualEntry } from '../src/exercise/arrival'
import { rightWords } from '../src/components/titles'
import { closestIsBest, lineAt, minutesAway, MOST_CHOICES, mostLabels, offeredAt, pointRemark } from '../src/exercise/direction'
import { comeBack, compose, dueIntent, judged, labels, lineNow, lineOver, nextWords, readyToTalk, results, rightMessage, rightMessages, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { reached } from '../src/exercise/events'
import { circuitCorners } from '../src/exercise/reference'
import { knowsRunway } from '../src/exercise/route'
import { callsignOf, inCircuit, initialFt, loadScenario, newFlight, phaseOf, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import type { PilotLine } from '../src/data/schema'
import { slopeHeightFt } from '../src/exercise/arrival'
import { turnNow } from '../src/exercise/traffic'
import { warnings } from '../src/sim/flight'
import { inside, turnTo } from '../src/sim/geo'
import { whoDoes } from '../src/exercise/participants'
import { unlisted } from './listed'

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
const SAID: Record<string, string> = { 'Black Sea': 'Black Sea', 'North-East': 'November Echo', East: 'Echo', South: 'Sierra' }
const RUNWAYS = ['07', '25'] as const

describe('from above the airfield to a direct final', () => {
  const flights = (['07', '25'] as const).flatMap((runway) => directions.flatMap((from) => [-40, 0, 30].flatMap((off) => [5, 15].map((kt) => ({ runway, from, off, kt })))))
  /** Longer than that, the aircraft turns around somewhere. */
  const MOST_S = 600
  it.each(['07', '25'] as const)('runway %s: never flies around in circles, step by step and in real time', (runway) => {
    for (const { from, off, kt } of flights.filter((x) => x.runway === runway)) {
      const { deg } = runwayDirections(field).find((x) => x.name === runway)!
      const conditions = { wind: { fromDeg: (Math.round(deg) + off + 360) % 360, kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
      const s = loadScenario(ID, conditions, { start: 'arrival', weatherKnown: false, others: nobody, points: true, from })
      const plan = { 'to-point': 'overhead', overhead: 'final' }
      const times: number[] = []
      const see = (x: LiveSession | steps.Session) => {
        if (idOf(s, x) === 'join-final') times[0] ??= x.flight.t
        if (idOf(s, x) === 'short-final') times[1] ??= x.flight.t
      }
      const lasted = () => {
        const [from = 0, to = Infinity] = times.splice(0)
        return to - from
      }
      const check = (how: string) => expect(lasted(), `${how}, ${from}, ${off}, ${kt}`).toBeLessThan(MOST_S)
      flyLive(s, plan, see)
      check('live')
      let x = steps.startSession(s)
      while (x.phase !== 'finished') {
        see(x)
        if (x.phase === 'decision') x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
        else if (x.phase === 'radio') x = steps.messagePassed(s, x, ({ ...LAND, ...plan } as Plan)[idOf(s, x)])
        else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
        else x = steps.skipAhead(s, x)
      }
      check('step by step')
    }
  })
})

describe('an arrival by the reporting points', () => {
  const ways = RUNWAYS.flatMap((runway) => ENTRIES[runway].flatMap((point) => directions.map((from) => [runway, point, from] as const)))
  it.each(ways)('runway %s by %s, from the %s: around the zone, then above the point, never too high in it', (runway, point, from) => {
    const s = flight(runway, { from })
    let entered: { x: number; y: number } | undefined
    const end = flyLive(s, { 'entry-point': point, 'to-point': 'downwind' }, (x) => {
      if (!entered && inside(s.zone!.corners, x.flight)) entered = x.flight
      if (entered) expect(x.flight.altitudeFt).toBeLessThanOrEqual(s.transitMaxFt! + 10)
    })
    expect(end.faults).toEqual([])
    expect(ids(s, end).slice(0, 3)).toEqual(['entry-point', 'to-point', 'join-downwind'])
    expect(ids(s, end).at(-1)).toBe('parked')
    expect(results(s, end).every((x) => x.outcome === 'right')).toBe(true)
    expect(closest(end, at(s, point))).toBeLessThan(NM)
    // Into the zone on the side of the point, not somewhere else on the way to it.
    expect(Math.hypot(entered!.x - at(s, point).x, entered!.y - at(s, point).y)).toBeLessThan(5 * NM)
    expect(end.log.map((x) => x.text)).toContain(`Kobuleti, Archer, un A-10 au point d'entrée ${SAID[point]}, je rappelle en début de vent arrière ${runway}.`)
  })
  const toInitial = RUNWAYS.flatMap((runway) => ENTRIES[runway].flatMap((point) => ([1, 3] as const).map((wingmen) => [runway, point, wingmen] as const)))
  it.each(toInitial)('runway %s by %s, then a break with %i wingmen: along the way of the chart, to its initial point', (runway, point, wingmen) => {
    const s = flight(runway, { from: 'south', wingmen })
    const [corner, initial] = s.chart!.entries[field.visualRoutes!.entries.value.findIndex((x) => x.point === point && x.runway === runway)]!.points.slice(1) as [{ x: number; y: number }, { x: number; y: number }]
    let there: LiveSession | undefined
    let over: LiveSession | undefined
    let x = startLive(s)
    while (!over) {
      if (!there && idOf(s, x) !== 'to-point' && reached(s, x.flight, x.orders, 'initial')) there = x
      if (reached(s, x.flight, x.orders, 'breakPoint')) over = x
      if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
      else if (readyToTalk(s, x)) {
        const route = wholeRouteOf(s, x)
        const step = idOf(s, { route, stepIndex: script(s, route)[x.lineIndex]!.stepIndex })
        const now = lineNow(s, x)
        x = speak(s, x, x.lineIndex, rightMessage(s, now, ({ ...LAND, 'entry-point': point, 'to-point': 'break' } as Plan)[step], turnNow(s, now, x.flight, x.detours)))
      } else x = tickLive(s, x)
      if (x.flight.t > 1500) throw new Error(`Never there: ${idOf(s, x)}`)
    }
    // The turn cuts the corner, and no more than that.
    expect(closest(x, corner)).toBeLessThan(1000)
    expect(Math.hypot(there!.flight.x - initial.x, there!.flight.y - initial.y)).toBeLessThan(200)
    expect(Math.abs(there!.flight.altitudeFt - initialFt(s))).toBeLessThan(20)
    expect(there!.faults).toEqual([])
    // In echelon on the other side of the turn, before the leader breaks.
    for (const w of over.wing) {
      const { along, out } = inCircuit(s, w.flight)
      expect(Math.abs(along + (w.n - 1) * 90)).toBeLessThan(60)
      expect(Math.abs(out + (w.n - 1) * 90)).toBeLessThan(60)
    }
  })
  it('goes away from the circuit after the look at the airfield, and comes down before the initial point', () => {
    for (const runway of RUNWAYS) for (const point of ENTRIES[runway]) {
      const s = flight(runway, { from: 'south', others: ninja, wingmen: 1 })
      let overCircuitS = 0
      let initialAt = 0
      flyLive(s, { 'entry-point': point, 'to-point': 'overhead', overhead: 'break' }, (x) => {
        // Far out, it only comes back to the runway line.
        const { along, out } = inCircuit(s, x.flight)
        if (idOf(s, x) === 'leave-to-initial' && along > -8000 && out > 300) overCircuitS += 0.1
        if (!initialAt && idOf(s, x) === 'lead-initial') initialAt = x.flight.altitudeFt
      })
      // It passes beside the runway, sometimes on the side of the circuit.
      expect(overCircuitS, `${runway} ${point}`).toBeLessThan(30)
      expect(Math.abs(initialAt - initialFt(s)), `${runway} ${point}`).toBeLessThan(20)
    }
  })
  it('joins in every way from every point, in both modes', () => {
    for (const runway of RUNWAYS) for (const point of ENTRIES[runway]) for (const way of ['base', 'final', 'break', 'overhead']) {
      // The base leg is on the side of the circuit: the other way is a mistake, explained.
      if (way === 'base' && ['Black Sea', 'North-East'].includes(point)) continue
      const s = flight(runway, { from: 'south', ...(way === 'break' && { wingmen: 1 }) })
      const plan = { 'entry-point': point, 'to-point': way, overhead: 'downwind' }
      const end = flyLive(s, plan, (x) => expect(warnings(x.flight, s.world.performance), `${runway} ${point} ${way}`).toEqual([]))
      expect(end.faults, `${runway} ${point} ${way}`).toEqual([])
      expect(ids(s, end).at(-1)).toBe('parked')
      expect(ids(s, flySteps(s, plan))).toEqual(ids(s, end))
    }
  })
  it('joins from the points of the other runway too, around the circuit', () => {
    for (const runway of RUNWAYS) for (const point of ENTRIES[runway === '07' ? '25' : '07']) for (const way of ['downwind', 'final', 'break', 'overhead']) for (const from of ['north', 'south'] as const) {
      const s = flight(runway, { from, ...(way === 'break' && { wingmen: 1 }) })
      const plan = { 'entry-point': point, 'to-point': way, overhead: 'downwind' }
      const box = circuitCorners(s)
      const about = `${runway} ${point} ${way} ${from}`
      let insideS = 0
      const end = flyLive(s, plan, (x) => {
        expect(warnings(x.flight, s.world.performance), about).toEqual([])
        if (['join-final', 'join-initial'].includes(idOf(s, x)) && inside(box, x.flight) && inCircuit(s, x.flight).out > 1500) insideS += 0.1
      })
      expect(end.faults, about).toEqual([])
      expect(insideS, about).toBeLessThan(10)
      expect(closest(end, at(s, point)), about).toBeLessThan(NM)
      expect(ids(s, end).at(-1)).toBe('parked')
      expect(ids(s, flySteps(s, plan))).toEqual(ids(s, end))
    }
  })
  it('accepts a point of the other runway, and says so when the pilot can know which one is in use', () => {
    for (const runway of RUNWAYS) for (const other of [{}, { weatherKnown: false, others: ninja }]) {
      const s = flight(runway, other)
      const start = startLive(s)
      const line = lineAt(s, raw(s, 'entry-point'), start.flight)
      const all = sentences(s, line)
      for (const { name: point, said } of s.chart!.points) {
        const message = all.find((x) => x.text.endsWith(`je rappelle au point d'entrée ${said}.`))!
        expect(message.problems).toBeUndefined()
        const composed = compose(s, line, ['Kobuleti', 'Archer', 'un A-10 en arrivée', `je rappelle au point d'entrée ${said}`])
        expect(composed.problems).toBeUndefined()
        expect(speak(s, start, start.lineIndex, message).faults).toEqual([])
        const remark = pointRemark(s, line, start.flight, point)
        if (ENTRIES[runway].includes(point)) expect(remark ?? '').not.toContain('carte VAC')
        else expect(remark).toContain(`mène à la piste ${s.otherRunway}`)
      }
    }
  })
  it('says where the aircraft is and how far, in the first message', () => {
    for (const wingmen of [0, 1, 3] as const) for (const weatherKnown of [true, false]) {
      const s = flight('07', { from: 'west', wingmen, weatherKnown })
      const planes = ['un A-10', 'deux A-10', '', 'quatre A-10'][wingmen]!
      const here = lineAt(s, raw(s, 'entry-point'), startState(s))
      const n = minutesAway(s, startState(s))
      const last = `${wingmen ? 'on' : 'je'} rappelle au point d'entrée Black Sea`
      const why = (...middle: string[]) => compose(s, here, ['Kobuleti', 'Archer', ...middle, last]).problems
      expect(rightMessage(s, here).text).toBe(`Kobuleti, Archer, ${planes} à l'ouest, à ${n} minutes de vos installations, ${last}.`)
      expect(why(`${planes} à l'ouest`, `à ${n} minutes de vos installations`)).toBeUndefined()
      // Neither the minutes nor the place has to be there.
      expect(why(`${planes} à l'ouest`)).toBeUndefined()
      expect(why(`${planes} en arrivée`)).toBeUndefined()
      expect(why(`${planes} en arrivée`, `à ${n} minutes de vos installations`)).toBeUndefined()
      expect(compose(s, here, ['Kobuleti', 'Archer', `${planes} en arrivée`, last]).text).toBe(`Kobuleti, Archer, ${planes} en arrivée, ${last}.`)
      expect(why(`${planes} à l'est`)?.whys[0]).toContain("vous êtes à l'ouest")
      expect(why(`${planes} à l'ouest`, `à ${n + 3} minutes de vos installations`)?.whys[0]).toContain(`${n} minutes environ`)
      expect(why(`${planes} à l'ouest`, `${planes} en arrivée`)?.whys[0]).toContain('pas les deux')
      expect(why()?.missing).toEqual(['Position'])
      // One minute more is accepted when it is sent.
      const parts = ['Kobuleti', 'Archer', `${planes} à l'ouest`, `à ${n + 1} minutes de vos installations`, last]
      expect(judged(s, raw(s, 'entry-point'), startState(s), { text: `${parts.join(', ')}.`, parts }).problems).toBeUndefined()
      const offered = labels(s, offeredAt(s, raw(s, 'entry-point'), startState(s)))
      expect(offered).toEqual(expect.arrayContaining([`${planes} à l'ouest`, `${planes} en arrivée`, `à ${n} minutes de vos installations`]))
      expect(offered.some((x) => x === `${planes} à l'est` || x === `à ${n + 3} minutes de vos installations`)).toBe(true)
    }
    // At the point, its name is enough.
    expect(labels(flight('07'), offeredAt(flight('07'), raw(flight('07'), 'to-point'), startState(flight('07')))).join()).not.toMatch(/minutes|en arrivée/)
  })
  it('accepts every point when nothing tells the runway, and the chart does not give it away', () => {
    const s = flight('07', { weatherKnown: false })
    const line = offeredAt(s, raw(s, 'entry-point'), startState(s))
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
    expect(closest(x, at(s, 'South'))).toBeLessThan(NM)
  })
  it.each(directions)('from the %s, does not give the runway away when nobody knows it and the pilot says nothing', (from) => {
    const [a, b] = RUNWAYS.map((runway) => {
      const s = flight(runway, { from, weatherKnown: false })
      let x = startLive(s)
      while (idOf(s, x) === 'entry-point') x = tickLive(s, x)
      for (let i = 0; i < 100; i++) x = tickLive(s, x)
      return pointAhead(s, x.flight, x.orders)!.point.name
    })
    expect(a).toBe(b)
  })
  it('works with somebody in the circuit', () => {
    for (const runway of RUNWAYS) {
      const s = flight(runway, { others: ninja })
      const end = flyLive(s, { 'entry-point': ENTRIES[runway][1]!, 'to-point': 'downwind' })
      expect(end.faults).toEqual([])
      expect(ids(s, end).at(-1)).toBe('parked')
    }
  })
})

describe('the way in that is the closest', () => {
  const CLOSEST = { '07': { north: 'Black Sea', east: 'South', south: 'South', west: 'Black Sea' }, '25': { north: 'North-East', east: 'East', south: 'East', west: 'North-East' } }
  it.each(RUNWAYS.flatMap((runway) => directions.map((from) => [runway, from] as const)))('runway %s, from the %s', (runway, from) => {
    const s = flight(runway, { from })
    const start = startLive(s)
    const best = CLOSEST[runway][from]
    const [other] = ENTRIES[runway].filter((x) => x !== best)
    expect(usualEntry(s, start.flight)!.name).toBe(best)
    expect(metresTo(s, start.flight, at(s, best))).toBeLessThan(metresTo(s, start.flight, at(s, other!)))
    // The one that the app says, and the one it flies to.
    expect(nextWords(s, start).text).toContain(`au point d'entrée ${SAID[best]}`)
    const end = flyLive(s, { 'to-point': 'overhead', overhead: 'downwind' })
    expect(end.faults).toEqual([])
    expect(closest(end, at(s, best))).toBeLessThan(NM)
    // The other one is right too. The app only tells which one was closer, except when they are almost as far.
    const line = raw(s, 'entry-point')
    expect(speak(s, start, start.lineIndex, rightMessage(s, lineNow(s, start), other)).faults).toEqual([])
    expect(pointRemark(s, line, start.flight, best)).toBeUndefined()
    const further = metresTo(s, start.flight, at(s, other!)) - metresTo(s, start.flight, at(s, best))
    const told = pointRemark(s, line, start.flight, other)
    if (further < NM) expect(told).toBeUndefined()
    else expect(told).toContain(`Le point d'entrée ${SAID[best]} était plus près`)
  })
  it('is not told to a pilot who cannot know the runway, nor about a way out', () => {
    const s = flight('07', { from: 'south', weatherKnown: false })
    for (const x of ENTRIES['07']) expect(pointRemark(s, raw(s, 'entry-point'), startState(s), x)).toBeUndefined()
    const leaving = flight('07', { start: 'parking' })
    for (const x of EXITS['07']) expect(pointRemark(leaving, raw(leaving, 'exit-point'), startState(leaving), x)).toBeUndefined()
  })
})

describe('an arrival by the reporting points, when nothing gives the runway', () => {
  it.each([['north', 'Black Sea'], ['east', 'East'], ['south', 'South']] as const)('shows the closest point from the %s, and still accepts the others', (from, point) => {
    const s = flight('07', { weatherKnown: false, from })
    const x = startLive(s)
    const line = lineNow(s, x)
    expect(closestIsBest(line)).toBe(true)
    const rights = rightMessages(s, line)
    expect(rights.map((m) => m.intent).toSorted()).toEqual(['Black Sea', 'East', 'North-East', 'South'])
    const away = rights.map((m) => at(s, m.intent!)).map((p) => Math.hypot(p.x - x.flight.x, p.y - x.flight.y))
    expect(away).toEqual(away.toSorted((a, b) => a - b))
    expect(rights[0]!.intent).toBe(point)
    expect(rightWords(s, line, rights)).toBe(rights[0]!.text)
    // A pilot who has chosen another one sees their own.
    expect(rightWords(s, line, rights, rights[2])).toBe(rights[2]!.text)
    for (const m of rights) expect(speak(s, x, x.lineIndex, m).faults).toEqual([])
    // Step by step, the app takes the closest one too.
    expect(flySteps(s, {}).log.map((l) => l.text)).toContain(rights[0]!.text)
    expect(s.texts.noRunway!.value).toContain('Prenez le point le plus proche, puis passez verticale terrain')
  })
  it('says nothing of it when the weather or somebody else gives the runway', () => {
    for (const other of [{}, { weatherKnown: false, others: ninja }]) {
      const s = flight('07', other)
      expect(closestIsBest(lineNow(s, startLive(s)))).toBe(false)
    }
  })
})

describe('from above the airfield to the initial point', () => {
  const ways = RUNWAYS.flatMap((runway) => [true, false].flatMap((points) => ([1, 3] as const).map((wingmen) => [runway, points, wingmen] as const)))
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
  it('goes out by each point, whichever runway it serves, says where it is, and may come back by another one', () => {
    for (const runway of RUNWAYS) for (const point of [...EXITS[runway], ...ENTRIES[runway]]) {
      const s = flight(runway, { start: 'parking' })
      const plan = { airborne: 'leave', 'exit-point': point, 'entry-point': ENTRIES[runway][0]!, 'to-point': 'downwind' }
      const end = flyLive(s, plan, (x) => expect(x.flight.altitudeFt).toBeLessThanOrEqual(s.transitMaxFt! + 10))
      expect(end.faults).toEqual([])
      expect(ids(s, end).slice(-3)).toEqual(['airborne', 'exit-point', 'to-exit'])
      expect(end.log.at(-1)!.text).toBe(`Kobuleti, Archer, au point de sortie ${SAID[point]}, je quitte la zone et la fréquence, au revoir.`)
      expect(closest(end, at(s, point))).toBeLessThan(2 * NM)
      const back = flyLive(s, plan, undefined, comeBack(s, end))
      expect(back.faults).toEqual([])
      expect(ids(s, back)).toContain('entry-point')
      expect(ids(s, back).at(-1)).toBe('parked')
      const out = flySteps(s, plan)
      expect(ids(s, out)).toEqual(ids(s, end))
      expect(ids(s, flySteps(s, plan, steps.comeBack(s, out))).at(-1)).toBe('parked')
    }
  })
  it('accepts a point where the chart does not go after this take-off, and says so', () => {
    for (const wingmen of [0, 1] as const) {
      const s = flight('07', { start: 'parking', wingmen })
      const line = raw(s, wingmen ? 'lead-airborne-point' : 'exit-point')
      const message = sentences(s, line).find((x) => x.text.endsWith('rappelle au point de sortie Sierra.'))!
      expect(message.problems).toBeUndefined()
      expect(pointRemark(s, line, startState(s), 'South')).toContain('on sort par Sierra après un décollage en 25')
      for (const x of EXITS['07']) expect(pointRemark(s, line, startState(s), x)).toBeUndefined()
    }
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
    expect(miles(off)).toBeCloseTo(12)
    expect(miles(on)).toBeCloseTo(13)
    expect(startState(on).altitudeFt).toBe(on.zone!.ceilingFt + 2000)
  })
  it('never makes a list longer than the digits', () => {
    for (const runway of RUNWAYS) for (const others of [nobody, ninja]) for (const weatherKnown of [true, false]) {
      const s = flight(runway, { others, weatherKnown })
      for (const step of ['entry-point', 'to-point', 'exit-point', 'to-exit']) for (const place of s.chart!.points) {
        const line = offeredAt(s, raw(s, step), { ...startState(s), ...place })
        for (const [most, list] of [[mostLabels(line), labels(s, line)], [MOST_CHOICES, sentences(s, line).map((x) => x.text)]] as const) {
          expect(list.length, list.join(' | ')).toBeLessThanOrEqual(most)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
})

describe('a direct final from a reporting point', () => {
  /** An aircraft that comes from there has to turn back at this point, on any way to the final. */
  const TURNS_BACK: Record<string, string[]> = { 'Black Sea': ['south', 'west'], South: ['north', 'west'], 'North-East': ['south'], East: ['north'] }
  const cases = RUNWAYS.flatMap((runway) => ENTRIES[runway].flatMap((point) => [0, 15].map((kt) => [runway, point, kt] as const)))
  it.each(cases)('runway %s, %s, %i kt: no loop, and a stable final', (runway, point, kt) => {
    for (const from of directions) {
      const { deg } = runwayDirections(field).find((x) => x.name === runway)!
      const s = loadScenario(ID, { wind: { fromDeg: Math.round(deg), kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', weatherKnown: true, others: nobody, points: true, from })
      let turned = 0
      let last: LiveSession['flight'] | undefined
      let checked = 0
      const about = `${point} from the ${from}`
      const end = flyLive(s, { 'entry-point': point, 'to-point': 'final' }, (x) => {
        const f = x.flight
        expect(warnings(f, s.world.performance), about).toEqual([])
        const said = x.log.some((l) => l.who === 'pilot' && l.passed && l.text.includes('je rappelle en finale'))
        if (said && !ids(s, x).slice(0, x.stepIndex + 1).includes('direct-final')) turned += Math.abs(turnTo((last ?? f).headingDeg, f.headingDeg))
        last = said ? f : undefined
        const { along, out } = inCircuit(s, f)
        if (f.onGround || along < -2 * NM || along > -NM || Math.abs(out) > 300) return
        // The last two miles: on the runway line, on the slope, at the speed of the final.
        checked++
        expect(Math.abs(out), about).toBeLessThan(30)
        expect(Math.abs(f.altitudeFt - s.world.elevationFt - slopeHeightFt(along)), about).toBeLessThan(40)
        expect(Math.abs(f.speedKt - phaseOf(s, 'final').speedKt), about).toBeLessThan(3)
      })
      expect(end.faults).toEqual([])
      expect(checked, about).toBeGreaterThan(100)
      expect(turned, about).toBeGreaterThan(30)
      expect(turned, about).toBeLessThan(TURNS_BACK[point]!.includes(from) ? 330 : 200)
    }
  })
})

/** Spread over all the draws, always the same. */
function drawnBy(seed: number): () => number {
  let state = seed * 2654435
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let x = Math.imul(state ^ (state >>> 15), 1 | state)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

describe('somebody who leaves by the reporting points', () => {
  const flights = Array.from({ length: 120 }, (_, i) => newFlight(ID, drawnBy(i + 1), { start: 'parking', from: 'any', traffic: 'any', slips: true, points: true }))
    .filter((s) => whoDoes(s, 'visits')?.plan.when === 'takeoff')
  it('names a point that serves the runway in use, with its sound, and the flight goes on', () => {
    const heard: Record<string, string[]> = { '07': [], '25': [] }
    for (const s of flights) {
      let touches = 0
      let x = startLive(s)
      while (x.phase === 'flying' && x.flight.t < 1000) {
        if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
        else if (readyToTalk(s, x)) {
          const now = lineNow(s, x)
          const lands = idOf(s, { route: wholeRouteOf(s, x), stepIndex: script(s, wholeRouteOf(s, x))[x.lineIndex]!.stepIndex }) === 'final'
          x = speak(s, x, x.lineIndex, rightMessage(s, now, dueIntent(s, x) ?? (lands && touches++ > 1 ? 'stop' : 'touch'), turnNow(s, now, x.flight, x.detours)))
        } else x = tickLive(s, x)
      }
      for (const { who, text } of x.log) {
        if (who !== 'other' || !text.includes('point de sortie')) continue
        heard[s.runway]!.push(text)
        const sound = soundOf(s, { who, text })
        expect(unlisted(sound)).toEqual([])
      }
    }
    for (const runway of RUNWAYS) {
      expect(heard[runway]!.length, runway).toBeGreaterThan(0)
      for (const text of heard[runway]!) expect(EXITS[runway].some((x) => text.endsWith(`je rappelle au point de sortie ${SAID[x]}.`)), text).toBe(true)
    }
  }, 60_000)
})

it('a sentence with a hole never stops a flight: the console says it once', () => {
  const s = flight('07')
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(s.fill('Je rappelle à {nowhere}.', {})).toBe('Je rappelle à ….')
  s.fill('Je rappelle à {nowhere}.', {})
  expect(errors.mock.calls).toEqual([[expect.stringContaining('placeholder {nowhere}')]])
  errors.mockClear()
})

describe('a pilot who has seen the windsock', () => {
  it.each([[false, 'arrival', 'downwind'], [true, 'entry-point', undefined]] as const)('knows the runway for the rest of the flight, by the points: %s', (points, first, way) => {
    for (const runway of RUNWAYS) {
      const s = flight(runway, { weatherKnown: false, from: 'south', points })
      const before = startLive(s)
      expect(knowsRunway(s, before.route)).toBe(false)
      const plan: Plan = { arrival: 'overhead', 'entry-point': ENTRIES[runway][0]!, 'to-point': 'overhead', overhead: 'downwind', 'descend-downwind': 'touch', final: 'touch', downwind: 'touch', 'touch-and-go': 'leave', 'exit-point': EXITS[runway][0]! }
      const out = flyLive(s, plan)
      expect(out.faults).toEqual([])
      const back = comeBack(s, out)
      expect(back.phase).toBe('flying')
      let x = back
      while (idOf(s, x) !== first || !readyToTalk(s, x)) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
      expect(knowsRunway(s, x.route)).toBe(true)
      const said = way ?? ENTRIES[runway][0]!
      const message = rightMessage(s, lineNow(s, x), said)
      if (way) expect(message.text).toContain(`je rappelle en début de vent arrière ${runway}`)
      const after = speak(s, x, x.lineIndex, message)
      expect(after.faults).toEqual([])
      // The points that serve the runway in use come first now.
      if (points) expect(rightMessages(s, lineNow(s, x)).map((m) => m.intent).slice(0, 2).toSorted()).toEqual([...ENTRIES[runway]].toSorted())
    }
  })
})
