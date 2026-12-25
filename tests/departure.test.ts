import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { MOST_CHOICES, mostLabels, offeredAt } from '../src/exercise/direction'
import { labels, lineNow, lineOver, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { cardNow, cardOfStep } from '../src/exercise/lesson'
import { callsignOf, inCircuit, loadScenario, newFlight, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { isGathered, wingCallsign, type Wingman } from '../src/exercise/wingmen'
import { warnings, type FlightState } from '../src/sim/flight'
import { inside } from '../src/sim/geo'

const ID = 'auto-information'
const field = loadScenario(ID).airfield
function flight(runway: string, other: Partial<Flight> = {}, kt = 10): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario(ID, { wind: { fromDeg: (Math.round(deg) + 30) % 360, kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], wingmen: 3, ...other })
}
const ids = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
const raw = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine
const all = ({ flight: leader, wing }: { flight: FlightState; wing: readonly Wingman[] }) => [leader, ...wing.map((x) => x.flight)]
const onRunway = (s: Scenario, x: FlightState) => x.onGround && Math.abs(inCircuit(s, x).out) < field.runway.value.widthM / 2
const apart = (a: FlightState, b: FlightState) => Math.hypot(a.x - b.x, a.y - b.y)

/** Flies in real time. `talks`: the pilot says the right thing as soon as they can, or nothing at all. */
function flyLive(s: Scenario, visit?: (x: LiveSession) => void, talks = true): LiveSession {
  let x = startLive(s)
  while (x.phase === 'flying') {
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (talks && readyToTalk(s, x)) {
      const now = lineNow(s, x)
      x = speak(s, x, x.lineIndex, rightMessage(s, now, x.intent, turnNow(s, now, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 1500) throw new Error(`Never ends: ${ids(s, x).at(-1)}`)
  }
  return x
}

const ways = (['07', '25'] as const).flatMap((runway) => [
  [runway, 1, false, false, 5], [runway, 1, true, false, 15], [runway, 3, false, false, 15], [runway, 3, false, true, 5], [runway, 1, true, true, 5],
] as const)

describe('a flight that takes off', () => {
  it.each(ways)('runway %s, %i wingmen, together: %s, by the points: %s, %i kt: lines up, takes off, gathers and leaves', (runway, wingmen, together, points, kt) => {
    const s = flight(runway, { wingmen, together, points }, kt)
    const lifts = new Map<number, number>()
    let [ground, air] = [Infinity, Infinity]
    const end = flyLive(s, (x) => {
      const planes = all(x)
      planes.forEach((a, i) => {
        expect(warnings(a, s.world.performance)).toEqual([])
        if (!a.onGround && !lifts.has(i)) {
          // Nobody rolls before everybody is lined up.
          if (!i) expect(planes.every((p) => !p.onGround || onRunway(s, p))).toBe(true)
          lifts.set(i, a.t)
        }
        for (const b of planes.slice(i + 1)) {
          if (a.onGround && b.onGround) ground = Math.min(ground, apart(a, b))
          else air = Math.min(air, apart(a, b))
        }
      })
    })
    expect(end.faults).toEqual([])
    expect(ids(s, end)).toEqual(['contact', 'taxi', 'line-up', 'lead-take-off', ...(points ? ['lead-airborne-point', 'lead-to-exit'] : ['lead-airborne', 'lead-zone-exit'])])
    const times = [...lifts.values()]
    expect(times).toHaveLength(wingmen + 1)
    for (const [i, t] of times.slice(1).entries()) expect(t - times[i]!).toBeCloseTo(together ? 0 : 5, 0)
    expect(ground).toBeGreaterThan(24)
    expect(air).toBeGreaterThan(50)
    // The end: together, and out of the zone or at the point.
    expect(isGathered(s, end.flight, end.wing)).toBe(true)
    if (!points) expect(inside(s.zone!.corners, end.flight)).toBe(false)
    const last = wingmen + 1
    const by = runway === '07' ? "par l'est" : "par l'ouest"
    const point = runway === '07' ? 'Nord-Est' : 'Black Sea'
    expect(end.log.map((x) => x.text)).toEqual([
      `Kobuleti, Archer, ${wingmen === 1 ? 'deux' : 'quatre'} A-10 au parking, bonjour.`,
      `Kobuleti, Archer, je roule pour la ${runway}.`,
      `Kobuleti, Archer, point d'attente ${runway}, je m'aligne.`,
      `Kobuleti, Archer, aligné ${runway}, je décolle.`,
      `Leader, ${last}, airborne.`,
      `Kobuleti, Archer, airborne, je rappelle ${points ? `au point de sortie ${point}` : `en sortie de zone ${by}`}.`,
      `Kobuleti, Archer, ${points ? `au point de sortie ${point}, sortie de zone` : `sortie de zone ${by}`}.`,
    ])
  })

  it('talks on two frequencies: the signal of the last wingman is never on air, and nobody else hears it', () => {
    const s = flight('07')
    const end = flyLive(s, (x) => expect(x.onAir?.flight).toBeUndefined())
    const between = end.log.filter((x) => x.flight)
    expect(between).toMatchObject([{ who: 'other', callsign: 'Archer 4', text: 'Leader, 4, airborne.' }])
    expect(end.log.filter((x) => x.who === 'other')).toHaveLength(1)
  })

  it('explains why « airborne » is too early before that signal, and « piste dégagée » wrong', () => {
    const s = flight('07')
    let early: LiveSession | undefined
    flyLive(s, (x) => {
      if (early || x.flight.onGround || x.onAir || x.wing.every((w) => !w.flight.onGround)) return
      early = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x)))
    })
    expect(early!.faults).toMatchObject([{ kind: 'early' }])
    expect(raw(s, 'lead-airborne').when).toContain('un ailier est peut-être encore sur la piste')
    const wrong = sentences(s, offeredAt(s, raw(s, 'lead-airborne'), startState(s))).find((x) => x.text.includes('piste dégagée'))
    expect(wrong?.problems?.whys[0]).toMatch(/Au décollage, «.airborne.» suffit/)
  })

  it('goes on when the leader says nothing', () => {
    const s = flight('25')
    const end = flyLive(s, undefined, false)
    expect(end.phase).toBe('finished')
    expect(end.faults.map((x) => x.kind)).toEqual(Array.from({ length: 6 }, () => 'late'))
  })

  it('is flown step by step in the same way, and a mistake brings the wingmen back too', () => {
    for (const points of [false, true]) {
      const s = flight('07', { points })
      let x = steps.startSession(s)
      const tried: string[] = []
      while (x.phase !== 'finished') {
        if (x.phase === 'decision') {
          const step = s.exercise.steps[x.route[x.stepIndex]!]!
          for (const { id } of step.options.filter((o) => !o.correct)) {
            const { wing } = x
            const wrong = steps.skipAhead(s, steps.chooseAction(s, x, id))
            expect(wrong.phase).toBe('correction')
            x = steps.backToDecision(wrong)
            expect(x.wing).toEqual(wing)
            tried.push(id)
          }
          x = steps.chooseAction(s, x, step.options.find((o) => o.correct)!.id)
        } else if (x.phase === 'radio') x = steps.messagePassed(s, x)
        else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
        else x = steps.skipAhead(s, x)
      }
      expect(tried).toContain('call')
      expect(isGathered(s, x.flight, x.wing)).toBe(true)
      expect(x.log.filter((l) => l.flight)).toHaveLength(1)
    }
  })
})

describe('the lessons, for a flight that takes off', () => {
  it('have no card for it: a pause shows none, and only the messages of an aircraft alone have one', () => {
    for (const points of [false, true]) {
      const s = flight('07', { points })
      const { route } = flyLive(s)
      expect(route.map((_, i) => cardNow(s, route, i))).toEqual(route.map(() => undefined))
      const explained = route.filter((x) => cardOfStep(s, route, x)).map((x) => s.exercise.steps[x]!.id)
      expect(explained).toEqual(['contact', 'taxi', 'line-up'])
    }
  })
})

describe('a flight that takes off, and the others', () => {
  it.each([['07', 1], ['07', 3], ['25', 1], ['25', 3]] as const)('runway %s, %i wingmen: nobody else is on the runway, nor comes to it, until the last one is gone', (runway, wingmen) => {
    let waited = 0
    let forNothing = 0
    for (let call = 0; call < 3; call++) for (const before of [10, 70, 130]) {
      const s = flight(runway, { wingmen, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s: before } }] })
      let known = 0
      const end = flyLive(s, (x) => {
        // The runway is free as soon as the last one flies, whatever the leader has still to say.
        if (x.detours.length > known && x.detours.at(-1)!.path === 'delay' && all(x).every((a) => !a.onGround)) forNothing++
        known = x.detours.length
        if (!all(x).some((a) => onRunway(s, a))) return
        for (const o of othersAt(s, x.flight.t, x.detours)) {
          expect(onRunway(s, o.flight)).toBe(false)
          for (const a of all(x)) if (onRunway(s, a)) expect(apart(a, o.flight)).toBeGreaterThan(1500)
        }
      })
      expect(end.faults).toEqual([])
      waited += end.detours.filter((x) => x.path === 'delay').length
    }
    expect(waited).toBeGreaterThan(0)
    expect(forNothing).toBe(0)
  })
})

