import { describe, expect, it } from 'vitest'
import { everyLesson, lessonScenario } from '../src/exercise/lesson'
import { finishNow, flyLiveOn, startLive } from '../src/exercise/live'
import { emptyProgress, entryOf, fitting, LARGEST, merge, readProgress, record, startAgain, stateOf, writeProgress, type Attempt, type Progress } from '../src/progress/progress'
import { liveOutcome, stepsOutcome } from '../src/progress/results'
import { roleOf } from '../src/progress/role'
import { exercises } from '../src/data'
import { loadScenario } from '../src/exercise/scenario'

const attempt = (at: number, errors: number): Attempt => ({ at, errors, review: errors ? [{ lesson: 'depart', step: 'take-off', message: 1 }] : [] })
const flown = (lesson: string, at: number, errors: number, progress = emptyProgress(), role?: string) =>
  record(progress, lesson, (when) => ({ last: attempt(when, errors), best: attempt(when, errors) }), at, role)

/** Both orders give the same: merging never depends on which side comes first. */
const both = (a: Progress, b: Progress) => {
  const one = merge(a, b)
  expect(writeProgress(merge(b, a))).toBe(writeProgress(one))
  return one
}

describe('a progress saved', () => {
  it('is read again as it was', () => {
    const p = flown('depart', 10, 2)
    expect(readProgress(JSON.parse(writeProgress(p)))).toEqual(p)
  })
  it.each([null, undefined, 3, 'x', [], {}, { version: 'x' }, { version: 0, lessons: {} }])('is empty when it holds %j', (x) => {
    expect(readProgress(x)).toEqual(emptyProgress())
  })
  it('is left alone when a later version of the app wrote it', () => {
    expect(readProgress({ version: 2, lessons: {} })).toBe('newer')
  })
  it('leaves out what it cannot read, and keeps the rest', () => {
    const read = readProgress({
      version: 1, resetAt: 'x',
      lessons: {
        depart: { lead: { started: -1, seen: 5, last: { at: 'x', errors: 0 }, best: { at: 9, errors: 1, review: [{ lesson: 'depart' }, 3] } } },
        other: 3,
        empty: { lead: {} },
      },
    })
    expect(read).toEqual({ version: 1, resetAt: 0, lessons: { depart: { lead: { seen: 5, best: { at: 9, errors: 1, review: [] } } } } })
  })
  it('keeps a lesson that the app no longer has, for the device that still has it', () => {
    expect(entryOf(readProgress(JSON.parse(writeProgress(flown('retired', 3, 0)))) as Progress, 'retired').last?.errors).toBe(0)
  })
  it('follows a renamed lesson, with what it has under both names', () => {
    const saved = merge(flown('old', 10, 0), flown('new', 20, 3, flown('other', 1, 1)))
    const read = readProgress(saved, new Map([['old', 'new']])) as Progress
    expect(Object.keys(read.lessons)).toEqual(['new', 'other'])
    expect(entryOf(read, 'new')).toMatchObject({ last: { errors: 3 }, best: { errors: 0 } })
    expect(entryOf(read, 'other').last?.review[0]?.lesson).toBe('depart')
    const review = readProgress(flown('depart', 1, 1), new Map([['depart', 'leaving']])) as Progress
    expect(entryOf(review, 'leaving').last?.review[0]?.lesson).toBe('leaving')
  })
  it('does not take a name of the language for a lesson', () => {
    const read = readProgress(JSON.parse('{"version":1,"resetAt":0,"lessons":{"__proto__":{"lead":{"seen":1}},"constructor":{"lead":{"seen":2}}}}')) as Progress
    expect(entryOf(read, 'constructor').seen).toBe(2)
    expect(entryOf(read, 'toString')).toEqual({})
  })
})

