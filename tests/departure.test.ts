import { describe, expect, it } from 'vitest'
import type { ExerciseTexts, PilotLine } from '../src/data/schema'
import { MOST_CHOICES, mostLabels, offeredAt } from '../src/exercise/direction'
import { compose, labels, lineNow, lineOver, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyOn } from '../src/exercise/reference'
import { cardNow, cardOfStep } from '../src/exercise/lesson'
import { callsignOf, everyFlight, inCircuit, loadScenario, newFlight, runwayDirections, startState, wordsOf, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { blocker, hasPassed } from '../src/exercise/spacing'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { everyWingCall, isGathered, wingCallsign, type Wingman } from '../src/exercise/wingmen'
import { warnings, type FlightState } from '../src/sim/flight'
import { inside } from '../src/sim/geo'
import { allWho, whoDoes } from '../src/exercise/participants'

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

/** Where the leader says that they go, before they roll: along the runway line, or towards the first point that it leads to. */
const out = (runway: '07' | '25', points: boolean) => (points ? { '07': 'par le nord-est', '25': 'par le nord-ouest' } : { '07': "par l'est", '25': "par l'ouest" })[runway]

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
    expect(ids(s, end)).toEqual(['lead-check-in', 'contact', 'taxi', 'line-up', 'lead-run-up', 'lead-take-off', ...(points ? ['lead-airborne-point', 'lead-to-exit'] : ['lead-airborne', 'lead-zone-exit'])])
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
    const point = runway === '07' ? 'November Echo' : 'Black Sea'
    expect(end.log.map((x) => x.text)).toEqual([
      "Flight, on s'annonce.", 'Archer 2.', ...(wingmen === 3 ? ['Archer 3.', 'Archer 4.'] : []),
      `Kobuleti, Archer, ${wingmen === 1 ? 'deux' : 'quatre'} A-10 au parking, bonjour.`,
      `Kobuleti, Archer, on roule pour la ${runway}, pour une sortie ${out(runway, points)}, 2\u00a0000\u00a0ft.`,
      `Kobuleti, Archer, point d'attente ${runway}, on s'aligne.`,
      `${last}, aligné.`,
      'Run up.',
      '2, run up, green.', ...(wingmen === 3 ? ['3, run up, green.', '4, run up, green.'] : []),
      `Kobuleti, Archer, aligné ${runway}, on décolle.`,
      `${last}, airborne.`,
      `Kobuleti, Archer, airborne, on rappelle ${points ? `au point de sortie ${point}` : `en sortie de zone ${by}`}.`,
      `Kobuleti, Archer, ${points ? `au point de sortie ${point}, on quitte la zone et la fréquence` : `on quitte la zone ${by}, on quitte la fréquence`}, au revoir.`,
    ])
  })

  it('talks on two frequencies: what the flight says between its aircraft is never on air, and nobody else hears it', () => {
    const s = flight('07')
    const end = flyLive(s, (x) => expect(x.onAir?.flight).toBeUndefined())
    const between = end.log.filter((x) => x.flight)
    expect(between.map((x) => [x.callsign, x.text])).toEqual([
      [undefined, "Flight, on s'annonce."],
      ['Archer 4', '4, aligné.'], [undefined, 'Run up.'], ['Archer 2', '2, run up, green.'], ['Archer 3', '3, run up, green.'], ['Archer 4', '4, run up, green.'], ['Archer 4', '4, airborne.'],
    ])
    // The wingmen are heard by all only to show that they are on the right frequency.
    expect(end.log.filter((x) => x.who === 'other' && !x.flight).map((x) => x.text)).toEqual(['Archer 2.', 'Archer 3.', 'Archer 4.'])
  })

  /** The first moment of the flight when this is true. */
  const when = (s: Scenario, is: (x: LiveSession) => boolean): LiveSession => {
    let found: LiveSession | undefined
    flyLive(s, (x) => void (found ??= is(x) ? x : undefined))
    return found!
  }
  const open = (text: string) => (x: LiveSession) => heard(text)(x) && x.openSinceT !== undefined
  const heard = (text: string) => (x: LiveSession) => x.log.some((l) => l.text === text)
  const say = (s: Scenario, x: LiveSession) => speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x)))

  it('tells who is missing, when the run-up or the take-off comes too early', () => {
    const s = flight('07')
    const next = (x: LiveSession, step: string) => lineNow(s, x) && ids(s, x).at(-1) === step && !x.onAir
    const early = say(s, when(s, (x) => next(x, 'line-up') && x.lineIndex === 4 && x.flight.speedKt > 1))
    expect(early.faults).toMatchObject([{ kind: 'early' }])
    expect(s.interpolate(early.faults[0]!.waits!)).toMatch(/Attendez «.4, aligné.»/)
    const third = say(s, when(s, heard('3, run up, green.')))
    expect(third.faults).toMatchObject([{ kind: 'early', waits: expect.stringMatching(/réponses au run-up.: 4\.$/) }])
    const none = say(s, when(s, (x) => heard('Run up.')(x) && !x.onAir))
    expect(none.faults).toMatchObject([{ kind: 'early', waits: expect.stringMatching(/réponses au run-up.: 2, 3, 4\.$/) }])
    expect(say(s, when(s, open('4, run up, green.'))).faults).toEqual([])
  })

  it('has a mistake for the wrong frequency, both ways, and the message is still to be said', () => {
    const s = flight('07')
    const ready = when(s, open('4, aligné.'))
    const line = lineNow(s, ready)
    const aloud = speak(s, ready, ready.lineIndex, { ...rightMessage(s, line), flight: undefined })
    expect(aloud.onAir).toMatchObject({ text: 'Run up.', passed: false })
    expect(aloud.faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining('fréquence du terrain')])
    expect(say(s, lineOver(s, aloud)).lineIndex).toBe(ready.lineIndex + 1)
    const off = when(s, open('4, run up, green.'))
    const whispered = speak(s, off, off.lineIndex, { ...rightMessage(s, lineNow(s, off)), flight: true })
    expect(whispered.onAir).toBeUndefined()
    expect(whispered.log.at(-1)).toMatchObject({ flight: true, passed: false })
    expect(whispered.faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining('ne vous ont pas entendu')])
    expect(say(s, whispered).onAir?.passed).toBe(true)
  })

  it('lets the leader ask for the run-up while another aircraft talks', () => {
    const s = flight('07')
    const ready = when(s, open('4, aligné.'))
    const other = { who: 'other', callsign: 'Ninja', text: 'Kobuleti, Ninja, base main droite piste 07.', line: -1, passed: false, t: ready.flight.t } as const
    const said = say(s, { ...ready, onAir: other })
    expect(said).toMatchObject({ faults: [], onAir: other, lineIndex: ready.lineIndex + 1 })
  })

  it('explains the other words of the run-up', () => {
    const s = flight('07')
    const line = raw(s, 'lead-run-up')
    expect(compose(s, line, ['run up']).problems).toBeUndefined()
    for (const extra of ['on s\'annonce', 'green', 'aligné 25', 'on décolle']) expect(compose(s, line, [extra, 'run up']).problems?.whys, extra).toHaveLength(1)
    // True, and useless.
    expect(compose(s, line, ['aligné 07', 'run up']).problems).toBeUndefined()
  })

  it('has no run-up for an aircraft that is not a jet, and nobody waits for one', () => {
    const s = flight('07')
    s.aircraft = { ...s.aircraft, runUp: undefined }
    const end = flyLive(s)
    expect(ids(s, end)).not.toContain('lead-run-up')
    expect(end.faults).toEqual([])
    expect(end.log.filter((x) => x.flight).map((x) => x.text)).toEqual(["Flight, on s'annonce.", '4, aligné.', '4, airborne.'])
    expect(everyWingCall(s).map((x) => x.text)).toEqual(['Archer 2.', 'Archer 3.', 'Archer 4.', '4, aligné.', '4, airborne.'])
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
    expect(end.faults.map((x) => x.kind)).toEqual(Array.from({ length: 8 }, () => 'late'))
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
      expect(x.log.filter((l) => l.flight).map((l) => l.text)).toEqual(["Flight, on s'annonce.", '4, aligné.', 'Run up.', '2, run up, green.', '3, run up, green.', '4, run up, green.', '4, airborne.'])
    }
  })
})

