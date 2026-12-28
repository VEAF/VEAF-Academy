import { drawnOthers } from '../src/exercise/participants'
import { describe, expect, it } from 'vitest'
import { liveFilm, retryIndex, type Moment } from '../src/exercise/history'
import { dueIntent, labels, lineNow, lineOver, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { loadScenario, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messagePassed, startSession, tick, type Session } from '../src/exercise/session'
import { busy, busyWhy } from '../src/exercise/spacing'
import { lappingAt, turnNow, type OtherNow } from '../src/exercise/traffic'
import { legNow, onCrosswind } from '../src/exercise/turn'
import type { FlightState } from '../src/sim/flight'

const NM = 1852
const MY_360 = 'Kobuleti, Archer, 360 de retardement en vent arrière 07.'
const THEIR_360 = 'Kobuleti, Ninja, 360 de retardement en vent arrière 07.'

/** `call`, `before`: this many seconds after its call on the downwind leg, on the base leg or on the final when the flight begins. */
function flight(call: number, before: number, { runway = '07', off = 0, kt = 8, ...more }: Partial<Flight> & { runway?: string; off?: number; kt?: number } = {}): Scenario {
  const { deg } = runwayDirections(loadScenario('auto-information').airfield).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg + off), kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  return loadScenario('auto-information', conditions, { start: 'parking', weatherKnown: true, others: [{ callsign: { short: 'Ninja', spoken: 'Ninja' }, before: { call, s: before } }], ...more })
}
const ARRIVAL = { start: 'arrival', from: 'south' } as const
const stepOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const branch = (s: Scenario, f: FlightState) => legNow(s, f) ?? (onCrosswind(s, f) ? 'crosswind' : undefined)
const other = (s: Scenario, x: LiveSession) => lappingAt(s, x.flight.t, x.detours)[0]!

interface Plan {
  touches?: number
  visit?: (x: LiveSession) => void
  until?: (x: LiveSession) => boolean
  /** Says nothing of a 360. */
  careless?: boolean
}
/** Flies laps in real time, always right, with a 360 each time that one is due. */
function fly(s: Scenario, { touches = 1, visit, until, careless }: Plan = {}, x = startLive(s)): LiveSession {
  while (x.phase === 'flying' && !until?.(x)) {
    if (x.flight.t > 4000) throw new Error('Never ends')
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x) && !(careless && lineNow(s, x).optional)) {
      const landed = x.log.filter((l) => l.who === 'pilot' && l.text.includes('finale') && l.text.includes('toucher')).length
      const due = dueIntent(s, x) === 'delay' && !careless
      const intent = due ? 'delay' : stepOf(s, x) === 'arrival' ? 'downwind' : landed < touches ? 'touch' : 'stop'
      x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), intent, turnNow(s, lineNow(s, x), x.flight, x.detours)))
    } else x = tickLive(s, x)
  }
  return x
}
const texts = (x: LiveSession, who?: 'pilot' | 'other') => x.log.filter((l) => !who || l.who === who).map((l) => l.text)

/** Everywhere in the lap of the other aircraft. */
const PLACES = [0, 1, 2].flatMap((call) => [10, 40, 70, 100, 130].map((before) => [call, before] as const))
/** The first flight like this one, with the other aircraft anywhere. */
function find(like: (s: Scenario) => LiveSession | undefined, more: Parameters<typeof flight>[2] = {}): { s: Scenario; x: LiveSession } {
  for (const call of [0, 1, 2]) for (let before = 5; before < 180; before += 5) {
    const s = flight(call, before, more)
    const x = like(s)
    if (x) return { s, x }
  }
  throw new Error('Never seen')
}
/** An arrival is not in the circuit before the downwind leg, even when it flies above or beside it. */
const inTheCircuit = (s: Scenario, x: LiveSession) => {
  const step = stepOf(s, x)
  const leg = branch(s, x.flight)
  return ['join-downwind', 'enter-downwind', 'delay'].includes(step) || (step === 'descend-downwind' && leg === 'crosswind') ? undefined : leg
}