describe('two progresses put together', () => {
  it('keep what only one of them has', () => {
    const p = flown('depart', 10, 2)
    expect(both(p, emptyProgress())).toEqual(p)
    expect(Object.keys(both(p, flown('other', 20, 0)).lessons)).toEqual(['depart', 'other'])
  })
  it('keep the last result and the best one', () => {
    const good = flown('depart', 10, 0)
    const bad = flown('depart', 20, 3)
    expect(entryOf(both(good, bad), 'depart')).toEqual({ last: attempt(20, 3), best: attempt(10, 0) })
  })
  it('choose the same whatever the order, when two results have the same date or the same errors', () => {
    both(flown('depart', 10, 1), flown('depart', 10, 2))
    both(flown('depart', 10, 1), flown('depart', 20, 1))
    const other = record(emptyProgress(), 'depart', () => ({ last: { ...attempt(10, 1), review: [] }, best: { ...attempt(10, 1), review: [] } }), 10)
    both(flown('depart', 10, 1), other)
  })
  it('give the same in any grouping, and nothing new when done twice', () => {
    const [a, b, c] = [flown('depart', 10, 1), flown('depart', 30, 4, flown('x', 2, 0)), flown('depart', 20, 0)]
    const one = merge(merge(a, b), c)
    expect(merge(a, merge(b, c))).toEqual(one)
    expect(merge(one, one)).toEqual(one)
    expect(merge(one, a)).toEqual(one)
  })
  it('keep each role apart', () => {
    const p = both(flown('depart', 10, 0), flown('depart', 20, 2, emptyProgress(), 'wingman'))
    expect(stateOf(entryOf(p, 'depart'))).toBe('passed')
    expect(stateOf(entryOf(p, 'depart', 'wingman'))).toBe('retry')
  })
})

describe('starting again', () => {
  it('forgets what was done before, also what another device still holds', () => {
    const old = flown('depart', 10, 0)
    const fresh = startAgain(old, 100)
    expect(fresh.lessons).toEqual({})
    expect(both(fresh, old)).toEqual(fresh)
    const elsewhere = flown('other', 200, 1, old)
    expect(Object.keys(both(fresh, elsewhere).lessons)).toEqual(['other'])
  })
  it('keeps what is done next, and forgets all the rest even with a clock that is late', () => {
    const fresh = startAgain(flown('depart', 1000, 0), 500)
    expect(fresh.resetAt).toBe(1000)
    expect(entryOf(flown('depart', 600, 2, fresh), 'depart').last?.errors).toBe(2)
  })
  it('does not let a result dated by a clock that was ahead hide the next ones', () => {
    const next = (p: Progress, errors: number) => record(p, 'depart', (at) => ({ last: attempt(at, errors), best: attempt(at, errors) }), 100)
    const ahead = flown('depart', 100_000, 2)
    expect(entryOf(next(ahead, 0), 'depart').last?.errors).toBe(0)
    expect(entryOf(next(next(startAgain(ahead, 100), 2), 0), 'depart').last?.errors).toBe(0)
  })
  it('keeps the latest start', () => {
    expect(both(startAgain(emptyProgress(), 10), startAgain(emptyProgress(), 20)).resetAt).toBe(20)
  })
})

it('says where the pilot stands', () => {
  expect(stateOf({})).toBe('none')
  expect(stateOf({ started: 1 })).toBe('started')
  expect(stateOf({ started: 2, seen: 1 })).toBe('seen')
  expect(stateOf({ seen: 1, last: attempt(2, 1) })).toBe('retry')
  expect(stateOf({ last: attempt(2, 0) })).toBe('passed')
})

it('fits what the service takes, whatever it has gathered', () => {
  let p = emptyProgress()
  const review = Array.from({ length: 8 }, (_, i) => ({ lesson: 'lesson-with-a-long-name', step: `step-with-a-long-name-${i}`, message: 1 }))
  for (let i = 0; i < 300; i++) p = record(p, `lesson-${i}`, (at) => ({ last: { at, errors: 8, review }, best: { at, errors: 8, review } }), 1000 + i)
  const small = fitting(p)
  expect(new TextEncoder().encode(writeProgress(small)).length).toBeLessThanOrEqual(LARGEST)
  // The newest stay.
  expect(entryOf(small, 'lesson-299').last?.errors).toBe(8)
  expect(fitting(flown('depart', 1, 1))).toEqual(flown('depart', 1, 1))
})

