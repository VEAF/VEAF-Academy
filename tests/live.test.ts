import { describe, expect, it } from 'vitest'
import { liveFilm, marksOf, retryIndex, places, type Moment } from '../src/exercise/history'
import {
  compose, cutShort, flyFor, flyLiveOn, isRefused, labels, lineOver, nextMessage, pilotLine, results, rightMessage, rightMessages, script, sentences, silentS, speak, startLive, tickLive, timeRate,
  type LiveSession, type Message,
} from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { hasWeather } from '../src/exercise/route'
import { loadScenario } from '../src/exercise/scenario'
import { warnings } from '../src/sim/flight'

const s = loadScenario('tour-de-piste')
const lines = script(s)
/** Index in the script of the nth message of the pilot in this step. */
const messageOf = (stepId: string, nth = 0) => {
  const step = s.exercise.steps.findIndex((x) => x.id === stepId)
  return lines.flatMap((x, i) => (x.stepIndex === step && x.who === 'pilot' ? [i] : []))[nth]!
}
const right = (index: number) => rightMessage(s, pilotLine(s, index))
const wrong = (index: number) => sentences(s, pilotLine(s, index)).find((x) => x.problems)!

/** Lets time go by, each sentence lasting four seconds, until something is true or the exercise ends. */
function wait(session: LiveSession, until: (x: LiveSession) => boolean): LiveSession {
  while (session.phase === 'flying' && !until(session)) {
    session = session.onAir && session.flight.t - session.onAir.t >= 4 ? lineOver(s, session) : tickLive(s, session)
  }
  return session
}
/** Flies until this message is due, everything right before it. */
function due(index: number): LiveSession {
  let session = startLive(s)
  for (;;) {
    session = wait(session, (x) => !x.onAir && x.openSinceT !== undefined)
    if (session.lineIndex === index) return session
    session = speak(s, session, session.lineIndex, right(session.lineIndex))
  }
}
const kinds = (session: LiveSession) => session.faults.map((f) => f.kind)

describe('a circuit without a mistake', () => {
  const end = flyLiveOn(s, startLive(s))

  it('ends at the parking, every message passed', () => {
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    expect(results(s, end)).toHaveLength(17)
    // Every message of a circuit, in order: nothing about the way out of the zone.
    expect(end.log.map((x) => x.line)).toEqual(end.log.map((x) => x.line).toSorted((a, b) => a - b))
    expect(end.log.map((x) => x.text).join()).not.toMatch(/OQIZO|sortie/)
  })
  it('flies the same path as the step-by-step mode', () => {
    const track = (trail: LiveSession['trail']) => trail.at(-1)!.distance
    expect(Math.abs(track(end.trail) - track(flyPerfectly(s).trail))).toBeLessThan(60)
  })
  it('never breaks a limit, and never stops between the take-off and the exit of the runway', () => {
    let rolling = false
    flyLiveOn(s, startLive(s), ({ flight, route, stepIndex }) => {
      expect(warnings(flight, s.world.performance)).toEqual([])
      const { id } = s.exercise.steps[route[stepIndex]!]!
      rolling = id !== 'taxi-back' && (rolling || (id === 'take-off' && flight.speedKt > 10))
      if (rolling && id !== 'landing') expect(flight.speedKt).toBeGreaterThan(0)
    })
  })
  it('leaves room to answer: each exchange can end before the next one, even at the last moment', () => {
    for (const index of results(s, end).map((x) => x.line!)) {
      // This message at the very end of its window, the others on time.
      let session = wait(due(index), (y) => y.faults.length > 0)
      expect(session.faults).toHaveLength(1)
      const lastT = session.flight.t - 0.5
      session = wait(due(index), (y) => y.flight.t >= lastT)
      session = speak(s, session, index, right(index))
      expect(flyLiveOn(s, session).faults, pilotLine(s, index).cue).toEqual([])
    }
  })
})

