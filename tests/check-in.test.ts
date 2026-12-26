import { describe, expect, it } from 'vitest'
import { checkInAdvice, checkInLabel, checkInOffer, composeCheckIn, lineOver, rightMessage, pilotLine, SENTENCE_S, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { loadScenario, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { startSession, tick } from '../src/exercise/session'
import { stillCheckingIn } from '../src/exercise/wingmen'

const flight = (id: string, wingmen: Wingmen = 3) =>
  loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], wingmen, ...(id === 'tour-de-piste' && { gate: 'OQIZO' }) })
const flyFor = (s: Scenario, x: LiveSession, seconds: number) => {
  for (const until = x.flight.t + seconds; x.flight.t < until;) x = x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
  return x
}
const texts = (x: { log: readonly { text: string }[] }) => x.log.map((l) => l.text)
const call = (s: Scenario) => rightMessage(s, pilotLine(s, 0))

describe.each(['auto-information', 'tour-de-piste'])('the wingmen at the parking: %s', (id) => {
  it('say by themselves that they are there, after a while, on the frequency of the airfield', () => {
    const s = flight(id)
    expect(flyFor(s, startLive(s), 7).log).toEqual([])
    const x = flyFor(s, startLive(s), 30)
    expect(texts(x)).toEqual(['Archer 2.', 'Archer 3.', 'Archer 4.'])
    expect(x.log.every((l) => l.who === 'other' && !l.flight)).toBe(true)
    expect([x.late, x.faults, stillCheckingIn(x.wing, x.owed)]).toEqual([false, [], false])
    expect(texts(flyFor(flight(id, 1), startLive(flight(id, 1)), 30))).toEqual(['Archer 2.'])
  })
  it('do it at once when the leader asks, and then let the leader call', () => {
    const s = flight(id)
    const ask = { ...checkInOffer(s, 0)!, flight: true as const }
    expect(checkInAdvice(s, startLive(s), ask)).toBeUndefined()
    let x = flyFor(s, speak(s, flyFor(s, startLive(s), 1), 0, ask), 5)
    expect(texts(x).slice(0, 2)).toEqual(["Flight, on s'annonce.", 'Archer 2.'])
    expect(x.log[0]!.flight).toBe(true)
    x = flyFor(s, x, 14)
    expect(texts(x)).toHaveLength(4)
    // Again: useless, not wrong.
    expect(checkInAdvice(s, x, ask)).toContain('déjà fait')
    expect(checkInAdvice(s, x, call(s))).toBeUndefined()
    x = speak(s, speak(s, x, 0, ask), 0, call(s))
    expect(x.faults).toEqual([])
    expect(x.onAir).toMatchObject({ who: 'pilot', passed: true })
  })
  it('keep quiet when the leader calls before them: a piece of advice, not a mistake', () => {
    const s = flight(id)
    const x = startLive(s)
    expect(checkInAdvice(s, x, call(s))).toContain("« Flight, on s'annonce »")
    const after = flyFor(s, speak(s, x, 0, call(s)), 15)
    expect(after.faults).toEqual([])
    expect(texts(after).filter((t) => /^Archer \d/.test(t))).toEqual([])
    // One of them has already talked: the others stop there.
    const later = flyFor(s, startLive(s), 8.5)
    const free = flyFor(s, later, 0.1).onAir ? lineOver(s, later) : later
    const cut = flyFor(s, speak(s, free, 0, call(s)), 15)
    expect(texts(cut).filter((t) => /^Archer \d/.test(t))).toEqual(['Archer 2.'])
  })
  it('are asked on their own frequency, and in a message of its own', () => {
    const s = flight(id)
    const ask = checkInOffer(s, 0)!
    const wrong = speak(s, startLive(s), 0, ask)
    expect(wrong.faults).toMatchObject([{ kind: 'wrong', message: { problems: { whys: [expect.stringContaining('Ma patrouille')] } } }])
    expect(composeCheckIn(s, ask, [checkInLabel(ask)])).toBe(ask)
    expect(composeCheckIn(s, ask, ['Archer'])).toBeUndefined()
    expect(composeCheckIn(s, ask, ['Archer', checkInLabel(ask)])!.problems!.whys).toHaveLength(1)
    expect(checkInOffer(s, 1)).toBeUndefined()
    expect(checkInOffer(flight(id, 0), 0)).toBeUndefined()
  })
  it('step by step, the first question comes once they are all there', () => {
    const s = flight(id)
    let x = startSession(s)
    while (x.phase === 'flying') x = tick(s, x)
    expect(texts(x)).toEqual(['Archer 2.', 'Archer 3.', 'Archer 4.'])
    expect(x.flight.t).toBeLessThan(20)
  })
})