describe('the lessons, for a flight that takes off', () => {
  it('have their own, with a card for each message, by the reporting points too', () => {
    for (const points of [false, true]) {
      const s = flight('07', { points })
      const { route } = flyLive(s)
      for (const [i] of route.entries()) expect(cardNow(s, route, i)?.lesson.id).toBe('depart-a-quatre')
      const titles = route.map((x) => cardOfStep(s, route, x)!).map((x) => x.lesson.pauses[x.card!]!.title)
      expect(titles).toEqual(["S'annoncer avant d'appeler", 'Parler pour la patrouille', 'Rouler ensemble', "Point d'attente", 'Run-up', 'Annoncer le décollage', 'Airborne, pour tous', 'Sortie de zone'])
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
          // They line up behind an aircraft that has passed, and nobody rolls while it is on the runway.
          const passed = hasPassed(s, o.flight) && all(x).every((a) => inCircuit(s, a).along < inCircuit(s, o.flight).along)
          if (!passed || all(x).some((a) => a.speedKt > 40)) expect(onRunway(s, o.flight)).toBe(false)
          for (const a of all(x)) if (onRunway(s, a)) expect(apart(a, o.flight)).toBeGreaterThan(passed ? 500 : 1500)
        }
      })
      expect(end.faults).toEqual([])
      waited += end.detours.filter((x) => x.path === 'delay').length
    }
    // Two aircraft are soon gone: nobody may have to wait.
    if (wingmen === 3) expect(waited).toBeGreaterThan(0)
    expect(forNothing).toBe(0)
  })
})

