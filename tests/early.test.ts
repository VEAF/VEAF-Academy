import { describe, expect, it } from 'vitest'
import { shownText, compose, judged, lineNow, lineOver, nextMessage, pilotLine, readyToTalk, rightMessage, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { isTurningTo, reached } from '../src/exercise/events'
import { callsignOf, inCircuit, loadScenario, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import type { EventName } from '../src/data/schema'
import { trackOf } from '../src/sim/flight'
import { turnTo } from '../src/sim/geo'

const ID = 'auto-information'
const field = loadScenario(ID).airfield
function flight(runway: string, other: Partial<Flight> = {}, id = ID): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario(id, { wind: { fromDeg: Math.round(deg), kt: 10 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', weatherKnown: true, others: [], ...other })
}
type Plan = Record<string, string>
const LAND: Plan = { downwind: 'stop', final: 'stop', 'descend-downwind': 'stop', 'direct-final': 'stop' }
/** The step of the next message of the pilot. */
function due(s: Scenario, x: LiveSession): string | undefined {
  const route = wholeRouteOf(s, x)
  const next = nextMessage(s, x)
  return next === undefined ? undefined : s.exercise.steps[route[script(s, route)[next]!.stepIndex]!]!.id
}
/** Flies without a mistake until this is true. */
function fly(s: Scenario, plan: Plan, until: (x: LiveSession) => boolean, x = startLive(s)): LiveSession {
  const said = { ...LAND, ...plan }
  while (x.phase === 'flying' && !until(x)) {
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), said[due(s, x)!]))
    else x = tickLive(s, x)
    if (x.flight.t > 3000) throw new Error('Never ends')
  }
  return x
}
const sayNext = (s: Scenario, x: LiveSession, plan: Plan = {}) => {
  const index = nextMessage(s, x)!
  return speak(s, x, index, rightMessage(s, lineNow(s, x, index), { ...LAND, ...plan }[due(s, x)!]))
}
const kindOf = (s: Scenario, x: LiveSession) => sayNext(s, x).faults.at(-1)?.kind
const isAt = (s: Scenario, x: LiveSession, event: EventName) => reached(s, x.flight, x.orders, event)

describe('a message a little before its place', () => {
  const entries = [['07', 'Black Sea'], ['07', 'South'], ['25', 'North-East'], ['25', 'East'], ['07', undefined], ['25', undefined]] as const
  it.each(entries.flatMap(([runway, point]) => ([1, 3] as const).map((wingmen) => [runway, point, wingmen] as const)))('is right 15 seconds before the initial point: runway %s, %s, %d wingmen', (runway, point, wingmen) => {
    const s = flight(runway, { points: point !== undefined, wingmen })
    const plan = { arrival: 'break', 'entry-point': point ?? '', 'to-point': 'break' }
    const waits = (x: LiveSession) => !x.onAir && /initial$/.test(due(s, x) ?? '')
    // Before the turn to the runway line: too early, even close to the initial point.
    const before = fly(s, plan, (x) => waits(x) && Math.abs(inCircuit(s, x.flight).out) < 3500)
    expect(kindOf(s, before)).toBe('early')
    const opens = fly(s, plan, (x) => waits(x) && x.openSinceT !== undefined, before)
    expect(kindOf(s, opens)).toBeUndefined()
    let x = opens
    while (!isAt(s, x, 'initial')) x = tickLive(s, x)
    // A tight turn may take less than that.
    expect(x.flight.t - opens.flight.t).toBeGreaterThan(point === 'East' ? 9 : 14.5)
    expect(x.flight.t - opens.flight.t).toBeLessThan(15.5)
  })

  it.each(['07', '25'])('is never right in the turn: a leg is called once on it, runway %s', (runway) => {
    for (const id of [ID, 'tour-de-piste']) {
      const s = flight(runway, { start: 'parking' }, id)
      const legs: [string, EventName, number][] = [['downwind', 'downwindTurn', 180], ['base', 'baseTurn', 270], ['final', 'finalTurn', 0]]
      for (const [step, turns, deg] of legs) {
        const waits = (x: LiveSession) => !x.onAir && due(s, x) === step
        const off = (x: LiveSession) => Math.abs(turnTo(trackOf(x.flight, s.world.wind), s.world.runway.deg + deg * s.circuitSign))
        const turn = fly(s, {}, (x) => waits(x) && isAt(s, x, turns))
        expect(kindOf(s, turn), step).toBe('early')
        const middle = fly(s, {}, (x) => off(x) < 45, turn)
        const early = sayNext(s, middle).faults.at(-1)!
        expect(early.kind, step).toBe('early')
        // The explanation says that the aircraft is still turning.
        const at = s.exercise.steps.find((x) => x.id === step)!
        expect(isTurningTo(s, at, early.flight), step).toBe(true)
        expect(isTurningTo(s, at, turn.flight), step).toBe(false)
        const opens = fly(s, {}, (x) => waits(x) && x.openSinceT !== undefined, middle)
        expect(off(opens), step).toBeLessThan(11)
        expect(kindOf(s, opens), step).toBeUndefined()
        // Time to say it: the next leg is not there yet.
        let x = opens
        while (!x.late && x.phase === 'flying') x = tickLive(s, x)
        expect(x.flight.t - opens.flight.t, step).toBeGreaterThan(12)
      }
    }
  })
  it('is right at the end of the wide turn of an arrival, not before', () => {
    const s = flight('07', { from: 'south' })
    const plan = { arrival: 'downwind' }
    const turning = fly(s, plan, (x) => !x.onAir && due(s, x) === 'descend-downwind' && isAt(s, x, 'downwindEntry'))
    expect(kindOf(s, turning)).toBe('early')
    const opens = fly(s, plan, (x) => x.openSinceT !== undefined, turning)
    expect(opens.flight.t - turning.flight.t).toBeLessThan(15)
    expect(kindOf(s, opens)).toBeUndefined()
  })

  it('does not change the way of the others: the pilot has one place, whenever they talk', () => {
    const s = flight('07', { wingmen: 1, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 30 } }] })
    const plan = { arrival: 'break', break: 'stop' }
    const early = fly(s, plan, (x) => !x.onAir && due(s, x) === 'lead-initial' && x.openSinceT !== undefined)
    let onTime = early
    while (!isAt(s, onTime, 'initial') || onTime.onAir) onTime = onTime.onAir && onTime.flight.t - onTime.onAir.t >= 4 ? lineOver(s, onTime) : tickLive(s, onTime)
    const ends = [early, onTime].map((x) => fly(s, plan, (y) => due(s, y) === 'last-turn', sayNext(s, x)))
    const ways = ends.map((x) => x.detours.map(({ callsign, path }) => `${callsign} ${path}`))
    expect(ways[0]).toEqual(ways[1])
    expect(ends.map((x) => x.faults)).toEqual([[], []])
  })
})

