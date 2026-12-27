import { describe, expect, it } from 'vitest'
import { offeredAt } from '../src/exercise/direction'
import { compose, labels, lineIdAt, lineNow, lineOver, nextMessage, pilotLine, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { callsignOf, loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { waitsOnGroundFor } from '../src/exercise/spacing'
import { judgeWait, waitOffer, waitSentence, type waitLegs } from '../src/exercise/waiting'

type Leg = (typeof waitLegs)[number]
const flight = (other: Partial<Flight> = {}): Scenario => loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [{ callsign: callsignOf({ name: 'Nitro' }), before: { call: 0, s: 60 } }], ...other })
const lineAt = (s: Scenario, x: LiveSession, index = nextMessage(s, x)!) => pilotLine(s, index, wholeRouteOf(s, x))
const stepOf = (s: Scenario, x: LiveSession) => s.exercise.steps[x.route.at(-1)!]!.id
const tick = (s: Scenario, x: LiveSession) => (x.onAir ? (x.flight.t - x.onAir.t > 4 ? lineOver(s, x) : tickLive(s, x)) : tickLive(s, x))
const waiting = (s: Scenario, x: LiveSession, leg: Leg) => waitSentence(s, lineAt(s, x) as never, leg)

/** Flies right to the first moment when this is true. */
function flyTo(s: Scenario, is: (x: LiveSession) => boolean, x = startLive(s)): LiveSession {
  while (!is(x)) {
    if (x.phase !== 'flying' || x.flight.t > 1500) throw new Error(`Never seen: ${stepOf(s, x)}`)
    x = !x.onAir && readyToTalk(s, x) ? speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x))) : tick(s, x)
  }
  return x
}
const atHold = (s: Scenario, leg?: Leg) => flyTo(s, (x) => {
  // A pilot may line up a little ahead of the step.
  if (nextMessage(s, x) !== x.lineIndex || !lineAt(s, x).waiting || x.onAir || x.openSinceT === undefined || (leg && x.flight.speedKt > 0.5)) return false
  return waitsOnGroundFor(s, x.flight, x.detours)[0]?.where === leg
})
/** An aircraft that gets to this leg while the pilot is at the holding point. */
function met(leg: Leg, wingmen: Flight['wingmen'] = 0): { s: Scenario; x: LiveSession } {
  for (let call = 0; call < 3; call++) for (let before = 0; before < 150; before += 10) {
    const s = flight({ wingmen, others: [{ callsign: callsignOf({ name: 'Nitro' }), before: { call, s: before } }] })
    try {
      return { s, x: atHold(s, leg) }
    } catch { /* Not there at that time. */ }
  }
  throw new Error(`Nobody on ${leg}`)
}