describe('the windows', () => {
  it('refuses a right message that comes too early, and still waits for it', () => {
    const base = messageOf('base')
    let session = wait(due(messageOf('downwind', 1)), () => true)
    session = wait(speak(s, session, session.lineIndex, right(session.lineIndex)), (x) => !x.onAir)
    expect(nextMessage(s, session)).toBe(base)
    session = speak(s, session, base, right(base))
    expect(kinds(session)).toEqual(['early'])
    expect(session.onAir?.passed).toBe(false)
    session = wait(session, (x) => x.openSinceT !== undefined && !x.onAir)
    expect(session.lineIndex).toBe(base)
    expect(session.log.at(-1)!.who).toBe('pilot')
    expect(flyLiveOn(s, speak(s, session, base, right(base))).faults).toHaveLength(1)
  })
  it('counts a late message once, and the tower still answers it', () => {
    const base = messageOf('base')
    let session = wait(due(base), (x) => x.late)
    expect(kinds(session)).toEqual(['late'])
    session = wait(speak(s, session, base, right(base)), (x) => x.log.at(-1)!.who === 'tower')
    expect(session.log.at(-1)!.line).toBe(base + 1)
    expect(session.faults).toMatchObject([{ kind: 'late', line: base, saidLate: true }])
  })
  it('forgets an exchange when the aircraft reaches the next one', () => {
    const session = wait(due(messageOf('downwind')), (x) => x.openSinceT !== undefined && x.lineIndex === messageOf('base'))
    expect(session.phase).toBe('flying')
    expect(session.faults).toMatchObject([{ kind: 'late', line: messageOf('downwind') }])
    expect(session.faults[0]!.saidLate).toBeUndefined()
    // The tower never asked for this one: nothing to blame.
    expect(results(s, session).find((x) => x.line === messageOf('downwind', 1))!.outcome).toBe('unsaid')
  })
  it('gives twelve seconds to answer the tower', () => {
    const answer = messageOf('crosswind')
    const session = due(answer)
    const late = wait(session, (x) => x.faults.length > 0)
    expect(late.flight.t - session.flight.t).toBeCloseTo(12, 0)
    expect(late.log.find((x) => x.t === late.faults[0]!.backToT)!.who).toBe('tower')
  })
  it('gives them again once the tower has repeated, and tells the pilot only after that', () => {
    const session = due(messageOf('crosswind'))
    const late = wait(session, (x) => x.faults.length > 0)
    expect(late.faults).toMatchObject([{ kind: 'late', quiet: true }])
    const free = wait(late, (x) => !x.onAir)
    const told = wait(free, (x) => x.faults.some((f) => !f.quiet))
    expect(told.flight.t - free.flight.t).toBeCloseTo(12, 0)
    expect(told.faults).toHaveLength(1)
  })
  it('does not mistake a message composed for the previous exchange for the present one', () => {
    const old = messageOf('downwind', 1)
    let session = wait(due(old), (x) => x.lineIndex === messageOf('base'))
    session = speak(s, session, old, right(old))
    expect(session.onAir!.passed).toBe(false)
    expect(session.faults).toMatchObject([{ kind: 'late', line: old, saidLate: true }])
  })
})

describe('a window while somebody else talks', () => {
  const somebody = (x: LiveSession): LiveSession => ({ ...x, onAir: { who: 'other', callsign: 'Ninja', text: 'Ninja, break.', line: -1, passed: false, t: x.flight.t } })
  /** The last second of the time to talk, for this message. */
  const lastSecond = (index: number) => {
    const { t } = wait(due(index), (x) => x.faults.length > 0).flight
    return wait(due(index), (x) => x.flight.t >= t - 1)
  }
  it.each([['a place', messageOf('base')], ['a time', messageOf('base', 1)]])('does not end, and leaves five seconds after them: %s', (_, index) => {
    const free = wait(somebody(lastSecond(index)), (x) => !x.onAir)
    expect(free.late).toBe(false)
    const said = speak(s, wait(free, (x) => x.flight.t > free.flight.t + 4.5), index, right(index))
    expect(said.onAir?.passed).toBe(true)
    expect(said.faults).toEqual([])
    const forgotten = wait(free, (x) => x.faults.length > 0)
    expect(forgotten.flight.t - free.flight.t).toBeCloseTo(5, 0)
    expect(forgotten.faults.map((x) => x.kind)).toEqual(['late'])
  })
  it('to answer the tower, their message does not count', () => {
    const index = messageOf('base', 1)
    const alone = wait(due(index), (x) => x.faults.length > 0).flight.t
    expect(wait(somebody(due(index)), (x) => x.faults.length > 0).flight.t).toBeCloseTo(alone + 4, 0)
  })
  it('still stops an aircraft without a clearance to land', () => {
    const talking = wait(due(messageOf('final')), () => false).flight.t - 3
    const stopped = wait(somebody(wait(due(messageOf('final')), (x) => x.flight.t >= talking)), () => false)
    expect(stopped.phase).toBe('stopped')
    expect(stopped.flight.onGround).toBe(false)
  })
})