describe('the choice of a departure', () => {
  const drawn = (wingmen: 0 | 1 | 3 | undefined, together = false) => {
    let state = 7
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    return newFlight(ID, random, { start: 'parking', from: 'any', traffic: 'any', slips: true, wingmen, together, callsign: { name: 'Nickel' } })
  }
  it('is never drawn, and changes nothing else in the flight', () => {
    const [alone, four] = [drawn(undefined), drawn(3)]
    expect([alone.wingmen, four.wingmen]).toEqual([0, 3])
    expect([four.others, four.conditions]).toEqual([alone.others, alone.conditions])
    expect(four.slips?.visitor).toBeUndefined()
    expect(wingCallsign(four, 4)).toBe('Nickel 4')
  })
  it('lets only two aircraft take off at the same time', () => {
    expect([drawn(0, true), drawn(1, true), drawn(3, true)].map((x) => x.together)).toEqual([false, true, false])
    expect(drawn(1, true).interpolate('{departure}')).toBe('ensemble')
    expect(drawn(3, true).interpolate('{departure}')).toContain('5 secondes')
  })
  it('never makes a list longer than the digits', () => {
    for (const wingmen of [1, 3] as const) for (const points of [false, true]) {
      const s = flight('25', { wingmen, points })
      for (const step of ['contact', 'taxi', 'line-up', 'lead-take-off', 'lead-airborne', 'lead-zone-exit', 'lead-airborne-point', 'lead-to-exit']) {
        const offered = offeredAt(s, raw(s, step), startState(s))
        for (const [most, list] of [[mostLabels(offered), labels(s, offered)], [MOST_CHOICES, sentences(s, offered).map((x) => x.text)]] as const) {
          expect(list.length, `${step}: ${list.join(' | ')}`).toBeLessThanOrEqual(most)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
})