describe('the name of the airfield', () => {
  const s = flight('07', { start: 'parking' })
  const lineOf = (step: string) => {
    const line = s.texts.steps[step]!.radio![0]!
    if (line.who !== 'pilot') throw new Error(step)
    return line
  }
  it('is due in the first call', () => {
    expect(compose(s, lineOf('contact'), ['Archer', 'un A-10 au parking', 'bonjour']).problems?.missing).toEqual(['Terrain'])
    for (const step of ['arrival', 'entry-point']) expect(lineOf(step).elements[0]).not.toHaveProperty('spare')
  })
  it('may be left out afterwards, but not put elsewhere', () => {
    const line = lineOf('base')
    expect(compose(s, line, ['Archer', 'base main droite piste 07'])).toEqual({ text: 'Archer, base main droite piste 07.' })
    expect(compose(s, line, ['Kobuleti', 'Archer', 'base main droite piste 07'])).toEqual({ text: 'Kobuleti, Archer, base main droite piste 07.' })
    expect(compose(s, line, ['Archer', 'Kobuleti', 'base main droite piste 07']).problems?.order).toBe(true)
    expect(compose(s, line, ['Kobuleti', 'base main droite piste 07']).problems?.missing).toEqual(['Indicatif'])
  })
  it('keeps what the pilot announces, without a mistake', () => {
    const x = fly(s, {}, (y) => !y.onAir && due(s, y) === 'downwind' && y.openSinceT !== undefined)
    const line = lineNow(s, x)
    const said = speak(s, x, x.lineIndex, compose(s, line, ['Archer', 'vent arrière main droite piste 07', 'pour un toucher']))
    expect(said).toMatchObject({ faults: [], intent: 'touch', onAir: { text: 'Archer, vent arrière main droite piste 07, pour un toucher.', passed: true } })
  })
  it('is judged where the aircraft is, with or without it', () => {
    const s = flight('07', { points: true })
    const x = fly(s, { 'entry-point': 'South' }, (y) => !y.onAir && due(s, y) === 'to-point' && y.openSinceT !== undefined)
    const line = lineNow(s, x)
    const raw = pilotLine(s, x.lineIndex, wholeRouteOf(s, x))
    const [right, elsewhere] = [rightMessage(s, line, 'final').text, sentences(s, line).find((y) => y.problems && y.text.includes('entrée Echo'))!.text]
    for (const text of [right, right.replace('Kobuleti, ', '')]) expect(judged(s, raw, x.flight, { text })).toEqual({ text, intent: 'final' })
    for (const text of [elsewhere, elsewhere.replace('Kobuleti, ', '')]) expect(judged(s, raw, x.flight, { text }).problems, text).toBeDefined()
  })
  it('is shown as a choice', () => {
    expect(shownText(s, lineOf('base'), 'Kobuleti, Archer, base main droite piste 07.')).toBe('(Kobuleti,) Archer, base main droite piste 07.')
    expect(shownText(s, lineOf('contact'), 'Kobuleti, Archer, un A-10.')).toBe('Kobuleti, Archer, un A-10.')
  })
})