describe('wrong messages', () => {
  it('gets no answer, and may be said again', () => {
    const final = messageOf('final')
    let session = speak(s, due(final), final, wrong(final))
    expect(kinds(session)).toEqual(['wrong'])
    session = wait(session, (x) => !x.onAir)
    expect(session.lineIndex).toBe(final)
    session = flyLiveOn(s, speak(s, session, final, right(final)))
    expect(session.phase).toBe('finished')
    expect(kinds(session)).toEqual(['wrong'])
  })
  it('is counted once when the pilot does not correct it', () => {
    const base = messageOf('base')
    const session = wait(speak(s, due(base), base, wrong(base)), (x) => x.lineIndex === messageOf('final'))
    expect(kinds(session)).toEqual(['wrong'])
  })
  it('waits while somebody talks', () => {
    const session = speak(s, due(0), 0, right(0))
    expect(speak(s, session, 0, right(0))).toBe(session)
  })
})

describe('clearances', () => {
  it('stops on short final without a clearance to land', () => {
    const session = wait(due(messageOf('final')), () => false)
    expect(session.phase).toBe('stopped')
    expect(session.flight.onGround).toBe(false)
    expect(session.flight.altitudeFt - s.world.elevationFt).toBeGreaterThan(150)
    expect(s.exercise.steps[session.stepIndex]!.id).toBe('final')
    expect(kinds(session)).toEqual(['late'])
  })
  it('does not stop while the tower is giving the clearance', () => {
    const final = messageOf('final')
    const stop = wait(due(final), () => false).flight.t
    const session = wait(due(final), (x) => x.flight.t > stop - 1)
    expect(flyLiveOn(s, speak(s, session, final, right(final))).phase).toBe('finished')
  })
  it('lands with a clearance that was not read back', () => {
    const session = wait(due(messageOf('final', 1)), (x) => x.flight.onGround)
    expect(session.phase).toBe('flying')
  })
  it('does not go to the parking without a clearance', () => {
    const session = wait(due(messageOf('landing')), () => false)
    expect(session.phase).toBe('stopped')
    expect(s.exercise.steps[session.stepIndex]!.id).toBe('landing')
    expect(kinds(session)).toEqual(['late'])
    // The clearance that was not read back is enough.
    expect(wait(due(messageOf('landing', 1)), () => false).phase).toBe('finished')
  })
  it('stays at the holding point without a clearance to take off, then stops', () => {
    const before = due(messageOf('holding-point'))
    const session = wait(before, () => false)
    expect(session.phase).toBe('stopped')
    expect(session.flight.speedKt).toBe(0)
    // The message is right a little before the aircraft stops there.
    expect(session.flight.t - before.flight.t).toBeGreaterThan(120)
    expect(session.flight.t - before.flight.t).toBeLessThan(150)
  })
  it.each([0, 1])('stays at the parking without a clearance to taxi, then stops (message %d)', (nth) => {
    const before = due(messageOf('contact', nth))
    const session = wait(before, () => false)
    expect(session.phase).toBe('stopped')
    expect(session.flight).toMatchObject({ x: before.flight.x, y: before.flight.y })
    expect(session.flight.t - before.flight.t).toBeCloseTo(120, 0)
  })
  it('takes off after the time to answer when the clearance was not read back', () => {
    const answer = messageOf('take-off')
    const session = wait(due(answer), (x) => x.late)
    expect(session.flight.speedKt).toBeLessThan(1)
    expect(wait(session, (x) => !x.flight.onGround).phase).toBe('flying')
  })
})

