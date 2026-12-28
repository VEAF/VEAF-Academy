import { describe, expect, it } from 'vitest'
import { record, resumeFrom, skippedSteps, toTheEnd } from '../src/exercise/history'
import { flyOn } from '../src/exercise/reference'
import { inCircuit, loadScenario, newFlight, runwayDirections, type Flight, type Scenario, type Slips, type Wishes } from '../src/exercise/scenario'
import { answerOther, backToDecision, heardNow, keepQuiet, mayAnswer, mustAnswer, rightAnswer, shownStep, skipAhead, startSession, tick, type Session } from '../src/exercise/session'
import { othersAt } from '../src/exercise/traffic'
import type { SlipKind } from '../src/data/schema'

const NM = 1852
const callsign = (name: string) => ({ short: name, spoken: name })
const never = [{ runway: false, turn: false }]
const visit = (when: NonNullable<Slips['visitor']>['when']): Slips => ({ calls: never, visitor: { callsign: callsign('Nitro'), when } })
const lapping = (call: number, s: number): Flight['others'] => [{ callsign: callsign('Bengal'), before: { call, s } }]

function flight(slips: Slips | undefined, others: Flight['others'] = [], more: Partial<Flight> = {}, id = 'auto-information'): Scenario {
  const { deg } = runwayDirections(loadScenario(id).airfield)[0]!
  const conditions = id === 'auto-information' ? { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 } : undefined
  return loadScenario(id, conditions, { start: 'parking', weatherKnown: true, others, slips, stops: true, ...more })
}
function numbers(seed: number) {
  let state = seed
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
const drawn = (id: string, seed: number, wishes: Partial<Wishes> = {}) => newFlight(id, numbers(seed), { start: 'parking', from: 'any', traffic: 'some', slips: true, stops: true, ...wishes })

/** Every stop of a flight without a mistake of the pilot. */
function stopsOf(s: Scenario): { stops: Session[]; end: Session } {
  const stops: Session[] = []
  const end = flyOn(s, startSession(s), (x) => void (x.phase === 'heard' && stops.push(x)))
  return { stops, end }
}
/** Up to the first stop like this one. */
const upTo = (s: Scenario, like: (x: Session) => boolean) => {
  const x = flyOn(s, startSession(s), undefined, undefined, (y) => y.phase === 'heard' && like(y))
  expect(x.phase).toBe('heard')
  return x
}
const texts = (x: Session) => x.log.map(({ who, callsign, text }) => `${callsign ?? who} ${text}`)

const cases: Record<SlipKind, () => Scenario> = {
  runway: () => flight(visit('takeoff')),
  final: () => flight(visit('holding')),
  wrongRunway: () => flight({ calls: [{ runway: true, turn: false }] }, lapping(1, 15)),
  turn: () => flight({ calls: [{ runway: false, turn: true }] }, lapping(0, 85)),
}

describe('the flight stops when the others have talked', () => {
  it('and stays the same flight, with and without a tower', () => {
    const tower = { first: 'Saphir' }
    for (const s of [
      flight({ calls: never }, lapping(1, 15)), flight({ calls: never }, lapping(2, 10), { start: 'arrival', from: 'south', wingmen: 1 }),
      flight(undefined, [], tower, 'tour-de-piste'), flight(undefined, [], { ...tower, start: 'arrival', from: 'south', waits: true }, 'tour-de-piste'),
    ]) {
      const { stops, end } = stopsOf(s)
      expect(stops.length, s.exercise.id).toBeGreaterThan(2)
      const without: Scenario = { ...s, stops: undefined }
      const same = flyOn(without, startSession(without))
      expect({ log: end.log, trail: end.trail, detours: end.detours, scores: end.scores }).toEqual({ log: same.log, trail: same.trail, detours: same.detours, scores: same.scores })
      expect(end.phase).toBe('finished')
    }
  })
  it('once for a whole exchange with the tower, and nobody moves meanwhile', () => {
    const { stops } = stopsOf(flight(undefined, [], { first: 'Saphir' }, 'tour-de-piste'))
    const s = flight(undefined, [], { first: 'Saphir' }, 'tour-de-piste')
    for (const x of stops) {
      expect(heardNow(s, x).map((y) => y.who)).toEqual(['other', 'tower', 'other'])
      expect(tick(s, x)).toBe(x)
      expect(skipAhead(s, x)).toBe(x)
    }
  })
  it('never for a wingman of the pilot, nor for who follows a leader', () => {
    const s = flight({ calls: never }, lapping(1, 15), { start: 'arrival', from: 'south', wingmen: 3 })
    const { stops, end } = stopsOf(s)
    expect(end.log.some((x) => x.callsign?.startsWith(`${s.callsign.short} `))).toBe(true)
    expect(new Set(stops.flatMap((x) => heardNow(s, x).map((y) => y.callsign)))).toEqual(new Set(['Bengal']))
    expect(stopsOf(drawn('auto-information-ailier', 3, { start: 'arrival', wingmen: 1 })).stops).toEqual([])
  })
  it('never before the pilot can answer: these answers name the runway', () => {
    const s = flight({ calls: never }, lapping(0, 5), { start: 'arrival', from: 'south', weatherKnown: false })
    const { stops, end } = stopsOf(s)
    const first = end.log.find((x) => x.who === 'other')!
    expect(stops.length).toBeGreaterThan(0)
    expect(stops[0]!.flight.t).toBeGreaterThan(first.t)
  })
  it('a number of times that stays bearable, whatever is drawn, and it always ends', () => {
    for (const [id, most, wishes] of [['auto-information', 20, {}], ['auto-information', 20, { start: 'arrival' }], ['auto-information', 14, { start: 'arrival', wingmen: 1 }], ['tour-de-piste', 10, { start: 'arrival' }], ['tour-kobuleti', 10, { start: 'arrival' }]] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        const s = drawn(id, seed, wishes)
        const { stops, end } = stopsOf(s)
        expect([end.phase, end.scores], `${id} ${seed}`).toEqual(['finished', []])
        expect(stops.length, `${id} ${seed}`).toBeLessThanOrEqual(most)
      }
    }
  })
})