describe('one aircraft on each leg of the circuit', { timeout: 30_000 }, () => {
  const flights = ['07', '25'].flatMap((runway) => [{}, ARRIVAL].flatMap((start) => [{ off: 0, kt: 5 }, { off: 30, kt: 15 }].map((wind) => ({ runway, ...start, ...wind }))))
  it.each(flights)('holds for whole flights, without a 360 for ever: %o', (more) => {
    let theirs = 0
    let mine = 0
    for (const [call, before] of PLACES) {
      const s = flight(call, before, more)
      const what = `${call} ${before}`
      let second = -1
      let together = 0
      const x = fly(s, { touches: 2, visit: (now) => {
        if (Math.floor(now.flight.t) === second) return
        second = Math.floor(now.flight.t)
        const it = other(s, now)
        const [a, b] = [inTheCircuit(s, now), branch(s, it.flight)]
        // Who comes behind turns when the other one is about to leave the leg, seconds before.
        together = a && a === b ? together + 1 : 0
        expect(together, `${what} ${a} t ${second}`).toBeLessThanOrEqual(a === 'final' ? 0 : 10)
        const apart = Math.hypot(now.flight.x - it.flight.x, now.flight.y - it.flight.y)
        if (!now.flight.onGround && Math.abs(now.flight.altitudeFt - it.flight.altitudeFt) < 400) expect(apart, `${what} t ${second}`).toBeGreaterThan(NM)
      } })
      expect(x.phase, what).toBe('finished')
      expect(x.faults, what).toEqual([])
      const turns = (who: 'pilot' | 'other') => texts(x, who).filter((t) => t.includes('360')).length
      expect(turns('pilot'), what).toBeLessThanOrEqual(3)
      expect(turns('other'), what).toBeLessThanOrEqual(5)
      mine += turns('pilot')
      theirs += turns('other')
    }
    expect(mine).toBeGreaterThan(0)
    expect(theirs).toBeGreaterThan(0)
  })

  it('lets an arrival come down when the other aircraft has just taken off: that one waits', () => {
    const airborne = (x: LiveSession) => x.log.findLast((l) => l.who === 'other' && l.text.endsWith('airborne.'))?.t
    const { s, x } = find((s) => {
      // The end of the wide turn: the place is judged, a few seconds after « airborne ».
      const at = fly(s, { until: (y) => stepOf(s, y) === 'descend-downwind' })
      const t = airborne(at)
      return t !== undefined && at.flight.t - t < 10 ? at : undefined
    }, ARRIVAL)
    expect(x.faults).toEqual([])
    expect(texts(x, 'pilot').join()).not.toContain('360')
    const end = fly(s, {}, x)
    expect(end.faults).toEqual([])
    // It says so before the pilot is on the leg, and never comes close: see the whole flights.
    expect(texts(end, 'other')).toContain(THEIR_360)
  })
  it('makes the other one wait behind a pilot on the downwind leg, and it says so before it enters', () => {
    const { s, x } = find((s) => {
      const at = fly(s, { touches: 0, until: (y) => texts(y, 'other').includes(THEIR_360) })
      return at.phase === 'flying' ? at : undefined
    })
    expect(branch(s, x.flight)).toBe('downwind')
    expect(branch(s, other(s, x).flight)).toBe('crosswind')
    const end = fly(s, { touches: 0 }, x)
    expect(end.faults).toEqual([])
    // Then its call on the downwind leg, with its place.
    const after = texts(end, 'other').slice(texts(end, 'other').indexOf(THEIR_360) + 1)
    expect(after[0]).toMatch(/^Kobuleti, Ninja, (360 de retardement en )?vent arrière (main droite piste )?07/)
  })
  it('gives the way to the aircraft of the circuit when both get to the downwind leg together', () => {
    const { s, x } = find((s) => {
      const at = fly(s, { until: (y) => texts(y, 'pilot').includes(MY_360) || stepOf(s, y) === 'descend-downwind' })
      return texts(at, 'pilot').includes(MY_360) && branch(s, other(s, at).flight) !== 'downwind' ? at : undefined
    }, ARRIVAL)
    expect(x.faults).toEqual([])
    expect(fly(s, {}, x).faults).toEqual([])
  })
  it('does not see a helicopter, nor an aircraft that waits on the ground', () => {
    const { s, x } = find((s) => {
      const at = fly(s, { until: (y) => stepOf(s, y) === 'crosswind' && busy(s, 'downwind', y.flight, y.orders, y.detours) })
      return at.phase === 'flying' ? at : undefined
    })
    expect(lappingAt(s, x.flight.t, x.detours)).toHaveLength(1)
    const alone = loadScenario('auto-information', s.conditions, { start: 'parking', weatherKnown: true, others: [] })
    for (const zone of ['downwind', 'base', 'entry'] as const) expect(busy(alone, zone, x.flight, x.orders, x.detours)).toBe(false)
  })
})