describe('the base leg behind a take-off that is announced', () => {
  it('sees the flight as soon as it has said that it lines up, before it moves', () => {
    // This one turned to its base leg between the message and the line-up, then touched among the four aircraft.
    const s = flight('07', { others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 0, s: 145 } }] }, 5)
    let [x, ready] = [startLive(s), 0]
    while (x.phase === 'flying') {
      if (all(x).some((a) => onRunway(s, a))) for (const o of othersAt(s, x.flight.t, x.detours)) {
        expect(onRunway(s, o.flight)).toBe(false)
        for (const a of all(x)) if (onRunway(s, a)) expect(apart(a, o.flight)).toBeGreaterThan(1500)
      }
      // A pilot who takes 12 seconds before each message.
      if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
      else if (readyToTalk(s, x) && x.flight.t - (ready ||= x.flight.t) >= 12) {
        ready = 0
        const now = lineNow(s, x)
        x = speak(s, x, x.lineIndex, rightMessage(s, now, x.intent, turnNow(s, now, x.flight, x.detours)))
      } else x = tickLive(s, x)
    }
    expect(x.faults).toEqual([])
    expect(x.detours.map((d) => d.path)).toContain('delay')
  })

  const ninja = (call: number, s: number) => [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s } }]
  it.each([['07', 1], ['07', 3], ['25', 1], ['25', 3]] as const)('runway %s, %i wingmen: nobody waits for a runway that is free in time, and nobody is on the final before that', (runway, wingmen) => {
    let behind = 0
    for (let call = 0; call < 3; call++) for (const before of [5, 25, 45, 65, 85, 105, 125, 145]) {
      const s = flight(runway, { wingmen, others: ninja(call, before) })
      let waits: number | undefined
      let turned = false
      let was: string | undefined
      flyLive(s, (x) => {
        const said = x.log.some((l) => l.who === 'pilot' && l.passed && l.text.includes('aligné'))
        const rolling = all(x).some((a) => a.onGround)
        const [other] = othersAt(s, x.flight.t, x.detours)
        const leg = legNow(s, other!.flight)
        if (said && rolling && leg === 'base' && was === 'downwind') turned = true
        if (turned && rolling) expect(leg).not.toBe('final')
        if (!said || !rolling) return void (was = leg)
        // It has just begun a 360: the last aircraft was not going to fly in time.
        if (x.detours.at(-1)?.path === 'delay' && x.detours.at(-1)!.t === x.flight.t && x.detours.at(-1)!.before?.leg === 'base') waits = x.flight.t
        was = leg
      })
      if (turned) behind++
      if (waits !== undefined) expect(turned).toBe(false)
    }
    expect(behind).toBeGreaterThan(0)
  })

  it('is right for the pilot too: an aircraft that takes off keeps nobody from the base leg', () => {
    const s = loadScenario(ID, undefined, { start: 'arrival', weatherKnown: true, others: ninja(0, 5) })
    const t = Array.from({ length: 400 }, (_, i) => i).find((x) => othersAt(s, x)[0]!.flight.onGround)!
    const { x, y, deg } = s.world.runway
    const rad = (deg * Math.PI) / 180
    const [along, right] = [-1500, s.circuitSign * s.spacingM]
    const pilot: FlightState = { ...startState(s), t, x: x + along * Math.sin(rad) + right * Math.cos(rad), y: y + along * Math.cos(rad) - right * Math.sin(rad), headingDeg: (deg + 180) % 360, altitudeFt: s.patternAltitudeFt, speedKt: 180, onGround: false }
    expect(legNow(s, pilot)).toBe('downwind')
    expect(blocker(s, 'base', pilot, startLive(s).orders)).toBeUndefined()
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
    expect([allWho(four, 'laps'), four.conditions]).toEqual([allWho(alone, 'laps'), alone.conditions])
    expect(whoDoes(four, 'visits')).toBeUndefined()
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
      for (const step of ['lead-check-in', 'contact', 'taxi', 'line-up', 'lead-run-up', 'lead-take-off', 'lead-airborne', 'lead-zone-exit', 'lead-airborne-point', 'lead-to-exit']) {
        const offered = offeredAt(s, raw(s, step), startState(s))
        for (const [most, list] of [[mostLabels(offered), labels(s, offered)], [MOST_CHOICES, sentences(s, offered).map((x) => x.text)]] as const) {
          expect(list.length, `${step}: ${list.join(' | ')}`).toBeLessThanOrEqual(most)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
})

describe('what a leader says for the flight', () => {
  const flights = everyFlight(ID)
  const alone = /\b(je\b|j['’])/i
  /** All that a pilot reads and hears as the words of a message, in these texts. */
  const words = (s: Scenario, { steps: all }: ExerciseTexts) => {
    const quotes = JSON.stringify([all, s.texts.wingmen, s.texts.stationRule, s.texts.noRunway], (key, value: unknown) => (key === 'ref' ? undefined : value)).match(/«[^»]*»/g)!.map((x) => s.fill(x, { from: '', by: '', point: '', minutes: '', number: '', last: '', numbers: '', other: '', where: '' }))
    // As written: the names of the places do not matter here.
    const bare = { ...s, interpolate: (text: string) => text }
    const lines = Object.values(all).flatMap((x) => (x.radio ?? []).filter((l) => l.who === 'pilot'))
    return [...quotes, ...lines.flatMap((l) => [...sentences(bare, l).map((x) => x.text), ...labels(bare, l)])]
  }
  it('is « on », never « je »: messages, traps, mistakes and explanations', () => {
    const led = flights.filter((s) => s.wingmen)
    expect(led.length).toBeGreaterThan(8)
    for (const s of led) for (const texts of [s.texts, s.textsOnceSeen ?? s.texts]) {
      const said = words(s, texts)
      expect(said.filter((x) => alone.test(x)).join("\n")).toBe("")
      expect(said.some((x) => /\bon roule\b/i.test(x))).toBe(true)
    }
  })
  it('stays « je » for a pilot alone, and for the other aircraft', () => {
    for (const s of flights.filter((x) => !x.wingmen)) expect(words(s, s.texts).filter((x) => /\bon (roule|décolle|rappelle|quitte|remet|reste|s'aligne)\b/i.test(x))).toEqual([])
    expect(JSON.stringify(flight('07').rawTexts)).toContain('je remets les gaz')
  })
})

describe('the request to taxi without a way out, at Kutaisi', () => {
  const flight = (wingmen: 0 | 1 | 3) => loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [], wingmen, gate: 'ZINDE' })
  it.each([0, 1, 3] as const)('%i wingmen: it is right, and the tower gives the point of the flight', (wingmen) => {
    const s = flight(wingmen)
    const step = s.texts.steps[wingmen ? 'lead-contact' : 'contact']!
    const line = step.radio!.find((x): x is PilotLine => x.who === 'pilot' && x.elements.some((e) => 'without' in e && e.without))!
    const parts = wordsOf(line, 'any').slice(1).map(s.interpolate)
    const said = compose(s, line, parts)
    expect([said.problems, said.advice, said.intent], said.text).toEqual([undefined, undefined, 'any'])
    const x = flyOn(s, steps.startSession(s), undefined, 'any')
    expect(x.log.map((l) => l.text)).toContain(`Archer, après décollage, sortie par ZINDE, ${s.interpolate('{transit}')} pieds maximum.`)
    expect(x.log.some((l) => l.text.includes('demande roulage') && l.text.includes('sortie'))).toBe(false)
    expect(x.log.at(-1)!.text).toMatch(/au revoir/)
  })
  it('for a circuit, the pilot still has to say it', () => {
    const s = flight(0)
    const flown = flyOn(s, steps.startSession(s), undefined, 'circuit')
    expect(flown.log.map((x) => x.text).join()).not.toContain('sortie par')
  })
})