describe('at the parking', () => {
  const contact = messageOf('contact')
  const request = messageOf('contact', 1)
  const readback = messageOf('contact', 2)

  it('takes the first contact and the request in one message: the tower then answers both', () => {
    const [plain, all] = rightMessages(s, pilotLine(s, contact))
    expect(plain!.text).toBe('Kutaisi, Archer, bonjour.')
    expect(all!.text).toBe('Kutaisi, Archer, bonjour, un A-10 au parking, pour un tour de piste, demande roulage.')
    let session = speak(s, startLive(s), contact, all!)
    expect(nextMessage(s, session)).toBe(readback)
    session = wait(session, (x) => x.lineIndex === readback && x.openSinceT !== undefined)
    expect(session.log.map((x) => x.line)).toEqual([contact, readback - 1])
    const end = flyLiveOn(s, session)
    expect(end.faults).toEqual([])
    expect(results(s, end).map((x) => x.line)).not.toContain(request)
    expect(results(s, end)).toHaveLength(16)
  })
  it('hides the weather until the tower gives it', () => {
    const before = due(request)
    expect(hasWeather(s, before.log)).toBe(false)
    expect(before.log.map((x) => x.text).join()).not.toMatch(/07|070|1013/)
    expect(hasWeather(s, due(readback).log)).toBe(true)
    expect(s.texts.intro.map(s.interpolate).join()).not.toMatch(/07|070|1013/)
    const { situation, question, options } = s.texts.steps.contact!
    expect(s.interpolate([situation, question, ...Object.values(options).flatMap((x) => [x.text, x.explain])].join())).not.toMatch(/07|070|1013/)
    for (const line of [contact, request].map((x) => pilotLine(s, x))) {
      expect([...labels(s, line), ...sentences(s, line).map((x) => x.text)].join()).not.toMatch(/07|070|1013/)
    }
    expect(hasWeather(loadScenario('auto-information'), [])).toBe(true)
  })
  it('wants the runway and the QNH in the read-back, not the wind', () => {
    const line = pilotLine(s, readback)
    const [taxi, qnh, ready, callsign, otherRunway] = labels(s, line) as [string, string, string, string, string]
    const wind = 'vent 070 degrés 8 nœuds'
    expect(labels(s, line)).toContain(wind)
    expect(right(readback).text).toBe("Je roule point d'attente piste 07, QNH 1013, je rappelle prêt, Archer.")
    expect(compose(s, line, [taxi, qnh, ready, callsign])).toEqual(right(readback))
    expect(compose(s, line, [taxi, qnh, callsign])).toEqual({ text: "Je roule point d'attente piste 07, QNH 1013, Archer.", parts: [taxi, qnh, callsign] })
    const useless = compose(s, line, [taxi, wind, qnh, callsign])
    expect(useless).toMatchObject({ text: "Je roule point d'attente piste 07, vent 070 degrés 8 nœuds, QNH 1013, Archer.", parts: [taxi, wind, qnh, callsign] })
    expect(useless.problems).toBeUndefined()
    expect(useless.advice).toMatch(/inutile/)
    expect(compose(s, line, [taxi, ready, callsign]).problems).toMatchObject({ missing: ['QNH'], whys: [expect.stringContaining('QNH')] })
    expect(compose(s, line, [otherRunway, qnh, callsign]).problems).toMatchObject({ missing: [], whys: [expect.stringContaining('piste 07')] })
    // With the wind, what is wrong stays wrong.
    expect(compose(s, line, [taxi, wind, callsign])).toMatchObject({ problems: { missing: ['QNH'] } })
    const passed = speak(s, due(readback), readback, useless)
    expect(passed.onAir).toMatchObject({ passed: true, text: useless.text })
    expect(passed.faults).toEqual([])
  })
})

it('leaves the whole time to answer the tower, even when the next call is already possible', () => {
  const call = messageOf('base')
  const answer = messageOf('base', 1)
  // The base call, at the very end of its window.
  let session = due(call)
  for (let next = session; !next.late; next = tickLive(s, next)) session = next
  session = speak(s, session, call, right(call))
  session = wait(session, (x) => x.lineIndex === answer && x.openSinceT !== undefined)
  const asked = session.flight.t
  session = wait(session, (x) => x.flight.t >= asked + 11.5)
  session = speak(s, session, nextMessage(s, session)!, right(answer))
  expect(results(s, session).find((x) => x.line === answer)?.outcome).toBe('right')
  // The final call is still possible afterwards.
  session = wait(session, (x) => !x.onAir && x.openSinceT !== undefined)
  expect(session.lineIndex).toBe(messageOf('final'))
  expect(session.faults).toEqual([])
})