describe('telling the others that the pilot waits', () => {
  it.each([[0, 'j\'ai visuel', 'je maintiens'], [3, 'on a visuel', 'on maintient']] as const)('is right for the leg of the aircraft, %i wingmen', (wingmen, sees, holds) => {
    for (const leg of ['base', 'final'] as const) {
      const { s, x } = met(leg, wingmen)
      const where = s.texts.where![leg]!
      const message = waiting(s, x, leg)
      expect(message.text).toBe(`Kobuleti, Archer, ${sees} sur un appareil ${where}, ${holds} point d'attente ${s.runway}.`)
      const said = speak(s, x, x.lineIndex, message)
      expect(said.faults).toEqual([])
      expect(said.onAir).toMatchObject({ passed: false, waitsFor: 'Nitro', text: message.text })
      // The usual message is still to be said, and the flight ends without a mistake.
      const over = lineOver(s, said)
      expect(over.lineIndex).toBe(x.lineIndex)
      expect(flyTo(s, (y) => stepOf(s, y) === "take-off" || stepOf(s, y) === "lead-run-up", over).faults.map((f) => [f.kind, f.message?.text])).toEqual([])
      // Once for each aircraft.
      if (waitsOnGroundFor(s, over.flight, over.detours).length) expect(judgeWait(s, over, lineAt(s, x), message).advice).toContain('déjà dit')
      const wrong = speak(s, x, x.lineIndex, waiting(s, x, leg === 'base' ? 'final' : 'base'))
      expect(wrong.faults).toMatchObject([{ kind: 'wrong', blocker: { callsign: 'Nitro', where: leg } }])
      expect(wrong.faults[0]!.message!.problems!.whys).toEqual([s.interpolate(`Ce n'est pas là qu'est l'autre appareil : Nitro est ${where}.`)])
    }
  })
  it('stays right when the aircraft has moved since the pilot began', () => {
    const { s, x } = met('base')
    let y = x
    while (waitsOnGroundFor(s, y.flight, y.detours)[0]?.where !== 'final') y = tick(s, y)
    while (y.onAir) y = tick(s, y)
    const before = waiting(s, x, 'base')
    expect(speak(s, y, y.lineIndex, { ...before, begun: x.flight }).faults).toEqual([])
    expect(speak(s, y, y.lineIndex, before).faults).toHaveLength(1)
  })
  it('may name the holding point too', () => {
    const { s, x } = met('base')
    const said = ['Kobuleti', 'Archer', `point d'attente ${s.runway}`, `j'ai visuel sur un appareil en base`, `je maintiens point d'attente ${s.runway}`]
    expect(compose(s, lineAt(s, x), said).problems).toBeUndefined()
    expect(compose(s, lineAt(s, x), said.with(2, `point d'attente ${s.otherRunway}`)).problems).toBeDefined()
  })
  it.each([0, 3] as const)('never takes the place of the line-up, once that one is late: %i wingmen', (wingmen) => {
    const { s, x: held } = met('base', wingmen)
    const index = held.lineIndex
    const message = { ...waiting(s, held, 'base'), about: lineIdAt(s, held, index)! }
    let x = held
    while (x.lineIndex === index || x.onAir) x = tick(s, x)
    expect(x.faults.map((f) => f.kind)).toEqual(['late'])
    const said = speak(s, x, index, message)
    expect(said.faults).toMatchObject([{ kind: 'late' }, { kind: 'wrong' }])
    expect(said.faults[0]!.saidLate).toBeUndefined()
    expect(said.faults[1]!.message!.problems!.whys).toEqual([lineAt(s, held).waiting!.gone])
    expect(said.log.at(-1)).toMatchObject({ passed: false })
    // The usual message, late, still counts.
    expect(speak(s, x, index, { ...rightMessage(s, lineAt(s, held)), about: message.about }).faults).toMatchObject([{ kind: 'late', saidLate: true }])
  })
  it('is only useless when the runway is free, and too early before the holding point', () => {
    const s = flight()
    const free = atHold(s)
    const said = speak(s, free, free.lineIndex, waiting(s, free, 'base'))
    expect(said.faults).toEqual([])
    expect(said.onAir!.waitsFor).toBeUndefined()
    expect(judgeWait(s, free, lineAt(s, free), waiting(s, free, 'base')).advice).toContain('la place est libre')
    const early = flyTo(s, (y) => stepOf(s, y) === 'taxi' && !y.onAir && lineAt(s, y).waiting !== undefined)
    expect(speak(s, early, nextMessage(s, early)!, waiting(s, early, 'base')).faults).toMatchObject([{ kind: 'early' }])
  })
  it('is too early on the taxiway for the right leg, and wrong for another one', () => {
    let seen = 0
    for (let before = 0; before < 150; before += 10) {
      const s = flight({ others: [{ callsign: callsignOf({ name: 'Nitro' }), before: { call: 0, s: before } }] })
      const x = flyTo(s, (y) => stepOf(s, y) === 'taxi' && !y.onAir && lineAt(s, y).waiting !== undefined)
      const leg = waitsOnGroundFor(s, x.flight, x.detours)[0]?.where
      if (leg !== 'base' && leg !== 'final') continue
      seen++
      const say = (where: Leg) => speak(s, x, nextMessage(s, x)!, waiting(s, x, where)).faults
      // With the aircraft, the explanation gives this message and not the line-up.
      expect(say(leg)).toMatchObject([{ kind: 'early', blocker: { where: leg } }])
      expect(say(leg === 'base' ? 'final' : 'base')).toMatchObject([{ kind: 'wrong', blocker: { where: leg } }])
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('is made of labels too, and does not mix with the line-up', () => {
    const { s, x } = met('base')
    const line = lineAt(s, x)
    const base = 'j\'ai visuel sur un appareil en base'
    const final = 'j\'ai visuel sur un appareil en finale'
    const holds = `je maintiens point d'attente ${s.runway}`
    expect(compose(s, line, ['Kobuleti', 'Archer', base, holds])).toMatchObject({ waits: 'base' })
    expect(compose(s, line, ['Archer', base, holds]).problems).toBeUndefined()
    expect(compose(s, line, ['Archer', base]).problems!.missing).toEqual(['Attente'])
    expect(compose(s, line, ['Archer', holds]).problems!.missing).toEqual(['Avion en vue'])
    expect(compose(s, line, ['Archer', base, final, holds]).problems!.whys).toEqual([expect.stringContaining('une seule position')])
    expect(compose(s, line, ['Archer', base, holds, 'je m\'aligne']).problems!.whys).toEqual([expect.stringContaining('l\'un ou l\'autre')])
    expect(compose(s, line, ['Archer', holds, base]).problems!.order).toBe(true)
    // The usual message is the same as ever.
    expect(compose(s, line, ['Kobuleti', 'Archer', `point d'attente ${s.runway}`, 'je m\'aligne']).waits).toBeUndefined()
  })
  it('is always in the list, somebody there or not, so it tells nothing; never with nobody around, nor with a tower', () => {
    const { s, x } = met('final')
    const free = atHold(flight())
    for (const [scenario, y] of [[s, x], [flight(), free]] as const) {
      const line = lineAt(scenario, y)
      const offer = waitOffer(scenario, line, y, y.flight)!
      expect(offer.sentences).toHaveLength(2)
      expect(offer.labels).toHaveLength(3)
      const list = offeredAt(scenario, line, y.flight, offer.labels.length)
      expect(labels(scenario, list).length + offer.labels.length).toBeLessThanOrEqual(9)
      expect(sentences(scenario, list).length + offer.sentences.length).toBeLessThanOrEqual(9)
    }
    expect(waitOffer(s, lineAt(s, x), x, x.flight)!.sentences[0]!.waits).toBe('final')
    const alone = flight({ others: [] })
    const z = atHold(alone)
    expect(waitOffer(alone, lineAt(alone, z), z, z.flight)).toBeUndefined()
    const tower = loadScenario('tour-de-piste')
    expect(Object.values(tower.texts.steps).flatMap((step) => step.radio ?? []).some((l) => l.who === 'pilot' && l.waiting)).toBe(false)
  })
  it('does not silence the others, nor delay the flight', () => {
    for (const wingmen of [0, 3] as const) {
      const { s, x } = met('base', wingmen)
      const end = (from: LiveSession) => flyTo(s, (y) => ['take-off', 'lead-run-up'].includes(stepOf(s, y)), from)
      const [quiet, said] = [end(x), end(speak(s, x, x.lineIndex, waiting(s, x, 'base')))]
      const calls = (y: LiveSession) => y.log.filter((l) => l.who === 'other' && !l.flight).map((l) => l.text)
      expect(calls(said)).toEqual(calls(quiet))
      expect(said.flight.t - quiet.flight.t).toBeLessThan(5)
    }
  })
})
