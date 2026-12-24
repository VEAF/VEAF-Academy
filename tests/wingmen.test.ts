import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { directions } from '../src/exercise/arrival'
import { MOST_CHOICES, offeredAt } from '../src/exercise/direction'
import { dueIntent, labels, lineNow, lineOver, readyToTalk, rightMessage, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { callsignOf, loadScenario, newFlight, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { replyName } from '../src/exercise/slips'
import { lappingAt, turnNow } from '../src/exercise/traffic'
import { toGo } from '../src/exercise/turn'
import { flyWing, wingCallsign, wingDone, type Wingman } from '../src/exercise/wingmen'
import { step as fly, warnings } from '../src/sim/flight'
import { fromAxis } from '../src/sim/geo'

const ID = 'auto-information'
const field = loadScenario(ID).airfield
const nobody: Flight['others'] = []
const ninja = (call = 0, s = 10): Flight['others'] => [{ callsign: callsignOf({ name: 'Ninja', number: 1 }), before: { call, s } }]

function flight(runway: string, other: Partial<Flight> = {}, kt = 15): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario(ID, { wind: { fromDeg: Math.round(deg), kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', from: 'south', weatherKnown: true, others: nobody, wingmen: 3, ...other })
}
const idOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const ids = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
const raw = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine
const FAN = ['join-fan', 'fan-initial', 'fan-break', 'fan-downwind', 'fan-base', 'fan-final', 'fan-roll-out', 'taxi-back']

/** Flies in real time without a mistake. `way`: how the leader joins the circuit. */
function flyLive(s: Scenario, way: string, visit?: (x: LiveSession) => void, entry = 'Black Sea'): LiveSession {
  let x = startLive(s)
  while (x.phase === 'flying') {
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const step = idOf(s, { route, stepIndex: script(s, route)[x.lineIndex]!.stepIndex })
      const now = lineNow(s, x)
      const intent = dueIntent(s, x) === 'delay' ? 'delay' : step === 'entry-point' ? entry : ['arrival', 'to-point'].includes(step) ? way : step === 'overhead' ? 'fan' : 'stop'
      x = speak(s, x, x.lineIndex, rightMessage(s, now, intent, turnNow(s, now, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
  }
  return x
}

/** Looks at every aircraft of the flight all along, and gives the second when each one lands. */
function watch(s: Scenario) {
  const landed = new Map<number, number>()
  let closest = Infinity
  const visit = ({ flight, wing }: { flight: LiveSession['flight']; wing: readonly Wingman[] }) => {
    const all = [{ n: 1, flight }, ...wing]
    all.forEach((a, i) => {
      expect(warnings(a.flight, s.world.performance)).toEqual([])
      if (a.flight.onGround && !landed.has(a.n)) landed.set(a.n, a.flight.t)
      for (const b of all.slice(i + 1)) if (!a.flight.onGround && !b.flight.onGround) closest = Math.min(closest, Math.hypot(a.flight.x - b.flight.x, a.flight.y - b.flight.y))
    })
  }
  const gaps = () => [...landed.values()].slice(1).map((t, i) => t - [...landed.values()][i]!)
  return { visit, landed, gaps, closest: () => closest }
}

describe('a fan break', () => {
  const flights = (['07', '25'] as const).flatMap((runway) => ([1, 3] as const).flatMap((wingmen) => directions.map((from, i) => [runway, wingmen, from, [5, 8, 12, 15][i]!] as const)))
  it.each(flights)('runway %s, %i wingmen, from the %s, %i kt: everybody lands, 40 s apart, and calls', (runway, wingmen, from, kt) => {
    const s = flight(runway, { wingmen, from }, kt)
    const seen = watch(s)
    const end = flyLive(s, 'fan', seen.visit)
    expect(end.faults).toEqual([])
    expect(ids(s, end)).toEqual(['arrival', ...FAN])
    expect([...seen.landed.keys()]).toEqual([1, 2, 3, 4].slice(0, wingmen + 1))
    for (const gap of seen.gaps()) {
      expect(gap).toBeGreaterThanOrEqual(39)
      expect(gap).toBeLessThan(50)
    }
    expect(seen.closest()).toBeGreaterThan(60)
    expect(wingDone(end.wing)).toBe(true)
    const said = end.log.map((x) => x.text)
    expect(said[0]).toMatch(wingmen === 1 ? /deux A-10/ : /quatre A-10/)
    for (let n = 2; n <= wingmen + 1; n++) {
      expect(said.filter((x) => x === `Archer ${n}, finale ${runway}, train sorti.`)).toHaveLength(1)
      expect(said.filter((x) => x === `Archer ${n}, piste ${runway} dégagée.`)).toHaveLength(1)
    }
    expect(said).toContain(`Archer leader, finale ${runway}, train sorti.`)
    // The second pair has its own top, 20 s after the first one.
    const tops = end.log.filter((x) => x.text === 'B, fan, top.')
    expect(tops.map((x) => x.callsign)).toEqual(wingmen === 3 ? ['Archer 3'] : [])
  })
  it('is flown step by step in the same way, and a mistake brings the wingmen back too', () => {
    const s = flight('07')
    let x = steps.startSession(s)
    let tried = false
    while (x.phase !== 'finished') {
      if (x.phase === 'decision') {
        const step = s.exercise.steps[x.route[x.stepIndex]!]!
        if (step.id === 'fan-break' && !tried) {
          tried = true
          const { wing } = x
          let wrong = steps.skipAhead(s, steps.chooseAction(s, x, 'wrong-side'))
          expect(wrong.wing).not.toEqual(wing)
          wrong = steps.backToDecision(wrong)
          expect(wrong.wing).toEqual(wing)
          x = wrong
        }
        x = steps.chooseAction(s, x, step.options.find((o) => o.correct)!.id)
      } else if (x.phase === 'radio') x = steps.messagePassed(s, x, idOf(s, x) === 'arrival' ? 'fan' : undefined)
      else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
      else x = steps.tick(s, x)
      if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
    }
    expect(ids(s, x)).toEqual(['arrival', ...FAN])
    expect(wingDone(x.wing)).toBe(true)
    expect(x.log.filter((l) => /^Archer [234], piste 07 dégagée\.$/.test(l.text))).toHaveLength(3)
  })
  it('also comes after a reporting point, or from above the airfield', () => {
    const byPoint = flight('07', { points: true })
    expect(ids(byPoint, flyLive(byPoint, 'fan'))).toEqual(['entry-point', 'to-point', ...FAN])
    const above = flight('25')
    expect(ids(above, flyLive(above, 'overhead'))).toEqual(['arrival', 'overhead', ...FAN])
  })
})

describe('the ordinary way in, with wingmen', () => {
  it('brings everybody down one after the other', () => {
    for (const runway of ['07', '25']) {
      const s = flight(runway)
      const seen = watch(s)
      const end = flyLive(s, 'downwind', seen.visit)
      expect(end.faults).toEqual([])
      expect(seen.gaps()).toHaveLength(3)
      for (const gap of seen.gaps()) expect(gap).toBeGreaterThanOrEqual(39)
      expect(seen.closest()).toBeGreaterThan(60)
    }
  })
  it('keeps the other aircraft of the circuit from coming between them', () => {
    for (const call of [0, 1, 2]) for (const before of [10, 80]) {
      const s = flight(before === 80 ? '25' : '07', { others: ninja(call, before) }, 8)
      const end = flyLive(s, 'downwind', ({ flight, wing, detours }) => {
        const mine = [flight, ...wing.map((x) => x.flight)]
        // Once the leader has turned, nobody lands between them: the other one is before them all, or after.
        if (!wing.some((x) => x.landsT !== undefined)) return
        const ways = mine.flatMap((x) => toGo(s, x) ?? [])
        for (const { flight: other } of lappingAt(s, flight.t, detours)) {
          const m = toGo(s, other)
          if (m === undefined || m === 0 || !ways.length) continue
          expect(m < Math.min(...ways) || m > Math.max(...ways), `${call} ${before} t ${flight.t.toFixed(0)}`).toBe(true)
        }
      })
      expect(end.faults).toEqual([])
      expect(end.log.filter((x) => /^Archer [234], piste/.test(x.text))).toHaveLength(3)
    }
  })
  it('sends a wingman around when the runway is not free, and it lands in the end', () => {
    const s = flight('07', { wingmen: 1 }, 8)
    let before: LiveSession | undefined
    flyLive(s, 'fan', (x) => {
      if (!before && x.wing[0]!.phase === 'final') before = x
    })
    // The leader stops where the next one lands.
    const { runway } = s.world
    let leader = { flight: { ...before!.flight, ...fromAxis(runway, 500, 0), onGround: true, speedKt: 0, altitudeFt: s.world.elevationFt, headingDeg: runway.deg }, orders: { ...before!.orders, speedKt: 0, power: 'speed' as const } }
    let { wing } = before!
    const said: string[] = []
    for (let i = 0; i < 12_000 && !wingDone(wing); i++) {
      // Gone, once the wingman climbs again.
      if (wing[0]!.phase === 'goAround') leader = { ...leader, flight: { ...leader.flight, ...fromAxis(runway, 500, 200) } }
      leader = { ...leader, flight: fly(leader.flight, leader.orders, s.world) }
      const next = flyWing(s, wing, leader)
      wing = next.wing
      said.push(...next.says.map((x) => x.text))
    }
    expect(said).toEqual(['Archer 2, finale 07, train sorti.', 'Archer 2, remise de gaz.', 'Archer 2, finale 07, train sorti.', 'Archer 2, piste 07 dégagée.'])
  })
})

describe('what the pilot may say', () => {
  const whyOf = (s: Scenario, end: string, step = 'arrival') => {
    const found = sentences(s, offeredAt(s, raw(s, step), startState(s))).filter((x) => x.text.endsWith(end))
    return found.length ? (found[0]!.problems?.whys[0] ?? 'right') : 'absent'
  }
  it('is a fan break for a flight, and a break for a pilot alone', () => {
    const [alone, two] = [flight('07', { wingmen: 0 }), flight('07', { wingmen: 1 })]
    expect(whyOf(alone, "à l'initial 07 pour un fan break.")).toBe('absent')
    expect(whyOf(alone, "à l'initial 07 pour un break.")).toBe('right')
    expect(whyOf(two, "à l'initial 07 pour un fan break.")).toBe('right')
    expect(whyOf(two, "à l'initial 07 pour un break.")).toBe('absent')
  })
  it('explains why the fan break needs an empty circuit, and why a flight does not come straight in', () => {
    expect(whyOf(flight('07', { others: ninja() }), 'pour un fan break.')).toContain("Il y a quelqu'un dans le circuit")
    expect(whyOf(flight('07'), 'en finale 07.')).toContain('Vous avez des ailiers')
    expect(whyOf(flight('07'), 'en base 07.')).toContain('Vous avez des ailiers')
    const touch = sentences(flight('07'), raw(flight('07'), 'descend-downwind')).find((x) => x.text.endsWith('pour un toucher.'))!
    expect(touch.problems?.whys[0]).toContain('Vous avez des ailiers')
  })
  it('never makes a list longer than the digits', () => {
    for (const wingmen of [1, 3] as const) for (const others of [nobody, ninja()]) for (const points of [false, true]) for (const weatherKnown of [true, false]) {
      const s = flight('25', { wingmen, others, points, weatherKnown })
      for (const step of ['arrival', 'to-point', 'overhead', ...FAN]) for (const line of s.texts.steps[step]!.radio ?? []) {
        if (line.who !== 'pilot') continue
        const offered = offeredAt(s, line, startState(s))
        for (const list of [labels(s, offered), sentences(s, offered).map((x) => x.text)]) {
          expect(list.length, `${step}: ${list.join(' | ')}`).toBeLessThanOrEqual(MOST_CHOICES)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
  it('never answers to a wingman', () => {
    const s = flight('07', { others: ninja() })
    const log = [{ who: 'other', callsign: 'Ninja 1', text: '', line: -1, passed: false, t: 1 }, { who: 'other', callsign: 'Archer 2', text: '', line: -1, passed: false, t: 2 }] as const
    expect(replyName(s, log)).toBe('Ninja 1')
  })
})

describe('the choice of the pilot', () => {
  const drawn = (wingmen: 0 | 1 | 3 | undefined, start: Flight['start'] = 'arrival') => {
    let state = 7
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    return newFlight(ID, random, { start, from: 'any', traffic: 'any', slips: true, wingmen, callsign: { name: 'Nickel', number: 5 } })
  }
  it('is never drawn, and changes nothing else in the flight', () => {
    const [alone, four] = [drawn(undefined), drawn(3)]
    expect([alone.wingmen, four.wingmen]).toEqual([0, 3])
    expect([four.from, four.others, four.conditions]).toEqual([alone.from, alone.others, alone.conditions])
    expect([alone.callsign.short, four.callsign.short]).toEqual(['Nickel 5', 'Nickel leader'])
    expect(wingCallsign(four, 2)).toBe('Nickel 2')
    expect(startLive(alone).wing).toEqual([])
  })
  it('is only for an arrival', () => {
    const s = drawn(3, 'parking')
    expect([s.wingmen, s.callsign.short]).toEqual([0, 'Nickel 5'])
  })
  it('brings nobody who would land between the aircraft of the flight', () => {
    let state = 3
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 60; i++) expect(newFlight(ID, random, { start: 'arrival', from: 'any', traffic: 'any', slips: true, wingmen: 1 }).slips?.visitor).toBeUndefined()
  })
})