describe('composing', () => {
  const line = pilotLine(s, messageOf('final', 1))
  const [runway, landing, callsign, trap] = labels(s, line) as [string, string, string, string]

  it('accepts the labels in order, as the whole sentence', () => {
    expect(compose(s, line, [runway, landing, callsign])).toEqual(right(messageOf('final', 1)))
  })
  it('says what is wrong: a trap, an element missing, the order', () => {
    const problems = (...parts: string[]) => compose(s, line, parts).problems
    expect(problems(runway, landing, trap, callsign)).toEqual({ whys: [s.interpolate(line.traps[0]!.why)], missing: [], order: false })
    expect(problems(runway, landing)).toEqual({ whys: [], missing: ['Indicatif'], order: false })
    expect(problems(landing, callsign, runway)).toEqual({ whys: [], missing: [], order: true })
    expect(problems()?.missing).toHaveLength(3)
  })
  it('keeps the capital letters of the names only', () => {
    expect(compose(s, line, [callsign, runway, landing]).text).toBe("Archer, piste 07, j'atterris.")
    expect(compose(s, line, [landing, callsign]).text).toBe("J'atterris, Archer.")
  })
  it('never has the same label twice', () => {
    for (const x of lines) if (x.who === 'pilot') expect(new Set(labels(s, x.line)).size).toBe(labels(s, x.line).length)
  })
  it('fills every placeholder of the sentences', () => {
    const all = lines.flatMap((x) => (x.who === 'pilot' ? sentences(s, x.line) : []))
    for (const m of all) expect(m.text).not.toMatch(/[{}]/)
  })
})

it('slows down while the pilot composes, and never speeds up', () => {
  expect(timeRate({})).toBe(1)
  expect(timeRate({ composing: true })).toBe(0.5)
  expect(timeRate({ paused: true, composing: true, fast: 10 })).toBe(0)
})
it('goes faster on demand, but not while somebody talks or composes', () => {
  expect(timeRate({ fast: 5 })).toBe(5)
  expect(timeRate({ fast: 10 })).toBe(10)
  expect(timeRate({ fast: 20 })).toBe(20)
  expect(timeRate({ fast: 10, talking: true })).toBe(1)
  expect(timeRate({ fast: 20, talking: true })).toBe(1)
  expect(timeRate({ fast: 10, composing: true })).toBe(0.5)
})
it('cuts a message of the pilot or of the tower, which counts as heard to its end', () => {
  const heard = wait(startLive(s), (x) => x.openSinceT !== undefined)
  const said = speak(s, heard, heard.lineIndex, right(heard.lineIndex))
  const tower = cutShort(s, said)
  // The tower has the same rule as before: its answer is heard, unless it is cut too.
  expect(tower.onAir?.who).toBe('tower')
  const free = cutShort(s, tower)
  expect(free.onAir).toBeUndefined()
  expect(free.log).toEqual(tower.log)
  expect(free.log.map((x) => x.who)).toEqual(['pilot', 'tower'])
  expect(free.lineIndex).toBe(tower.lineIndex + 1)
  const end = flyLiveOn(s, free)
  expect(end.phase).toBe('finished')
  expect(end.faults).toEqual([])
})