describe('the end of the downwind leg', { timeout: 30_000 }, () => {
  /** The pilot at the end of the downwind leg, too close behind the other aircraft: they did not wait before that leg. */
  const tooClose = () => find((s) => {
    const at = fly(s, { careless: true, until: (y) => stepOf(s, y) === 'abeam' && !y.onAir && readyToTalk(s, y) && lineNow(s, y).optional === true })
    return at.phase === 'flying' ? { ...at, faults: [] } : undefined
  }, { off: 30, kt: 15 })
  const where = (it: OtherNow, s: Scenario) => branch(s, it.flight)

  it('is where the pilot waits when the final will not be free, with a 360 that they announce', () => {
    const { s, x } = tooClose()
    expect(['downwind', 'base', 'final']).toContain(where(other(s, x), s))
    const end = fly(s, {}, x)
    expect(texts(end, 'pilot')).toContain(MY_360)
    expect(end.faults).toEqual([])
    expect(end.route.map((i) => s.exercise.steps[i]!.id)).toContain('delay-downwind')
  })
  it('explains a turn made too early: who is there, where, and why it is for the pilot to wait', () => {
    const { s, x } = tooClose()
    const end = fly(s, { careless: true, until: (y) => y.faults.length > 0 }, x)
    expect(end.faults).toMatchObject([{ kind: 'busy', blocker: { callsign: 'Ninja' } }])
    const { blocker, id, backToT } = end.faults[0]!
    expect(s.exercise.steps[id!.step]!.id).toBe('abeam')
    const why = busyWhy(s, s.exercise.steps[id!.step]!, blocker!)
    expect(why).toMatch(/^Ninja est (en vent arrière|en base|en finale|sur la piste), devant vous\./)
    expect(why).toContain('360 de retardement')
    expect(backToT).toBeLessThan(end.flight.t)
  })
  it('is a mistake for a pilot who never talks too', () => {
    const { deg } = runwayDirections(loadScenario('auto-information').airfield).find((x) => x.name === '07')!
    let seen = 0
    for (const call of [0, 1, 2]) {
      const s = loadScenario('auto-information', { wind: { fromDeg: Math.round(deg), kt: 13 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { ...ARRIVAL, weatherKnown: true, others: drawnOthers(flight(call, 10)).others })
      let x = startLive(s)
      let taken = false
      while (stepOf(s, x) !== 'base') {
        x = x.onAir ? lineOver(s, x) : tickLive(s, x)
        if (stepOf(s, x) === 'abeam') taken = busy(s, 'base', x.flight, x.orders, x.detours)
      }
      const missed = x.faults.some((f) => f.kind === 'busy' && s.exercise.steps[f.id!.step]!.id === 'abeam')
      expect(missed, `call ${call}`).toBe(taken)
      if (missed) seen++
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('refuses « base » instead of the 360, and a 360 once the turn is made', () => {
    const { s, x } = tooClose()
    const base = sentences(s, lineNow(s, x)).find((m) => m.text === 'Kobuleti, Archer, base main droite piste 07.')!
    expect(speak(s, x, x.lineIndex, base)).toMatchObject({ faults: [{}], onAir: { passed: false } })
    const free = flight(0, 10, { others: [] })
    const line = free.texts.steps.base!.radio!.find((l) => l.who === 'pilot')!
    const late = sentences(free, line).find((m) => m.text === MY_360)!
    expect(late.problems!.whys.join()).toContain('Trop tard')
  })
  it('offers the same words before and after each turn: the list never says which message is due', () => {
    const s = flight(0, 10)
    const line = (step: string) => s.texts.steps[step]!.radio!.find((l) => l.who === 'pilot')!
    for (const [before, after] of [['crosswind', 'downwind'], ['delay-crosswind', 'downwind'], ['abeam', 'base'], ['delay-downwind', 'base']] as const) {
      expect(sentences(s, line(before)).map((m) => m.text).sort(), before).toEqual(sentences(s, line(after)).map((m) => m.text).sort())
      expect(labels(s, line(before)).toSorted(), before).toEqual(labels(s, line(after)).toSorted())
    }
  })
  it('lets the pilot make a 360 that nobody asks for', () => {
    const s = flight(0, 10, { others: [] })
    let asked = 0
    let x = startLive(s)
    while (x.phase === 'flying') {
      const line = !x.onAir && x.openSinceT !== undefined ? lineNow(s, x) : undefined
      if (x.onAir) x = lineOver(s, x)
      else if (line && ['crosswind', 'abeam'].includes(stepOf(s, x)) && asked < 2) {
        asked++
        x = speak(s, x, x.lineIndex, rightMessage(s, line, 'delay'))
      } else if (line && !line.optional) x = speak(s, x, x.lineIndex, rightMessage(s, line, 'stop'))
      else x = tickLive(s, x)
    }
    expect(asked).toBe(2)
    expect(x.faults).toEqual([])
    expect(x.route.map((i) => s.exercise.steps[i]!.id).at(-3)).toBe('roll-out')
  })
})

describe('the 360 of the others', { timeout: 30_000 }, () => {
  it('belong to the past: going back gives the same ones again', () => {
    const { s } = find((s) => (texts(fly(s, { touches: 2 }), 'other').includes(THEIR_360) ? startLive(s) : undefined))
    let film: Moment<LiveSession>[] = []
    const first = fly(s, { touches: 2, visit: (x) => (film = liveFilm.record(film, x)) })
    const said = first.log.find((l) => l.text === THEIR_360)!
    const back = liveFilm.resumeFrom(film, retryIndex(film, said.t - 5)).at(-1)!.session
    expect(back.detours.length).toBeLessThan(first.detours.length)
    const again = fly(s, { touches: 2 }, back)
    expect(again.log).toEqual(first.log)
    expect(again.detours).toEqual(first.detours)
  })
})

describe('the step-by-step mode', { timeout: 30_000 }, () => {
  it('follows the same rule, for both', () => {
    const steps = new Set<string>()
    let theirs = 0
    let closest = Infinity
    // The last one: the other aircraft waits for the pilot.
    for (const [call, before] of [...PLACES, [0, 60] as const]) {
      const s = flight(call, before, { off: 30, kt: 15 })
      let x: Session = startSession(s)
      let touches = 0
      while (x.phase !== 'finished') {
        const step = stepOf(s, x)
        const it = lappingAt(s, x.flight.t, x.detours)[0]!.flight
        if (!x.flight.onGround && !it.onGround) closest = Math.min(closest, Math.hypot(x.flight.x - it.x, x.flight.y - it.y))
        if (x.phase === 'decision') {
          if (step.startsWith('delay-')) steps.add(step)
          x = chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
        } else if (x.phase === 'radio') {
          if (step === 'final') touches++
          x = messagePassed(s, x, step === 'final' || step === 'downwind' ? (touches < 2 ? 'touch' : 'stop') : undefined)
        } else x = x.phase === 'radioDone' ? leaveRadio(s, x) : tick(s, x)
      }
      expect(x.scores).toEqual([])
      const mine = x.log.filter((l) => l.who === 'pilot' && l.text.includes('360')).length
      expect(mine).toBe(x.route.filter((i) => s.exercise.steps[i]!.id.startsWith('delay-')).length)
      expect(mine).toBeLessThan(5)
      theirs += x.log.filter((l) => l.who === 'other' && l.text.includes('360')).length
    }
    expect(closest).toBeGreaterThan(NM)
    expect([...steps]).toContain('delay-crosswind')
    expect(theirs).toBeGreaterThan(0)
  })
})
