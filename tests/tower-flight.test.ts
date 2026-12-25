import { describe, expect, it } from 'vitest'
import { lineNow, lineOver, rightMessage, script, SENTENCE_S, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { inCircuit, type Flight, type Scenario } from '../src/exercise/scenario'
import { inside } from '../src/sim/geo'
import { warnings } from '../src/sim/flight'
import { flyCase, scenarioOf } from './fly'

const flight = (runway: '07' | '25', x: Partial<Flight>, plane = 'a10c') => scenarioOf({ name: '', exercise: 'tour-de-piste', runway, flight: { start: 'arrival', ...x } }, plane)
const stepsOf = (s: Scenario, { route }: LiveSession) => route.map((x) => s.exercise.steps[x]!.id)
const said = (x: LiveSession) => x.log.map((l) => l.text)

/** Says everything right, but waits for `lateS` seconds before some messages, by step and by place of the message in it. */
function fly(s: Scenario, lateS: Record<string, number>): LiveSession {
  let x = startLive(s)
  let since: number | undefined
  let was = -1
  const done = new Set<string>()
  let waited: string | undefined
  while (x.phase === 'flying') {
    if (x.flight.t > 3000) throw new Error('This flight never ends')
    if (x.lineIndex !== was) {
      ;[since, was] = [undefined, x.lineIndex]
      if (waited) done.add(waited)
    }
    if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT !== undefined) {
      const route = wholeRouteOf(s, x)
      const all = script(s, route)
      const { stepIndex } = all[x.lineIndex]!
      const id = `${s.exercise.steps[route[stepIndex]!]!.id}:${all.slice(0, x.lineIndex + 1).filter((l) => l.stepIndex === stepIndex && l.who === 'pilot').length}`
      since ??= x.flight.t
      // Only the first time: after a circuit above the runway, the same message comes again.
      if (!done.has(id) && x.flight.t - since < (lateS[id] ?? 0)) {
        if (lateS[id] !== Infinity) waited = id
        x = tickLive(s, x)
        continue
      }
      x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), x.intent))
    } else x = tickLive(s, x)
  }
  return x
}

describe('a flight comes for a break with the tower', () => {
  it.each([['07', 'north'], ['07', 'south'], ['25', 'west'], ['25', 'east']] as const)('runway %s, from the %s: gets to the parking', (runway, from) => {
    const s = flight(runway, { from, wingmen: 3 })
    let entered = false
    const x = flyCase(s, {}, (now) => {
      expect(warnings(now.flight, s.world.performance)).toEqual([])
      const here = inside(s.zone!.corners, now.flight)
      entered ||= here
      if (entered) expect(here).toBe(true)
      if (here) expect(now.flight.altitudeFt).toBeLessThan(1510)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).at(-1)).toBe('taxi-back')
  })

  it('says the sentences that the VEAF has chosen', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    expect(flyCase(s).log.map((l) => `${l.flight ? '(flight) ' : ''}${l.text}`)).toMatchSnapshot()
  })

  it('names the direction instead of the point, and the tower answers in the same words', () => {
    const texts = said(flyCase(flight('07', { from: 'north', wingmen: 1 }), { 'lead-arrival': 'by:break' }))
    expect(texts.some((t) => t.startsWith('Archer, deux A-10') && t.endsWith('pour un break par le nord.'))).toBe(true)
    expect(texts.some((t) => t.startsWith('Archer, piste en service') && t.endsWith('rappelez en entrée de zone par le nord.'))).toBe(true)
  })

  it('calls the initial point 4 NM before the threshold', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    let along: number | undefined
    flyCase(s, {}, (x) => { if (stepsOf(s, x).at(-1) === 'tower-initial-call') along ??= inCircuit(s, x.flight).along })
    expect(along! / 1852).toBeCloseTo(-4, 1)
  })
})

describe('without an answer from the tower', () => {
  it.each(['a10c', 'f14', 'f16c', 'fa18c', 'm2000c'])('%s: no break, a circuit above the runway, then the initial point again', (plane) => {
    const s = flight('07', { from: 'north', wingmen: 3 }, plane)
    const x = fly(s, { 'tower-initial-call:1': 90 })
    const steps = stepsOf(s, x)
    expect(x.phase).toBe('finished')
    expect(steps.filter((i) => i === 'tower-circuit-again')).toHaveLength(1)
    expect(steps.filter((i) => i === 'tower-initial-call')).toHaveLength(2)
    expect(steps.filter((i) => i === 'tower-break')).toHaveLength(1)
    expect(said(x)).toContain('Archer, circuit blanc, rappelez initial piste 07.')
    expect(said(x)).toContain('Circuit blanc, on rappelle initial piste 07, Archer.')
  })

  it('stops the second time', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-initial-call:1': Infinity })
    expect(x.phase).toBe('stopped')
    expect(stepsOf(s, x).filter((i) => i === 'tower-initial-call')).toHaveLength(2)
  })

  it('stops at 200 ft without a clearance to land', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-last-turn:1': 900 })
    expect(x.phase).toBe('stopped')
    expect(x.flight.altitudeFt - s.airfield.elevationFt.value).toBeLessThan(260)
    expect(x.flight.onGround).toBe(false)
  })
})

describe('the wingmen on the frequency of the tower', () => {
  it('keep quiet until the leader has read back', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-last-turn:1': 26 })
    const call = x.log.findIndex((l) => l.who === 'pilot' && l.text.endsWith('dernier virage.') && l.text.startsWith('Kutaisi'))
    expect(x.log.slice(call, call + 3).map((l) => l.who)).toEqual(['pilot', 'tower', 'pilot'])
    expect(said(x).some((t) => /^Archer 2, (dernier virage|finale)\.$/.test(t))).toBe(true)
  })

  it('say that they are on the final when their last turn is over', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const texts = said(fly(s, { 'tower-last-turn:1': 44, 'tower-last-turn:2': 26 }))
    expect(texts).toContain('Archer 2, finale.')
    expect(texts).not.toContain('Archer 2, dernier virage.')
  })
})