describe('a fast flight, one second at a time', () => {
  /** The pilot has just said the first message that the tower answers. */
  const said = speak(s, due(0), 0, right(0))
  const fly = (session: LiveSession, voices: boolean) => {
    const seen: LiveSession[] = []
    const left = flyFor(s, session, 1, (x) => seen.push(x), true, voices)
    return { now: seen.at(-1)!, left, seen }
  }

  it('without the voices, goes on under the pilot and the tower, who keep the frequency busy as long', () => {
    let now = said
    const ends: number[] = []
    for (let i = 0; i < 30 && now.log.length < 3; i++) {
      const next = fly(now, false)
      // Nothing is lost: the whole second is flown, whoever begins or ends.
      expect(next.now.flight.t + next.left).toBeCloseTo(now.flight.t + 1)
      let before = now.onAir
      for (const x of next.seen) {
        if (before && x.onAir !== before) ends.push(x.flight.t - before.t - silentS(before))
        before = x.onAir
      }
      now = next.now
      if (!now.onAir) break
    }
    expect(now.log.map((x) => x.who)).toEqual(['pilot', 'tower'])
    expect(ends).toHaveLength(2)
    for (const late of ends) {
      expect(late).toBeGreaterThanOrEqual(-1e-6)
      expect(late).toBeLessThan(0.11)
    }
  })
  it('with the voices, waits for the interface to say that the sentence is over', () => {
    let now = said
    for (let i = 0; i < 20; i++) now = fly(now, true).now
    expect(now.onAir).toBe(said.onAir)
  })
  it('gives the same flight without the voices, at any speed', () => {
    const flight = (seconds: number) => {
      let session = startLive(s)
      while (session.phase === 'flying') {
        if (!session.onAir && session.openSinceT !== undefined && !session.tried) session = speak(s, session, session.lineIndex, right(session.lineIndex))
        flyFor(s, session, seconds, (x) => (session = x), true, false)
      }
      return session
    }
    const [slow, fast] = [flight(0.1), flight(0.5)]
    for (const x of [slow, fast]) {
      expect(x.phase).toBe('finished')
      expect(x.faults).toEqual([])
    }
    expect(fast.log.map((x) => x.text)).toEqual(slow.log.map((x) => x.text))
  })
})

describe('the film', () => {
  const recorded = (session: LiveSession, messages: (index: number) => Message | undefined) => {
    let film: Moment<LiveSession>[] = liveFilm.record([], session)
    while (session.phase === 'flying') {
      const message = !session.onAir && session.openSinceT !== undefined && !session.tried ? messages(session.lineIndex) : undefined
      if (message) session = speak(s, session, session.lineIndex, message)
      else if (session.onAir && session.flight.t - session.onAir.t >= 4) session = lineOver(s, session)
      else session = tickLive(s, session)
      film = liveFilm.record(film, session)
    }
    return film
  }
  const base = messageOf('base')
  const film = recorded(startLive(s), (i) => (i === base ? undefined : right(i)))

  it('marks the mistake, and goes back before it with the mistake still counted', () => {
    expect(film.filter((m) => m.error)).toHaveLength(1)
    const fault = film.at(-1)!.session.faults[0]!
    const back = liveFilm.resumeFrom(film, retryIndex(film, fault.backToT))
    const { session } = back.at(-1)!
    expect(session.flight.t).toBeLessThanOrEqual(fault.backToT)
    expect(session.openSinceT).toBeUndefined()
    const end = flyLiveOn(s, session)
    expect(end.phase).toBe('finished')
    expect(kinds(end)).toEqual(['late'])
  })
  it('has a mark for each message, and only a red one for a message in error', () => {
    const first = messageOf('contact', 1)
    const passed = marksOf(film, () => false).filter((x) => x.kind !== 'error')
    expect(passed.map((x) => x.said!.text)).toEqual(film.at(-1)!.session.log.map((x) => x.text))
    expect(new Set(passed.map((x) => x.kind))).toEqual(new Set(['sent', 'received']))
    const bad = recorded(startLive(s), (i) => (i === first ? wrong(i) : i < first ? right(i) : undefined))
    const marks = marksOf(bad, (x) => isRefused(bad.at(-1)!.session, x))
    expect(marks.flatMap((x) => (x.kind === 'error' && x.said ? [x.said.text] : []))).toEqual([wrong(first).text])
  })
  it('shows the rest without a mistake, and tells what the app said', () => {
    const whole = liveFilm.toTheEnd(s, film.slice(0, 20))
    expect(whole.at(-1)!.session.phase).toBe('finished')
    const where = places(whole)
    where.slice(1).forEach((place, i) => expect(place).toBeGreaterThan(where[i]!))
    expect(where.at(-1)).toBe(whole.at(-1)!.session.route.length)
    const jumped = liveFilm.resumeFrom(whole, whole.findIndex((m) => m.session.lineIndex === base))
    const outcomes = results(s, jumped.at(-1)!.session).map((x) => x.outcome)
    expect(outcomes).toContain('skipped')
    expect(outcomes.at(-1)).toBe('unsaid')
  })
})
