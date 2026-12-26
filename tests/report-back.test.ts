import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { pointAhead } from '../src/exercise/arrival'
import { compose, lineNow, lineOver, nextMessage, rightMessage, script, SENTENCE_S, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { offeredAt } from '../src/exercise/direction'
import { startState, type Scenario } from '../src/exercise/scenario'
import { inside } from '../src/sim/geo'
import { scenarioOf } from './fly'

/** What the tower asked for with « rappelez » is enough, at the right moment. */
const flight = (aircraft: string, wingmen?: 1 | 3, runway: '07' | '25' = '07', gate = 'UMZEL') =>
  scenarioOf({ name: '', exercise: 'tour-de-piste', runway, flight: { start: 'parking', gate, ...(wingmen && { wingmen }) } }, aircraft)
const lineOf = (s: Scenario, step: string, i = 0) => s.texts.steps[step]!.radio![i] as PilotLine
const stepOf = (s: Scenario, x: LiveSession) => s.exercise.steps[x.route[x.stepIndex]!]!.id

/** Says everything right, until `begun`. The call at the exit point stays unsaid. */
function toExit(s: Scenario, begun: (x: LiveSession) => boolean): LiveSession {
  let x = startLive(s)
  while (!begun(x)) {
    if (x.phase !== 'flying') throw new Error('Over before that')
    if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT !== undefined && stepOf(s, x) !== 'to-exit') x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'point'))
    else x = tickLive(s, x)
  }
  return x
}
const due = (s: Scenario) => (x: LiveSession) => stepOf(s, x) === 'to-exit' && x.openSinceT !== undefined
const past = (s: Scenario, x: LiveSession) => pointAhead(s, x.flight, x.orders)?.pastM ?? -Infinity

describe('what the tower asked for is enough', () => {
  const s = flight('a10c')
  it('says the point, and may ask to leave the frequency, but does not leave it', () => {
    const line = lineOf(s, 'to-exit')
    for (const parts of [['Kutaisi', 'Archer', 'UMZEL'], ['Kutaisi', 'Archer', 'UMZEL', 'pour quitter la fréquence']]) expect(compose(s, line, parts), parts.join()).not.toHaveProperty('problems')
    for (const parts of [['Kutaisi', 'Archer', 'UMZEL', 'je quitte la fréquence'], ['Kutaisi', 'UMZEL']]) expect(compose(s, line, parts).problems, parts.join()).toBeDefined()
    const right = sentences(s, line).filter((x) => !x.problems).map((x) => x.text)
    expect(right).toEqual(expect.arrayContaining(['Kutaisi, Archer, UMZEL.', 'Kutaisi, Archer, UMZEL, pour quitter la fréquence.']))
    expect(rightMessage(s, line, 'point').text).toBe('Kutaisi, Archer, UMZEL.')
  })
  it('« prêt au départ » and « vent arrière » need nothing more', () => {
    expect(compose(s, lineOf(s, 'holding-point'), ['Kutaisi', 'Archer', 'prêt au départ']).problems).toBeUndefined()
    expect(compose(s, lineOf(s, 'enter-downwind'), ['Kutaisi', 'Archer', 'vent arrière']).problems).toBeUndefined()
    expect(compose(s, lineOf(s, 'holding-point'), ['Kutaisi', 'prêt au départ']).problems).toBeDefined()
  })
  it('the place alone is enough for every « rappelez », but not a wrong one', () => {
    const break4 = scenarioOf({ name: '', exercise: 'tour-de-piste', runway: '07', flight: { start: 'arrival', wingmen: 3 } }, 'a10c')
    for (const [x, step, place, wrong] of [
      [s, 'downwind', 'vent arrière', 'vent arrière main {otherSide} piste 07'], [s, 'enter-downwind', 'vent arrière', 'vent arrière main {otherSide} piste 07'],
      [s, 'base', 'base', 'base main {otherSide} piste 07'], [s, 'final', 'finale', 'j\'atterris'],
      [break4, 'tower-initial-call', 'initial', 'initial piste 25'], [break4, 'tower-taken-call', 'initial', 'initial piste 25'],
    ] as const) {
      const line = lineOf(x, step)
      expect(compose(x, line, ['Kutaisi', 'Archer', place]).problems, step).toBeUndefined()
      expect(sentences(x, line).filter((m) => !m.problems).map((m) => m.text), step).toContain(`Kutaisi, Archer, ${place}.`)
      expect(compose(x, line, ['Kutaisi', 'Archer', x.interpolate(wrong)]).problems, wrong).toBeDefined()
      expect(compose(x, line, ['Kutaisi', 'Archer', place, x.interpolate(wrong)]).problems, wrong).toBeDefined()
      expect(compose(x, line, ['Kutaisi', place]).problems, step).toBeDefined()
      expect(compose(x, line, ['Kutaisi', place, 'Archer']).problems, step).toBeDefined()
    }
  })
  it('« airborne » and « sorti » are true there, so they are no mistake', () => {
    expect(compose(s, lineOf(s, 'to-exit'), ['Kutaisi', 'Archer', 'UMZEL', 'airborne']).problems).toBeUndefined()
    const x = scenarioOf({ name: '', exercise: 'tour-de-piste', runway: '07', flight: { start: 'arrival', wingmen: 3 } }, 'a10c')
    expect(compose(x, lineOf(x, 'tower-runway-clear'), ['Kutaisi', 'Archer', 'sorti', 'piste dégagée']).problems).toBeUndefined()
    expect(compose(x, lineOf(x, 'tower-runway-clear'), ['Kutaisi', 'Archer', 'sorti']).problems).toBeDefined()
    const y = scenarioOf({ name: '', exercise: 'auto-information', runway: '07', flight: { start: 'parking' } }, 'a10c')
    const line = offeredAt(y, lineOf(y, 'zone-exit'), startState(y))
    const [station, me, ...rest] = line.elements.map((e) => y.interpolate('text' in e ? e.text : e.choices[0]!.text))
    expect(compose(y, line, [station!, me!, 'airborne', ...rest]).problems).toBeUndefined()
  })
  it('« au revoir » may be left out of the last answer', () => {
    for (const [wingmen, leave] of [[undefined, 'Je quitte la fréquence'], [3, 'On quitte la fréquence']] as const) {
      const x = flight('a10c', wingmen)
      const line = lineOf(x, 'to-exit', 2)
      for (const parts of [[leave, 'Archer'], [leave, 'Archer', 'au revoir'], [leave, 'au revoir', 'Archer']]) expect(compose(x, line, parts).problems, parts.join()).toBeUndefined()
    }
  })
})

