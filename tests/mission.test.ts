import { describe, expect, it } from 'vitest'
import { aircraft as allAircraft, exercises } from '../src/data'
import { arrivalState } from '../src/exercise/arrival'
import { compose, flyLiveOn, labels, lineNow, mayTune, nextMessage, nextWords, results, speak, startLive, tickLive, tune, lineOver, type LiveSession, type Message } from '../src/exercise/live'
import { loadScenario, MAGIC, newFlight, startState, type Flight, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { soundOf } from '../src/audio/lines'
import { unlisted } from './listed'
import { flyOn } from '../src/exercise/reference'

const bases = Object.values(exercises).filter((x) => x.mission && !x.follows).map((x) => x.id)
const flightOf = (more: Partial<Flight> = {}): Flight => ({ start: 'arrival', from: 'west', weatherKnown: true, others: [], mission: true, ...more })
const load = (id: string, more: Partial<Flight> = {}) => loadScenario(id, undefined, flightOf(more))
const TOWER = 'tour-de-piste'
const AUTO = 'auto-information-kutaisi'

/** Goes on while nobody talks for the pilot. `until`: nothing, or the one that stops it. */
function fly(s: Scenario, session: LiveSession, until: (x: LiveSession) => boolean, most = 400): LiveSession {
  const end = session.flight.t + most
  while (!until(session) && session.phase === 'flying' && session.flight.t < end) {
    session = session.onAir && session.flight.t - session.onAir.t >= 4 ? lineOver(s, session) : tickLive(s, session)
  }
  return session
}
const free = (x: LiveSession) => !x.onAir
const say = (s: Scenario, session: LiveSession, message: Message = nextWords(s, session, undefined, lineNow(s, session, nextMessage(s, session)!))) => speak(s, session, nextMessage(s, session)!, message)
/** The pilot ends with Magic, as they should. */
function withMagic(s: Scenario): LiveSession {
  let session = startLive(s)
  while (lineNow(s, session, nextMessage(s, session)!).magic) session = fly(s, say(s, fly(s, session, (x) => x.openSinceT !== undefined && free(x))), (x) => free(x) && !x.owed.length)
  return session
}
const whys = (x: LiveSession) => x.faults.flatMap((f) => f.message?.problems?.whys ?? []).join(' ')

describe('a return from a mission', () => {
  it('ends without a mistake, for each aircraft, alone or with wingmen', () => {
    for (const id of bases) for (const aircraft of exercises[id]!.aircraft) for (const wingmen of [0, 1, 3] as Wingmen[]) {
      const s = load(id, { aircraft, wingmen, from: exercises[id]!.mission!.value.from[0] })
      const session = flyLiveOn(s, startLive(s))
      const where = `${id} ${aircraft} ${wingmen}`
      expect(session.phase, where).toBe('finished')
      expect(session.faults, where).toEqual([])
      expect(results(s, session).some((x) => x.outcome === 'faulty'), where).toBe(false)
      expect(session.log[0]!.text, where).toMatch(/^Magic, Archer, RTB /)
    }
    expect(Object.keys(allAircraft)).toHaveLength(6)
  })

  it('is then where an ordinary arrival begins', () => {
    for (const id of bases) for (const from of exercises[id]!.mission!.value.from) for (const aircraft of exercises[id]!.aircraft) {
      const s = load(id, { from, aircraft })
      const there = arrivalState(s)
      const session = fly(s, startLive(s), (x) => x.flight.t >= 0)
      expect(Math.hypot(session.flight.x - there.x, session.flight.y - there.y), `${id} ${from} ${aircraft}`).toBeLessThan(150)
      expect(session.flight.altitudeFt).toBeCloseTo(there.altitudeFt, 0)
    }
  })

  it('goes step by step too', () => {
    for (const id of bases) for (const wingmen of [0, 1] as Wingmen[]) {
      const s = load(id, { wingmen, from: exercises[id]!.mission!.value.from[0] })
      const ids: string[] = []
      const end = flyOn(s, startSession(s), (x) => void (ids.at(-1) !== s.exercise.steps[x.route.at(-1)!]!.id && ids.push(s.exercise.steps[x.route.at(-1)!]!.id)))
      expect(ids.slice(0, wingmen ? 3 : 2), id).toEqual(wingmen ? ['mission', 'lead-tune', 'lead-field-check-in'] : ['mission', 'tune'])
      expect(end.phase, id).toBe('finished')
    }
  })

  it('has the tower and Magic, or neither', () => {
    const heard = (s: Scenario) => flyLiveOn(s, startLive(s)).log
    const tower = heard(load(TOWER))
    expect(tower.slice(0, 3).map((x) => [x.who, x.text])).toEqual([
      ['pilot', 'Magic, Archer, RTB Kutaisi.'],
      ['tower', 'Archer, contactez Kutaisi sur 134 décimale 0.'],
      ['pilot', 'Kutaisi 134 décimale 0, Archer.'],
    ])
    expect(tower[1]!.magic).toBe(true)
    const auto = heard(load(AUTO))
    expect(auto[0]!.text).toBe('Magic, Archer, RTB Kutaisi, je quitte la fréquence, au revoir.')
    expect(auto.some((x) => x.who === 'tower')).toBe(false)
  })

  it('has the exchange with Magic over before the airfield, even when it is repeated', () => {
    const s = load(TOWER)
    let session = startLive(s)
    session = fly(s, session, (x) => x.flight.t > -76)
    session = fly(s, say(s, session), (x) => x.log.filter((y) => y.who === 'tower').length === 2)
    session = fly(s, session, free)
    session = fly(s, say(s, session), free)
    expect(session.flight.t).toBeLessThan(0)
    // Only the silence of the pilot, which the results tell.
    expect(session.faults.map((x) => x.quiet)).toEqual([true])
  })

  it('tells who stays silent that Magic waits, and goes on', () => {
    for (const id of [TOWER, AUTO]) {
      const s = load(id)
      const session = fly(s, startLive(s), (x) => x.flight.t > -60)
      expect(session.faults.map((x) => x.kind), id).toEqual(['late'])
      const next = tune(s, session)
      expect(next.faults, id).toHaveLength(1)
      expect(lineNow(s, next, nextMessage(s, next)!).magic, id).toBeUndefined()
    }
  })

  it('explains a wrong read-back', () => {
    const s = load(TOWER)
    let session = fly(s, say(s, fly(s, startLive(s), (x) => x.openSinceT !== undefined)), (x) => x.log.length === 2 && free(x))
    session = say(s, session, compose(s, lineNow(s, session, nextMessage(s, session)!), [`Kutaisi ${s.interpolate('{otherMhz}')}`, 'Archer']))
    expect(whys(session)).toContain('134 décimale 0')
    session = fly(s, session, free)
    session = say(s, session)
    expect(session.log.at(-1)!.passed).toBe(true)
  })

  it('does not let the pilot talk to the airfield before they change', () => {
    for (const id of [TOWER, AUTO]) {
      const s = load(id)
      const left = withMagic(s)
      const early = say(s, left)
      expect(early.log.at(-1)!.passed, id).toBe(false)
      expect(whys(early), id).toContain('encore sur la fréquence de Magic')
      const tuned = fly(s, tune(s, left), (x) => x.openSinceT !== undefined)
      expect(tuned.flight.t, id).toBeLessThan(0)
      const called = say(s, tuned)
      expect(called.faults, id).toEqual([])
      expect(called.log.at(-1)!.passed, id).toBe(true)
      expect(mayTune(s, fly(s, called, free)), id).toBe(false)
    }
  })

  it('explains the frequency of another airfield, and lets the pilot change again', () => {
    const s = load(TOWER)
    const wrong = tune(s, withMagic(s), 'batumi')
    expect(whys(say(s, wrong))).toContain("la fréquence d'un autre terrain")
    const right = fly(s, tune(s, wrong), (x) => x.openSinceT !== undefined)
    expect(say(s, right).faults).toEqual([])
  })

  it('tells who leaves Magic without a word', () => {
    for (const id of [TOWER, AUTO]) {
      const s = load(id)
      const session = tune(s, startLive(s))
      expect(session.faults.map(({ kind, radio }) => [kind, radio]), id).toEqual([['late', 'left']])
      const end = flyLiveOn(s, session)
      expect(end.phase, id).toBe('finished')
      expect(end.faults, id).toHaveLength(1)
    }
  })

  it('stops a pilot who never calls the tower', () => {
    const s = load(TOWER)
    const session = fly(s, withMagic(s), () => false, 3000)
    expect(session.phase).toBe('stopped')
    expect(session.faults.find((x) => x.radio)?.radio).toBe('onMagic')
  })

  it('hears nobody at the airfield before the change', () => {
    for (const id of bases) for (let i = 0; i < 6; i++) {
      let seed = i * 97 + 1
      const s = newFlight(id, () => ((seed = (seed * 16807) % 2147483647) / 2147483647), { start: 'arrival', from: 'any', traffic: 'some', movements: true, slips: true, mission: true, wingmen: 0 })
      expect(s.mission, id).toBeDefined()
      const session = fly(s, withMagic(s), (x) => x.flight.t > 30 + 15 * i)
      expect(session.log.filter((x) => x.who === 'other' && !x.unheard), id).toEqual([])
      const tuned = tune(s, { ...session, onAir: undefined })
      expect(tuned.orders.tuned).toBeUndefined()
      const end = flyLiveOn(s, tuned)
      expect(end.phase === 'finished' || end.phase === 'stopped', id).toBe(true)
    }
  })

  it('has the wingmen on the new frequency before the leader calls', () => {
    for (const id of [TOWER, AUTO]) {
      const s = load(id, { wingmen: 3 })
      let session = withMagic(s)
      const soon = speak(s, session, nextMessage(s, session)! + 1, { text: "Flight, on s'annonce.", flight: true })
      expect(soon.orders.checkIn, id).toBeUndefined()
      expect(whys(soon), id).toContain('réponses de vos ailiers')
      session = say(s, fly(s, session, (x) => x.openSinceT !== undefined))
      expect(session.log.at(-1)!.text, id).toBe('Flight, on passe sur Kutaisi.')
      session = fly(s, tune(s, session), (x) => x.openSinceT !== undefined)
      session = say(s, session)
      session = fly(s, session, (x) => x.openSinceT !== undefined)
      expect(session.log.filter((x) => x.who === 'other').map((x) => x.text), id).toEqual(['Archer 2.', 'Archer 3.', 'Archer 4.'])
      expect(labels(s, lineNow(s, session)), id).toContain('Archer leader')
      expect(say(s, session).faults, id).toEqual([])
    }
  })

  it('comes only from where no mountain is in the way', () => {
    expect(load(TOWER, { from: 'east' }).mission).toBeUndefined()
    for (const id of bases) for (let i = 0; i < 40; i++) {
      let n = 0
      const s = newFlight(id, () => ((i * 0.025 + n++ * 0.37) % 1), { start: 'arrival', from: 'any', traffic: 'any', mission: true })
      expect(exercises[id]!.mission!.value.from, id).toContain(s.from)
      expect(s.mission, id).toBeDefined()
    }
    expect(startState(load(TOWER)).t).toBe(-120)
    expect(startLive(load(TOWER)).orders.tuned).toBe(MAGIC)
    expect(startLive(load(TOWER, { mission: undefined })).orders).not.toHaveProperty('tuned')
  })
  it('has a sound for each sentence', () => {
    for (const id of bases) for (const wingmen of [0, 3] as Wingmen[]) {
      const s = load(id, { wingmen, from: exercises[id]!.mission!.value.from[0] })
      expect(flyLiveOn(s, startLive(s)).log.flatMap((x) => unlisted(soundOf(s, x))), `${id} ${wingmen}`).toEqual([])
    }
  })
})