describe.each(Object.keys(cases) as SlipKind[])('the mistake « %s »', (kind) => {
  const s = cases[kind]()
  const x = upTo(s, (y) => y.heard!.slip?.kind === kind)
  it('is heard like the rest: nothing else changes', () => {
    expect(heardNow(s, x).at(-1)!.text).toBe(x.heard!.slip!.heard)
    expect([x.heard!.told, x.scores]).toEqual([undefined, []])
    const usual = upTo(s.others.length > 0 && kind !== 'runway' ? s : flight({ calls: never }, lapping(1, 15)), (y) => !y.heard!.slip)
    expect(mayAnswer(s, x)).toHaveLength(mayAnswer(s, usual).length)
  })
  it('is put right by the right answer, and the other one says so', () => {
    const next = answerOther(s, x, rightAnswer(s, x))
    expect(next.phase).not.toBe('heard')
    expect(next.scores).toEqual([])
    const [mine, theirs] = next.log.slice(-2)
    expect([mine!.who, mine!.refused, theirs!.who, theirs!.callsign]).toEqual(['pilot', undefined, 'other', x.heard!.slip!.callsign])
    expect(flyOn(s, next).phase).toBe('finished')
  })
  it('is told to who lets it go, once, and waits for the answer', () => {
    const told = keepQuiet(s, x)
    expect([told.phase, told.heard!.told, told.scores.map((y) => y.radioErrors)]).toEqual(['heard', 'silent', [1]])
    expect(keepQuiet(s, told)).toBe(told)
    expect(tick(s, told)).toBe(told)
    const right = answerOther(s, told, rightAnswer(s, told))
    // The same flight as with the right answer at once.
    expect(texts(flyOn(s, right))).toEqual(texts(flyOn(s, answerOther(s, x, rightAnswer(s, x)))))
  })
  it('stays when the answer is wrong, and the pilot tries again', () => {
    const wrong = mayAnswer(s, x).find((y) => y.problems)!
    const again = answerOther(s, x, wrong)
    expect([again.phase, again.log.at(-1)!.refused, again.scores.map((y) => y.radioErrors)]).toEqual(['heard', true, [1]])
    expect(heardNow(s, again)).toEqual(heardNow(s, x))
    // Too late to let it go: that would be a second mistake.
    expect(keepQuiet(s, again)).toBe(again)
    expect(answerOther(s, again, rightAnswer(s, again)).phase).not.toBe('heard')
  })
})