describe.each(['a10c', 'f16c', 'fa18c', 'f14', 'f15e', 'm2000c'])('the call at the exit point, in %s', (aircraft) => {
  it.each([[undefined, '07'], [3, '25']] as const)('with %s wingmen, runway %s: from 30 seconds before the point to the point', (wingmen, runway) => {
    const s = flight(aircraft, wingmen, runway)
    const opened = toExit(s, due(s))
    let x = opened
    for (let next = tickLive(s, x); past(s, next) < 0; next = tickLive(s, x)) x = next
    expect(x.flight.t - opened.flight.t).toBeGreaterThan(29)
    expect(x.flight.t - opened.flight.t).toBeLessThan(31)
    expect(x.late).toBeFalsy()
    // A moment past the point, it is too late.
    for (let i = 0; i < 20; i++) x = tickLive(s, x)
    expect(x.faults.map((f) => f.kind)).toContain('late')
  })
  it('called too early, it is explained; called in time, the flight goes on out of the zone', () => {
    const s = flight(aircraft)
    const before = toExit(s, (x) => stepOf(s, x) === 'to-exit' && past(s, x) > -9000)
    expect(before.openSinceT).toBeUndefined()
    const asked = nextMessage(s, before)!
    expect(script(s, wholeRouteOf(s, before))[asked]!.who).toBe('pilot')
    expect(speak(s, before, asked, { text: 'Kutaisi, Archer, UMZEL.' }).faults.map((f) => f.kind)).toEqual(['early'])
    let x = toExit(s, due(s))
    while (x.phase === 'flying') {
      if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      else x = x.openSinceT === undefined ? tickLive(s, x) : speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'point'))
    }
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(x.log.slice(-3).map((m) => m.text)).toEqual(['Kutaisi, Archer, UMZEL.', 'Archer, vous pouvez quitter la fréquence, au revoir.', 'Je quitte la fréquence, Archer, au revoir.'])
    expect(inside(s.zone!.corners, x.flight)).toBe(false)
  })
})