describe('a flight', () => {
  const lesson = everyLesson.find((x) => x.id === 'tour-de-piste-a10')!
  const s = lessonScenario(lesson)

  it('flown by the app is not a success of the pilot', () => {
    const outcome = liveOutcome(s, finishNow(s, flyLiveOn(s, startLive(s))))
    expect(outcome).toMatchObject({ lesson: 'tour-de-piste-a10', errors: 0, complete: false })
  })
  it('tells its mistakes, and the cards to read again', () => {
    const done = finishNow(s, flyLiveOn(s, startLive(s)))
    const line = done.log.find((x) => x.who === 'pilot' && x.line >= 0)!
    const id = { step: s.exercise.steps.findIndex((x) => x.id === 'take-off'), lap: 1, nth: 0 }
    const wrong = { ...done, faults: [{ kind: 'wrong' as const, line: line.line, id, flight: done.flight, backToT: 0 }] }
    const outcome = liveOutcome(s, wrong)
    expect(outcome.errors).toBe(1)
    expect(outcome.review).toEqual([{ lesson: 'tour-de-piste-a10', step: 'take-off', message: 1 }])
  })
  it('that stops is a mistake', () => {
    expect(liveOutcome(s, { ...startLive(s), phase: 'stopped' })).toMatchObject({ errors: 1, complete: false })
  })
  it('step by step counts the actions and the messages', () => {
    const step = s.exercise.steps.findIndex((x) => x.id === 'take-off')
    const route = s.exercise.steps.map((_, i) => i)
    const outcome = stepsOutcome(s, { route, scores: [{ step, lap: 1, actionErrors: 1, radioErrors: 2, missed: [0] }] }, false)
    expect(outcome).toMatchObject({ errors: 3, complete: true })
    expect(outcome.review).toHaveLength(1)
    expect(stepsOutcome(s, { route, scores: [] }, true)).toMatchObject({ errors: 0, complete: false, review: [] })
  })
})

describe('the last wingman', () => {
  const flights = Object.keys(exercises).filter((id) => exercises[id]!.follows).flatMap((id) => (['parking', 'arrival'] as const).flatMap((start) => ([1, 3] as const).map((wingmen) => [id, start, wingmen] as const)))
  it.each(flights)('gets their own lesson, and only their own cards: %s, %s, %i others', (id, start, wingmen) => {
    const s = loadScenario(id, undefined, { start, wingmen, from: 'north', weatherKnown: true, others: [] })
    const done = flyLiveOn(s, startLive(s))
    const { lesson } = liveOutcome(s, done)
    expect(lesson).toBe(start === 'parking' ? 'ailier-depart' : 'ailier-break')
    // Every message is wrong: each one has its card.
    const calls = done.log.filter((x) => x.who === 'pilot').length
    const { review } = stepsOutcome(s, { route: done.route, scores: done.route.map((step) => ({ step, lap: 1, actionErrors: 1, radioErrors: 0, missed: [] })) }, false)
    expect(review.length).toBeGreaterThanOrEqual(Math.min(calls, 3))
    for (const x of review) expect(roleOf(x.lesson), x.lesson).toBe('wingman')
  })
  it('keeps their results under their own name', () => {
    for (const { id, exercise } of everyLesson) expect(roleOf(id)).toBe(exercises[exercise]!.follows ? 'wingman' : 'lead')
    expect(everyLesson.filter((x) => roleOf(x.id) === 'wingman').map((x) => x.id)).toEqual(['ailier-depart', 'ailier-break'])
  })
})
