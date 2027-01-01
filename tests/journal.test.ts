import { afterEach, describe, expect, it, vi } from 'vitest'
import { exercises } from '../src/data'
import { offeredAt } from '../src/exercise/direction'
import { sentences } from '../src/exercise/live'
import { everyLesson, lessonScenario, type LessonSession } from '../src/exercise/lesson'
import { stepAt } from '../src/exercise/route'
import { exerciseIds, loadScenario, newFlight, type Scenario, type Wishes } from '../src/exercise/scenario'
import { drawnFor, FORMAT, scenarioOf, type Journal, type JournalMode } from '../src/journal/format'
import * as history from '../src/journal/history'
import * as lesson from '../src/journal/lesson'
import * as live from '../src/journal/live'
import { LONGEST, noteError, noteNoSound, onScreen, opened, startRecorder, type Recorder } from '../src/journal/record'
import { replay } from '../src/journal/replay'
import { fitting, forgetFlights, keep, kept, LARGEST, MOST, saveNow } from '../src/journal/store'
import { linesOf, tell } from '../src/journal/tell'
import * as steps from '../src/journal/session'
import { whoDoes } from '../src/exercise/participants'

function numbers(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
const WISHES: [string, Partial<Wishes>][] = [
  ['auto-information', { slips: true, traffic: 'some' }],
  ['auto-information', { start: 'arrival', slips: true, wingmen: 1 }],
  ['auto-information-ailier', { start: 'arrival', traffic: 'some', slips: true, wingmen: 3 }],
  ['tour-de-piste-ailier', { start: 'arrival', traffic: 'some', wingmen: 3 }],
  ['auto-information', { slips: true, traffic: 'some', stops: true }],
  ['tour-de-piste', { start: 'arrival', traffic: 'some', stops: true }],
  ['auto-information', { slips: true, traffic: 'some', movements: true }],
  ['tour-de-piste', { traffic: 'some', movements: true }],
  ['tour-de-piste', { start: 'arrival', traffic: 'some', mission: true }],
  ['auto-information', { start: 'arrival', slips: true, wingmen: 1, mission: true }],
]
const flightOf = (seed: number, [id, wishes]: [string, Partial<Wishes>]): Scenario => newFlight(id, numbers(seed), { start: 'parking', from: 'any', traffic: 'any', ...wishes })

function recorderOf(mode: JournalMode, s: Scenario, first: Parameters<typeof startRecorder>[1], lessonId?: string): Recorder {
  let now = 0
  return startRecorder({ format: FORMAT, id: 'test', version: 'test', date: '', mode, exam: false, lesson: lessonId, ...drawnFor(s), settings: {} }, first, () => now++)
}
/** As it is once saved, or sent. */
const saved = ({ journal }: Recorder): Journal => JSON.parse(JSON.stringify(journal)) as Journal

describe('what was drawn', () => {
  // `apart` leads back to the flight itself: it is compared there.
  const seen = (s: Scenario): unknown => JSON.parse(JSON.stringify(s, (key, x: unknown) => (key === 'apart' ? undefined : x)))
  it('gives the same flight again, for every exercise', () => {
    for (const id of exerciseIds) {
      for (let seed = 1; seed <= 12; seed++) {
        const s = newFlight(id, numbers(seed), {
          start: exercises[id]!.arrival && seed % 2 ? 'arrival' : 'parking', from: 'any', traffic: seed % 3 ? 'some' : 'any', slips: seed % 4 < 2, stops: seed % 4 === 1, movements: seed % 4 > 1, points: seed % 5 === 0,
          wingmen: ([0, 1, 3] as const)[seed % 3], together: seed % 4 === 0, aircraft: ['f16c', 'fa18c', undefined][seed % 3], callsign: seed % 2 ? undefined : { name: 'Rafale' },
        })
        expect(seen(scenarioOf(JSON.parse(JSON.stringify(drawnFor(s))) as Journal)), `${id} ${seed}`).toEqual(seen(s))
      }
    }
  })
  it('gives the same lesson again', () => {
    for (const x of everyLesson) {
      const s = lessonScenario(x, { slips: true })
      expect(seen(scenarioOf(JSON.parse(JSON.stringify({ mode: 'lesson', ...drawnFor(s) })) as Journal)), x.id).toEqual(seen(s))
    }
  })
})

/** The same flight to the last decimal, all that was said and every mistake included. */
function expectSame(recorder: Recorder, session: object) {
  const again = replay(saved(recorder))
  expect(recorder.journal.full).toBeUndefined()
  expect(again.same).toBe(true)
  expect(JSON.stringify(again.end)).toBe(JSON.stringify(session))
}

describe('in real time', () => {
  it.each(WISHES.map((x, i) => [i + 1, x] as const))('flies the same flight again, flight %i', (seed, wishes) => {
    const s = flightOf(seed, wishes)
    const random = numbers(100 + seed)
    let session: live.LiveSession = live.startLive(s)
    let film = history.liveFilm.record([], session)
    const recorder = recorderOf('live', s, session)
    const show = (now: live.LiveSession) => {
      session = now
      film = history.liveFilm.record(film, now)
    }
    let tries = 0
    let saidT = 0
    for (let frame = 0; frame < 6000 && session.phase === 'flying'; frame++) {
      const fast = frame % 400 < 150
      const voices = frame % 900 < 600
      live.flyFor(s, session, 0.1 + random(), show, fast, voices)
      if (session.onAir !== undefined && voices && random() < 0.3) show(random() < 0.3 ? live.cutShort(s, session, show) : live.lineOver(s, session))
      const index = live.nextMessage(s, session)
      if (index !== undefined && session.flight.t - saidT > 8 && !session.onAir && random() < (session.openSinceT === undefined ? 0.004 : 0.2)) {
        const line = live.pilotLine(s, index, live.wholeRouteOf(s, session))
        const list = live.shownSentences(s, offeredAt(s, line, session.flight))
        // The tower talks before that message: only the list has its words.
        const message = random() < 0.25 || index !== session.lineIndex ? list[Math.floor(random() * list.length)]! : live.nextWords(s, session)
        saidT = session.flight.t
        show(live.speak(s, session, index, { ...message, flight: line.flight, begun: session.flight }))
      }
      if (live.isTimeToTune(s, session) && random() < 0.1) show(live.tune(s, session))
      if (s.slips && !session.onAir && random() < 0.002) show(live.reply(s, session, { text: 'Test.' }))
      if ((session.phase as string) === 'stopped' || (tries < 3 && frame % 700 === 699)) {
        if (tries++ > 6) break
        film = history.liveFilm.resumeFrom(film, Math.floor(film.length * 0.7))
        session = film.at(-1)!.session
        saidT = session.flight.t
      }
    }
    expect(tries).toBeGreaterThan(0)
    expect(session.log.filter((x) => x.who === 'pilot').length).toBeGreaterThan(3)
    expectSame(recorder, session)
  })
})

describe('step by step', () => {
  let asked = 0
  it.each(WISHES.map((x, i) => [i + 1, x] as const))('flies the same flight again, flight %i', (seed, wishes) => {
    const s = flightOf(seed, wishes)
    const random = numbers(200 + seed)
    let session = steps.startSession(s)
    let film = history.record([], session)
    const recorder = recorderOf('steps', s, session)
    const show = (now: steps.Session) => {
      session = now
      film = history.record(film, now)
    }
    let moves = 0
    for (let i = 0; i < 200_000 && session.phase !== 'finished'; i++) {
      if (session.phase === 'decision') {
        const { options } = stepAt(s, session.route, session.stepIndex)
        const right = options.find((x) => x.correct)!
        show(steps.chooseAction(s, session, (random() < 0.3 ? options[Math.floor(random() * options.length)]! : right).id))
      } else if (session.phase === 'correction') show(steps.backToDecision(session))
      else if (session.phase === 'radio') {
        const lacks = random() < 0.3 ? sentences(s, offeredAt(s, steps.currentLine(s, session)!, session.flight)).find((x) => x.problems && steps.questionFor(s, session, x)) : undefined
        if (lacks) {
          show(steps.messageAsked(s, session, lacks, steps.lineOfStep(s, session)))
          asked++
        } else if (random() < 0.3) show(steps.messageMissed(session, 'Test.', undefined, steps.lineOfStep(s, session)))
        else show(steps.messagePassed(s, session, undefined))
      } else if (session.phase === 'radioDone') show(steps.leaveRadio(s, session))
      else if (session.phase === 'heard') {
        const mine = steps.mayAnswer(s, session)
        if (random() < 0.3) show(steps.answerOther(s, session, mine[Math.floor(random() * mine.length)]))
        else show(steps.mustAnswer(session) && session.heard!.told ? steps.answerOther(s, session, steps.rightAnswer(s, session)) : steps.keepQuiet(s, session))
      }
      else if (random() < 0.002) show(steps.skipAhead(s, session, (now) => (film = history.record(film, now))))
      else show(steps.tick(s, session))
      // Back to the past, then ahead to what the app would do.
      if (moves < 4 && i % 1500 === 1499) {
        const whole = history.toTheEnd(s, film)
        const index = moves++ % 2 ? Math.min(film.length + 40, whole.length - 1) : Math.floor(film.length / 2)
        film = history.resumeFrom(whole, index)
        session = film.at(-1)!.session
      }
    }
    expect(session.phase).toBe('finished')
    expect(moves).toBeGreaterThan(1)
    expectSame(recorder, session)
  })
  it('has asked for what was missing in some of these flights', () => expect(asked).toBeGreaterThan(0))
})

describe('a flight of each kind', () => {
  type Kind = [name: string, id: string, wishes: Partial<Wishes>, is: (s: Scenario) => unknown]
  const kinds: Kind[] = [
    ['Kutaisi, out', 'tour-de-piste', { traffic: 'none' }, (s) => !whoDoes(s, 'lands')],
    ['Kutaisi, out behind another aircraft', 'tour-de-piste', { traffic: 'some', wingmen: 1 }, (s) => whoDoes(s, 'lands')],
    ['Kobuleti Tower, out behind another aircraft', 'tour-kobuleti', { traffic: 'some', wingmen: 1 }, (s) => whoDoes(s, 'lands')],
    ['Kobuleti Tower, in', 'tour-kobuleti', { start: 'arrival', traffic: 'none' }, (s) => !whoDoes(s, 'lands') && s.gate !== s.downwindGate],
    ['Kutaisi, in', 'tour-de-piste', { start: 'arrival', traffic: 'none' }, (s) => !whoDoes(s, 'lands')],
    ['Kutaisi, in, and waits', 'tour-de-piste', { start: 'arrival', traffic: 'some' }, (s) => s.sequence === 'waits' && whoDoes(s, 'lands')],
    ['Kutaisi, in, and goes around', 'tour-de-piste', { start: 'arrival', wingmen: 1 }, (s) => s.sequence === 'around' && whoDoes(s, 'lands')],
    ['Kobuleti Tower, in, and waits', 'tour-kobuleti', { start: 'arrival', traffic: 'some' }, (s) => s.sequence === 'waits' && whoDoes(s, 'lands')],
    ['Kobuleti Tower, in, and goes around', 'tour-kobuleti', { start: 'arrival', traffic: 'some', wingmen: 3 }, (s) => s.sequence === 'around' && whoDoes(s, 'lands')],
    ['Kobuleti, out, with a visitor', 'auto-information', { slips: true }, (s) => whoDoes(s, 'visits')?.flies],
    ['Kobuleti, in, with a visitor', 'auto-information', { start: 'arrival', slips: true }, (s) => whoDoes(s, 'visits')],
    ['Kobuleti, out, in a flight', 'auto-information', { traffic: 'some', wingmen: 3 }, (s) => s.wingmen === 3],
    ['Kutaisi, in, back from a mission', 'tour-de-piste', { start: 'arrival', traffic: 'some', mission: true }, (s) => s.mission && whoDoes(s, 'lands')],
    ['Kobuleti, in, back from a mission in a flight', 'auto-information', { start: 'arrival', wingmen: 3, mission: true }, (s) => s.mission && s.wingmen === 3],
  ]
  const drawn = ([name, id, wishes, is]: Kind): Scenario => {
    for (let seed = 1; seed < 400; seed++) {
      const s = flightOf(seed, [id, wishes])
      if (is(s)) return s
    }
    throw new Error(`Never drawn: ${name}`)
  }
  it.each(kinds)('is the same again in real time, and told with who else is there: %s', (...kind) => {
    const s = drawn(kind)
    let session = live.startLive(s)
    const recorder = recorderOf('live', s, session)
    for (let i = 0; i < 60_000 && session.phase === 'flying'; i++) {
      live.flyFor(s, session, 0.1, (now) => (session = now), i % 4000 < 3000, false)
      if (live.isTimeToTune(s, session)) session = live.tune(s, session)
      const index = live.nextMessage(s, session)
      if (index !== undefined && live.readyToTalk(s, session)) session = live.speak(s, session, index, live.nextWords(s, session))
    }
    expect(session.phase).toBe('finished')
    expectSame(recorder, session)
    const about = tell(saved(recorder), true).about.join('\n')
    for (const x of s.others) expect(about).toContain(x.callsign.short)
    expect(about).toContain(`QNH ${s.conditions?.qnhHpa ?? s.qnhHpa}`)
  })
  it.each(kinds)('is the same again step by step: %s', (...kind) => {
    const s = drawn(kind)
    let session = steps.startSession(s)
    const recorder = recorderOf('steps', s, session)
    for (let i = 0; i < 200_000 && session.phase !== 'finished'; i++) {
      if (session.phase === 'decision') session = steps.chooseAction(s, session, stepAt(s, session.route, session.stepIndex).options.find((x) => x.correct)!.id)
      else if (session.phase === 'radio') session = steps.messagePassed(s, session, undefined)
      else session = session.phase === 'radioDone' ? steps.leaveRadio(s, session) : steps.tick(s, session)
    }
    expect(session.phase).toBe('finished')
    expectSame(recorder, session)
  })
  /** Behind another aircraft: « en vue » once it can be seen, or never. Every message when it is due, but for the words in `silent`. */
  function outBehind(silent?: string, says?: string) {
    const s = drawn(kinds[1]!)
    let session = live.startLive(s)
    const recorder = recorderOf('live', s, session)
    for (let i = 0; i < 60_000 && session.phase === 'flying'; i++) {
      live.flyFor(s, session, 0.1, (now) => (session = now), false, false)
      if (live.nextMessage(s, session) === undefined || !live.readyToTalk(s, session)) continue
      const words = live.nextWords(s, session, says)
      const looks = live.lineNow(s, session).unlessSaid && live.lookedFor(s, session)?.seen === false
      if (!looks && !(silent && words.text.includes(silent) && !session.asked)) session = live.speak(s, session, live.nextMessage(s, session)!, words)
    }
    expect(session.phase).toBe('finished')
    expectSame(recorder, session)
    return { session, journal: saved(recorder), said: session.log.filter((x) => x.who === 'pilot').map((x) => x.text) }
  }
  it('tells « pas visuel », then « en vue »', () => {
    const { session, said } = outBehind(undefined, 'taxi:any')
    expect(session.faults).toEqual([])
    const at = said.findIndex((x) => x.includes('pas visuel'))
    expect(at).toBeGreaterThan(0)
    // The tower may speak of it on its base, then on its final: the pilot answers each time.
    expect(said.slice(at).find((x) => !x.includes('pas visuel'))).toContain('en vue')
  })
  it('tells an oversight without a word about an error shown, and only at the end', () => {
    const { session, journal, said } = outBehind('en vue')
    expect(session.faults).toMatchObject([{ kind: 'late', quiet: true }])
    expect(said.join()).not.toContain('en vue')
    const lines = linesOf(tell(journal)).join('\n')
    expect(lines).toContain('Message oublié')
    expect(lines).not.toContain('Erreur signalée')
    const goesOn = { ...journal, last: { ...journal.last, phase: 'flying' } }
    expect(linesOf(tell(goesOn)).join()).not.toContain('Message oublié')
    expect(linesOf(tell(goesOn, true)).join()).toContain('Message oublié')
  })
  it('tells when the pilot is told an oversight after all', () => {
    const s = drawn(kinds[0]!)
    let session = live.startLive(s)
    const recorder = recorderOf('live', s, session)
    // Every call, but no answer to an order of the tower.
    for (let i = 0; i < 3000 && !session.faults.some((x) => !x.quiet); i++) {
      live.flyFor(s, session, 0.1, (now) => (session = now), false, false)
      const now = live.script(s, session.route)[session.lineIndex]
      if (now?.who === 'pilot' && !now.call.repeats && live.readyToTalk(s, session)) session = live.speak(s, session, live.nextMessage(s, session)!, live.nextWords(s, session))
    }
    expect(session.faults).toHaveLength(1)
    expectSame(recorder, session)
    expect(saved(recorder).entries.filter((x) => x.do === 'fault')).toMatchObject([{ quiet: true }, { again: true }])
    expect(linesOf(tell(saved(recorder), true)).filter((x) => x.includes('Erreur signalée'))).toHaveLength(1)
  })
  it('keeps the QNH of the tower for the end, and has the usual one when nothing tells it', () => {
    const s = Array.from({ length: 20 }, (_, i) => flightOf(i + 1, ['tour-de-piste', { traffic: 'none' }])).find((x) => x.qnhHpa !== 1013)!
    const journal = saved(recorderOf('live', s, live.startLive(s)))
    expect(tell(journal).about.join()).not.toContain('QNH')
    expect(tell(journal, true).about.join()).toContain(`QNH ${s.qnhHpa}`)
    expect(scenarioOf({ ...journal, flight: { ...journal.flight, qnhHpa: undefined } }).qnhHpa).toBe(1013)
  })
})

/** Another browser: its functions give another last decimal, once in three times each way. */
function elsewhere<T>(seed: number, work: () => T): T {
  const random = numbers(seed)
  const names = ['sin', 'cos', 'tan', 'asin', 'atan', 'atan2', 'hypot'] as const
  const own = Object.fromEntries(names.map((x) => [x, Math[x]])) as Record<string, (...x: number[]) => number>
  try {
    for (const x of names) Object.assign(Math, { [x]: (...given: number[]) => own[x]!(...given) * (1 + (Math.floor(random() * 3) - 1) * 2 ** -52) })
    return work()
  } finally {
    Object.assign(Math, own)
  }
}

describe('a flight of another browser', () => {
  const heard = (log: readonly { who: string; text: string }[]) => log.filter((x) => x.who === 'pilot').map((x) => x.text)
  it.each([1, 2, 3, 4, 5, 6])('can be flown again, step by step, flight %i', (seed) => {
    const s = newFlight('tour-kobuleti', numbers(seed), { start: 'arrival', from: 'east', traffic: 'none', wingmen: 1 })
    const [recorder, session] = elsewhere(seed, () => {
      let now = steps.startSession(s)
      const recorder = recorderOf('steps', s, now)
      let wrong = false
      for (let i = 0; i < 200_000 && now.phase !== 'finished'; i++) {
        if (now.phase === 'decision') {
          const { options } = stepAt(s, now.route, now.stepIndex)
          // One mistake, then another try.
          const option = options.find((x) => (wrong || now.stepIndex < 4 ? x.correct : !x.correct))!
          wrong ||= !option.correct
          now = steps.chooseAction(s, now, option.id)
        } else if (now.phase === 'correction') now = steps.backToDecision(now)
        else if (now.phase === 'radio') now = steps.messagePassed(s, now, undefined)
        else if (now.phase === 'radioDone') now = steps.leaveRadio(s, now)
        else now = steps.tick(s, now)
      }
      return [recorder, now] as const
    })
    expect(session.phase).toBe('finished')
    const again = replay(saved(recorder))
    expect(again.broken).toBeUndefined()
    expect(heard(again.end.log)).toEqual(heard(session.log))
    expect(again.same).toBe(true)
  })
  it.each([2, 14])('can be flown again in real time, by a pilot who talks at the first moment, flight %i', (seed) => {
    const s = newFlight('auto-information', numbers(seed), { start: 'arrival', from: 'any', traffic: 'some', wingmen: 3 })
    const [recorder, session] = elsewhere(seed, () => {
      let now = live.startLive(s)
      const recorder = recorderOf('live', s, now)
      for (let i = 0; i < 20_000 && now.phase === 'flying'; i++) {
        live.flyFor(s, now, 0.1, (x) => (now = x), true, false)
        const index = live.nextMessage(s, now)
        if (index !== undefined && now.openSinceT !== undefined && i % 7 === 0) now = live.speak(s, now, index, live.nextWords(s, now))
      }
      return [recorder, now] as const
    })
    expect(session.phase).toBe('finished')
    const again = replay(saved(recorder))
    expect(heard(again.end.log)).toEqual(heard(session.log))
    expect(again.same).toBe(true)
  })
})

describe('in a lesson', () => {
  it('flies the lesson again on the airfield of another exercise', () => {
    let seen = 0
    for (const course of everyLesson) {
      for (const exercise of Object.keys(course.reviews).filter((id) => course.reviews[id]!.here)) {
        const s = lessonScenario(course, { exercise })
        let session: LessonSession = lesson.cardsOf(course, s, lesson.lessonFilm(course, s))[0]!.session
        const recorder = recorderOf('lesson', s, session, course.id)
        for (let i = 0; i < 40; i++) session = session.explaining ? lesson.goOn(session) : lesson.flyLessonFor(course, s, session, 5, false).session
        const again = replay(saved(recorder))
        expect(again.s.exercise.id).toBe(exercise)
        expect(again.end).toEqual(session)
        expect(session.log.length).toBeGreaterThan(0)
        seen++
      }
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('flies the same lesson again, from any moment', () => {
    const course = everyLesson[0]!
    const s = lessonScenario(course)
    const random = numbers(7)
    const film = lesson.lessonFilm(course, s)
    let session: LessonSession = lesson.cardsOf(course, s, film)[1]!.session
    const recorder = recorderOf('lesson', s, session, course.id)
    const close = opened(recorder)
    let jumps = 0
    let owed = 0
    for (let i = 0; i < 20_000 && session.phase === 'flying'; i++) {
      const voices = i % 500 < 300
      if (session.explaining) session = lesson.goOn(session)
      else if (voices && lesson.saidNow(session) && random() < 0.2) session = lesson.flyLesson(course, s, session, true)
      else ({ session, owed } = lesson.flyLessonFor(course, s, session, owed + random(), voices))
      if (i % 400 === 399 && jumps++ < 3) recorder.follow((session = film[Math.floor(film.length / (jumps + 1))]!.session))
    }
    close()
    expect(session.phase).toBe('finished')
    expect(jumps).toBeGreaterThan(0)
    expectSame(recorder, session)
  })
})

describe('the journal', () => {
  const s = flightOf(1, WISHES[0]!)
  it('keeps the errors and the sounds that were not played, without an address', () => {
    const recorder = recorderOf('live', s, live.startLive(s))
    const close = opened(recorder)
    const error = new TypeError('no way')
    error.stack = 'TypeError: no way\n    at f (https://site.example.org/assets/index-abc.js:12:34)'
    noteError(error)
    noteNoSound(['a.mp3'], new Error('404'))
    close()
    noteError(error)
    expect(recorder.journal.entries).toEqual([
      expect.objectContaining({ do: 'error', error: 'TypeError: no way', where: ['index-abc.js:12:34'] }),
      expect.objectContaining({ do: 'noSound', files: ['a.mp3'], error: 'Error: 404' }),
    ])
  })
  it('keeps only the place where the pilot stops on the time bar', () => {
    const recorder = recorderOf('live', s, live.startLive(s))
    for (const to of [3, 2, 1]) recorder.note({ do: 'look', to })
    expect(recorder.journal.entries).toEqual([expect.objectContaining({ do: 'look', to: 1 })])
  })
  it('stops before it is too long, and can still be flown again', () => {
    const recorder = recorderOf('live', s, live.startLive(s))
    for (let i = 0; i < 20_000; i++) recorder.note({ do: 'pause', on: true })
    expect(recorder.journal.full).toBe(true)
    expect(JSON.stringify(recorder.journal).length).toBeLessThan(LONGEST + 100)
    expect(replay(saved(recorder)).same).toBe(true)
  })
  it('leaves alone a flight that has none', () => {
    const session = live.startLive(s)
    let last = session
    live.flyFor(s, session, 1, (now) => (last = now))
    expect(last.flight.t).toBeCloseTo(1)
  })
})

describe('the last flights', () => {
  const one = (id: string, more: Partial<Journal> = {}): Journal => ({ ...recorderOf('live', flightOf(1, WISHES[0]!), live.startLive(flightOf(1, WISHES[0]!))).journal, id, ...more })
  afterEach(() => {
    forgetFlights()
    vi.unstubAllGlobals()
  })
  function storage(limit = Infinity) {
    const all = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => all.get(k) ?? null,
      removeItem: (k: string) => all.delete(k),
      setItem(k: string, v: string) {
        if (v.length > limit) throw new Error('full')
        all.set(k, v)
      },
    })
  }
  it('are ten at most, from the newest one, each of them once', () => {
    storage()
    for (let i = 0; i < 13; i++) keep(one(`flight-${i}`))
    keep(one('flight-12', { exam: true }))
    saveNow()
    expect(kept().map((x) => x.id)).toEqual(Array.from({ length: MOST }, (_, i) => `flight-${12 - i}`))
    expect(kept()[0]!.exam).toBe(true)
    forgetFlights()
    expect(kept()).toEqual([])
  })
  it('leave the oldest ones when they are too long', () => {
    const long = Array.from({ length: 9 }, (_, i) => one(`flight-${i}`, { settings: { x: 'x'.repeat(200_000) } }))
    expect(fitting(long).length).toBeLessThanOrEqual(LARGEST)
    expect((JSON.parse(fitting(long)) as Journal[]).map((x) => x.id)).toEqual(long.slice(0, 7).map((x) => x.id))
  })
  it('never stop a flight: no storage, a full one, or something else in it', () => {
    keep(one('a'))
    expect(saveNow).not.toThrow()
    storage(10)
    keep(one('a'))
    expect(saveNow).not.toThrow()
    storage()
    localStorage.setItem('veaf-academy.flights', '{"a": 1}')
    expect(kept()).toEqual([])
  })
})

describe('in words', () => {
  const s = newFlight('auto-information', numbers(2), { start: 'parking', from: 'any', traffic: 'some' })
  it('tells what everybody says, once, and keeps the secrets of a flight that goes on', () => {
    let session = live.startLive(s)
    const recorder = recorderOf('live', s, session)
    const close = opened(recorder)
    expect(onScreen()).toBe(recorder.journal)
    live.flyFor(s, session, 5, (now) => (session = now), true, false)
    const index = live.nextMessage(s, session)!
    session = live.speak(s, session, index, live.nextWords(s, session))
    recorder.note({ do: 'pause', on: true })
    close()
    const told = tell(saved(recorder))
    expect(told.same).toBe(true)
    const [own] = session.log.filter((x) => x.who === 'pilot')
    expect(linesOf(told).filter((x) => x.includes(own!.text))).toHaveLength(1)
    expect(linesOf(told).at(-1)).toContain('Pause')
    const others = s.others[0]!.callsign.short
    expect(told.about.join()).not.toContain(others)
    expect(tell(saved(recorder), true).about.join()).toContain(others)
  })
  it('flies a flight at ×20 again, and tells the speeds that the pilot asked for', () => {
    let session = live.startLive(s)
    const recorder = recorderOf('live', s, session)
    recorder.note({ do: 'speed', rate: 20 })
    // The longest frame of the interface.
    for (let i = 0; i < 20; i++) live.flyFor(s, session, 0.25 * 20, (now) => (session = now), true, true)
    recorder.note({ do: 'speed', rate: 10, kept: true })
    for (let i = 0; i < 20; i++) live.flyFor(s, session, 0.25 * 10, (now) => (session = now), true, true)
    recorder.note({ do: 'speed' })
    live.flyFor(s, session, 1, (now) => (session = now), false, true)
    expect(session.log.length + session.faults.length).toBeGreaterThan(0)
    expectSame(recorder, session)
    const lines = tell(saved(recorder), true).lines.map((x) => x.text)
    expect(lines.filter((x) => /×|vitesse|accéléré/.test(x))).toEqual(['Temps à ×20, bouton maintenu', 'Temps à ×10, enclenché', 'Retour à la vitesse normale'])
  })
  it('still tells what the pilot did, when the flight cannot be flown again', () => {
    const recorder = recorderOf('live', s, live.startLive(s))
    recorder.note({ do: 'card', on: true })
    const told = tell({ ...saved(recorder), exercise: 'gone' })
    expect(told).toMatchObject({ same: false, broken: { why: expect.stringContaining('gone') as string } })
    expect(told.about[0]).toContain('gone')
    expect(told.lines.map((x) => x.text)).toEqual([expect.stringContaining("À partir d'ici"), 'Ouvre une fiche'])
  })
  it('tells the flight up to where it breaks, then what the pilot did', () => {
    const recorder = recorderOf('steps', s, steps.startSession(s))
    const journal = saved(recorder)
    const [first] = stepAt(s, steps.startSession(s).route, 0).options.filter((x) => x.correct)
    const entry = (more: object) => ({ t: 0, at: 0, ...more }) as Journal['entries'][number]
    journal.entries = [entry({ do: 'skip' }), entry({ do: 'choose', option: first!.id }), entry({ do: 'choose', option: 'gone' }), entry({ do: 'passed', text: 'Bonjour.' })]
    const whole = tell(saved(recorder), true)
    const told = tell(journal, true)
    expect(told.broken).toMatchObject({ entry: 2 })
    expect(told.same).toBe(false)
    expect(told.about).toEqual(whole.about)
    const lines = told.lines.map((x) => x.text)
    const at = lines.findIndex((x) => x.startsWith("À partir d'ici"))
    expect(at).toBeGreaterThan(0)
    expect(lines.slice(at + 1)).toEqual(['Bon choix : gone', 'Pilote : « Bonjour. »'])
  })
})

describe('the first call to the tower of Kobuleti', () => {
  it.each(['south', 'west'] as const)('is the same again, right or wrong: %s', (from) => {
    const s = newFlight('tour-kobuleti', numbers(4), { start: 'arrival', from, traffic: 'none' })
    for (const right of [true, false]) {
      let session = live.startLive(s)
      const recorder = recorderOf('live', s, session)
      const fly = (seconds: number) => live.flyFor(s, session, seconds, (now) => (session = now), true, false)
      fly(5)
      const index = live.nextMessage(s, session)!
      const words = live.nextWords(s, session)
      session = live.speak(s, session, index, right ? words : { ...words, intent: null })
      fly(60)
      expect(session.log.some((x) => x.who === 'pilot')).toBe(true)
      const again = replay(saved(recorder))
      expect(again.same).toBe(true)
      expect(again.end).toEqual(session)
    }
  })
})

describe('a flight that comes back to another runway, at Batumi', () => {
  const s = loadScenario('tour-batumi', undefined, { start: 'parking', weatherKnown: true, others: [], gate: 'South', wind: { fromDeg: 120, kt: 5 } })
  it('is the same again in real time, before and after a move in the film', () => {
    let session = live.startLive(s)
    let film = history.liveFilm.record([], session)
    const recorder = recorderOf('live', s, session)
    const show = (now: live.LiveSession) => {
      session = now
      film = history.liveFilm.record(film, now)
    }
    const fly = () => {
      for (let i = 0; i < 60_000 && session.phase === 'flying'; i++) {
        live.flyFor(s, session, 0.1, show, false, false)
        const index = live.nextMessage(s, session)
        if (index !== undefined && session.openSinceT !== undefined && !session.onAir) show(live.speak(s, session, index, { ...live.nextWords(s, session), flight: live.lineNow(s, session, index).flight, begun: session.flight }))
      }
      expect(session).toMatchObject({ phase: 'finished', faults: [] })
    }
    fly()
    const out = film.length
    show(live.comeBack(s, session))
    fly()
    expect(session.flight.onGround).toBe(true)
    // Back to the way out, where the runway is still the other one, then the whole flight again.
    film = history.liveFilm.resumeFrom(film, Math.floor(out * 0.8))
    session = film.at(-1)!.session
    fly()
    show(live.comeBack(s, session))
    fly()
    expectSame(recorder, session)
    const told = linesOf(tell(saved(recorder), true)).join('\n')
    expect(told).toContain('piste 31')
    expect(told).toContain('piste 13')
    expect(told).not.toMatch(/[{}]/)
  })
})

it('tells what the pilot did after each thing that they heard, step by step', () => {
  const s = newFlight('tour-de-piste', numbers(3), { start: 'parking', from: 'any', traffic: 'some', stops: true })
  let now = steps.startSession(s)
  const recorder = recorderOf('steps', s, now)
  while (now.phase !== 'heard') {
    if (now.phase === 'decision') now = steps.chooseAction(s, now, stepAt(s, now.route, now.stepIndex).options.find((x) => x.correct)!.id)
    else if (now.phase === 'radio') now = steps.messagePassed(s, now, undefined)
    else now = now.phase === 'radioDone' ? steps.leaveRadio(s, now) : steps.tick(s, now)
  }
  now = steps.keepQuiet(s, steps.answerOther(s, now))
  const lines = linesOf(tell(saved(recorder))).join('\n')
  expect(lines).toContain('Veut répondre')
  expect(lines).toContain("Écoute l'échange, et continue")
})