describe('an exchange that needs no answer', () => {
  it('goes on without a word, and any answer is useless', () => {
    const s = flight({ calls: never }, lapping(1, 15))
    const x = upTo(s, () => true)
    expect(mustAnswer(x)).toBe(false)
    const quiet = keepQuiet(s, x)
    expect([quiet.phase, quiet.scores, quiet.log]).toEqual(['flying', [], x.log])
    for (const message of mayAnswer(s, x)) {
      const said = answerOther(s, x, message)
      expect([said.phase, said.heard!.told, said.log.at(-1)!.refused, said.scores.map((y) => y.radioErrors)]).toEqual(['heard', 'needless', true, [1]])
      expect(answerOther(s, said, message)).toBe(said)
      expect(keepQuiet(s, said)).toMatchObject({ phase: 'flying', heard: undefined })
    }
  })
  it('has no words with a tower: wanting to answer is the mistake', () => {
    const s = flight(undefined, [], { first: 'Saphir' }, 'tour-de-piste')
    const x = upTo(s, () => true)
    expect(mayAnswer(s, x)).toEqual([])
    const said = answerOther(s, x)
    expect([said.heard!.told, said.log, said.scores.map((y) => y.radioErrors)]).toEqual(['needless', x.log, [1]])
    expect(flyOn(s, keepQuiet(s, said)).phase).toBe('finished')
  })
})

describe('the rest of the app', () => {
  it('never brings the other aircraft close to the pilot in the air', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const s = drawn('auto-information', seed, { start: seed % 2 ? 'parking' : 'arrival' })
      let t = -1
      flyOn(s, startSession(s), ({ flight, detours }) => {
        if (flight.onGround || Math.floor(flight.t) === t) return
        t = Math.floor(flight.t)
        for (const x of othersAt(s, flight.t, detours)) {
          if (x.flight.onGround || !x.laps) continue
          expect(Math.hypot(x.flight.x - flight.x, x.flight.y - flight.y, (x.flight.altitudeFt - flight.altitudeFt) * 0.3048) / NM, `${seed} at ${t} s, ${JSON.stringify(inCircuit(s, x.flight))}`).toBeGreaterThan(0.9)
        }
      })
    }
  }, 60_000)
  it('hears the same thing again after a wrong decision', () => {
    const s = cases.wrongRunway()
    const at = flyOn(s, startSession(s), undefined, undefined, (y) => y.phase === 'decision' && y.stepIndex > 1)
    const { mistake } = { mistake: { optionId: '', untilT: 0, resume: at } }
    expect(backToDecision({ ...at, phase: 'correction', mistake })).toMatchObject({ phase: 'decision', slips: at.slips, detours: at.detours })
  })
  it('shows each stop on the time bar, and tells when the pilot has jumped over a mistake', () => {
    const s = cases.wrongRunway()
    const x = upTo(s, (y) => mustAnswer(y))
    const film = record(record([], startSession(s)), x)
    const whole = toTheEnd(s, film)
    expect(whole.at(-1)!.session.phase).toBe('finished')
    const step = skippedSteps(resumeFrom(whole, whole.findIndex(({ session }) => mustAnswer(session)) + 1))
    expect(step).toEqual([shownStep(x)])
  })
})
