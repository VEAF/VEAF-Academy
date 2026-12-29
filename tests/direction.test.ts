import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { lineAt, MOST_CHOICES, mostLabels, offeredAt, unplaced } from '../src/exercise/direction'
import { liveFilm, retryIndex, type Moment } from '../src/exercise/history'
import {
  comeBack, compose, dueIntent, labels, lineNow, lineOver, readyToTalk, results, rightMessage, rightMessages, sentences, shownSentences, speak, startLive, tickLive, type LiveSession, type Message,
} from '../src/exercise/live'
import { flyOn } from '../src/exercise/reference'
import { reachable } from '../src/exercise/route'
import { everyFlight, exerciseIds, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { turnNow } from '../src/exercise/traffic'

const nobody: Flight['others'] = []
const ninja = [{ callsign: { short: 'Ninja', spoken: 'Ninja' }, before: { call: 0, s: 15 } }]
function flight(runway: string, other: Partial<Flight> = {}): Scenario {
  const { deg } = runwayDirections(loadScenario('auto-information').airfield).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  return loadScenario('auto-information', conditions, { start: 'parking', weatherKnown: true, others: nobody, ...other })
}
const FROM = ['north', 'east', 'south', 'west'] as const
const stepOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id

/** Right all along, up to a moment like this one. Leaves after the first touch. */
function flyTo(s: Scenario, like: (x: LiveSession) => boolean, plan: Record<string, string> = {}, from = startLive(s), visit?: (x: LiveSession) => void): LiveSession {
  let x = from
  const said: Record<string, string> = { arrival: 'downwind', 'touch-and-go': 'leave', airborne: 'leave', ...plan }
  while (!like(x)) {
    if (x.phase !== 'flying' || x.flight.t > 3000) throw new Error(`Never seen: ${stepOf(s, x)}`)
    if (x.onAir) x = x.flight.t - x.onAir.t > 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), dueIntent(s, x) ?? said[stepOf(s, x)] ?? 'touch', turnNow(s, lineNow(s, x), x.flight)))
    else x = tickLive(s, x)
    visit?.(x)
  }
  return x
}
const atExit = (s: Scenario) => flyTo(s, (x) => readyToTalk(s, x) && lineNow(s, x).elements.some((e) => e.role === 'Fréquence'))
const over = (x: LiveSession) => x.phase === 'finished'
/** Those of the steps that this flight may go through. */
const pilotLines = (s: Scenario) => reachable(s).map((id) => s.texts.steps[id]!).flatMap((x) => (x.radio ?? []).filter((l): l is PilotLine => l.who === 'pilot'))
const said = (by: string): Message => ({ text: `Kobuleti, Archer, je quitte la zone par ${by}, je quitte la fréquence, au revoir.` })

describe('the way out of the zone', () => {
  it.each([['07', ['le nord-est', "l'est"]], ['25', ["l'ouest", 'le sud-ouest']]])('is where the aircraft really is, runway %s: near a limit, both directions are right', (runway, rights) => {
    const s = flight(runway)
    const x = atExit(s)
    for (const by of ['le nord', 'le nord-est', "l'est", 'le sud-est', 'le sud', 'le sud-ouest', "l'ouest", 'le nord-ouest']) {
      const whole = speak(s, x, x.lineIndex, said(by))
      const parts = speak(s, x, x.lineIndex, compose(s, offeredAt(s, s.texts.steps['zone-exit']!.radio![0] as PilotLine, x.flight), ['Kobuleti', 'Archer', `je quitte la zone par ${by}`, 'je quitte la fréquence']))
      for (const y of [whole, parts]) {
        expect(y.onAir!.passed, by).toBe(rights.includes(by))
        expect(y.faults.length, by).toBe(rights.includes(by) ? 0 : 1)
      }
      if (!rights.includes(by)) expect(whole.faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining("Ce n'est pas de ce côté")])
    }
  })
  it('ends with « au revoir », which nobody has to say', () => {
    const s = flight('07')
    const x = atExit(s)
    const name = ['Kobuleti', 'Archer']
    const zone = "je quitte la zone par l'est"
    const leave = 'je quitte la fréquence'
    expect(rightMessage(s, lineNow(s, x)).text).toMatch(/, je quitte la fréquence, au revoir\.$/)
    const both = 'je quitte la zone et la fréquence'
    for (const said of [[zone, leave], [zone, leave, 'au revoir'], [zone, 'au revoir', leave], [both], [both, 'au revoir']]) {
      const message = compose(s, lineNow(s, x), [...name, ...said])
      expect(message.problems, said.join()).toBeUndefined()
      expect(speak(s, x, x.lineIndex, message).faults, said.join()).toEqual([])
    }
    // The list shows each way once.
    const right = shownSentences(s, lineNow(s, x)).filter((m) => !m.problems).map((m) => m.text)
    expect(right).toHaveLength(3)
    expect(right.filter((m) => m.includes('au revoir'))).toHaveLength(1)
  })
  it('needs « je quitte la fréquence »', () => {
    const s = flight('07')
    const x = atExit(s)
    const short = speak(s, x, x.lineIndex, { text: 'Kobuleti, Archer, je quitte la zone par le nord-est.' })
    expect(short.faults[0]!.message!.problems!.whys).toEqual([expect.stringContaining('Il manque la sortie de la fréquence')])
    const parts = compose(s, lineNow(s, x), ['Kobuleti', 'Archer', "je quitte la zone par l'est"])
    expect(parts.problems!.missing).toEqual(['Fréquence'])
  })
  it('is judged when the message is sent, whenever the pilot prepared it', () => {
    const s = flight('07')
    const x = atExit(s)
    const raw = s.texts.steps['zone-exit']!.radio![0] as PilotLine
    // Prepared on the other side of the airfield, over the beginning of the runway.
    const early = sentences(s, offeredAt(s, raw, { ...x.flight, x: s.world.runway.x, y: s.world.runway.y })).find((m) => m.text === said('le nord-est').text)!
    expect(speak(s, x, x.lineIndex, early).faults).toEqual([])
  })
})

describe('the direction of an arrival', () => {
  it('is the one of the aircraft, not the one the flight began with', () => {
    const s = flight('07', { start: 'arrival', from: 'north' })
    let end = flyTo(s, over)
    const gone = end.trail.length
    end = flyTo(s, over, { arrival: 'overhead', overhead: 'downwind', downwind: 'stop', 'descend-downwind': 'stop', final: 'stop' }, comeBack(s, end))
    expect(end.faults).toEqual([])
    // It goes up again, above the zone, before it comes back.
    expect(Math.max(...end.trail.slice(gone).map((p) => p.altitudeFt))).toBeGreaterThan(s.arrivalFt! - 50)
    const calls = end.log.filter((l) => l.text.includes('un A-10')).map((l) => l.text)
    expect(calls).toEqual([
      'Kobuleti, Archer, un A-10 au nord, à 3 minutes de vos installations, je rappelle en début de vent arrière 07.',
      expect.stringMatching(/un A-10 (au nord-est|à l'est), à \d minutes de vos installations, je rappelle verticale terrain/),
    ])
  })
  it('is refused when it is wrong, and offered in the lists', () => {
    const s = flight('25', { start: 'arrival', from: 'south' })
    const x = startLive(s)
    const line = offeredAt(s, s.texts.steps.arrival!.radio![0] as PilotLine, x.flight)
    const north = sentences(s, line).find((m) => m.text.includes('au nord, à 3 minutes de vos installations, je rappelle en début de vent arrière 25'))!
    expect(speak(s, x, x.lineIndex, north).faults).toMatchObject([{ kind: 'wrong' }])
    expect(labels(s, line)).toEqual(expect.arrayContaining(['un A-10 au sud', 'un A-10 au nord']))
  })
  it('is left out of a message that nobody said', () => {
    const s = flight('07')
    expect(rightMessages(s, unplaced(s.texts.steps['zone-exit']!.radio![0] as PilotLine)).map((m) => m.text)).toEqual(['Kobuleti, Archer, je quitte la zone par …, je quitte la fréquence, au revoir.'])
  })
  it('decides of the base leg too: after a departure along the runway, both sides are as good', () => {
    for (const runway of ['07', '25']) {
      const s = flight(runway, { start: 'arrival', from: 'north' })
      const raw = s.texts.steps.arrival!.radio![0] as PilotLine
      expect(rightTexts(s, lineAt(s, raw, startState(s)))).not.toContain('base')
      const back = comeBack(s, flyTo(s, over))
      const x = flyTo(s, over, { arrival: 'base', final: 'stop' }, back)
      expect(x.faults, runway).toEqual([])
      expect(x.log.map((l) => l.text).join()).toContain('je rappelle en base')
    }
  })
  const rightTexts = (s: Scenario, line: PilotLine) => sentences(s, line).filter((m) => !m.problems).map((m) => m.intent)
})

describe('the end of a flight out of the zone', () => {
  it.each(['07', '25'])('comes with the message, or when its time is over, runway %s', (runway) => {
    const s = flight(runway)
    const x = atExit(s)
    const end = flyTo(s, over, {}, x)
    expect(stepOf(s, end)).toBe('zone-exit')
    expect(results(s, end).every((r) => r.outcome === 'right')).toBe(true)
    let silent = x
    while (silent.phase === 'flying') silent = tickLive(s, silent)
    expect(silent.faults).toMatchObject([{ kind: 'late' }])
    expect(stepOf(s, silent)).toBe('zone-exit')
  })
  it('lets the pilot come back from where they are: one film, and results for the whole flight', () => {
    const s = flight('07')
    let film: Moment<LiveSession>[] = []
    const record = (x: LiveSession) => (film = liveFilm.record(film, x))
    const end = flyTo(s, over, {}, startLive(s), record)
    const back = comeBack(s, end)
    expect(back.flight).toEqual(end.flight)
    record(back)
    const landed = flyTo(s, over, { downwind: 'stop', 'descend-downwind': 'stop', final: 'stop' }, back, record)
    expect(stepOf(s, landed)).toBe('parked')
    const all = results(s, landed)
    expect(all.every((r) => r.outcome === 'right')).toBe(true)
    expect(all.length).toBeGreaterThan(results(s, end).length + 5)
    expect(film.every((m, i) => !i || (m.at >= film[i - 1]!.at && m.session.flight.t >= film[i - 1]!.session.flight.t))).toBe(true)
    // Before the exit again, from the bar: the flight ends there once more.
    const again = liveFilm.resumeFrom(film, retryIndex(film, end.flight.t - 20)).at(-1)!.session
    expect(stepOf(s, flyTo(s, over, {}, again))).toBe('zone-exit')
    // Nothing happens anywhere else.
    expect(comeBack(s, landed)).toBe(landed)
  })
  it('is the same step by step', () => {
    const s = flight('25')
    let x = steps.startSession(s)
    while (stepOf(s, x) !== 'airborne' || x.phase !== 'radio') {
      if (x.phase === 'decision') x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
      else if (x.phase === 'radio') x = steps.messagePassed(s, x)
      else x = x.phase === 'radioDone' ? steps.leaveRadio(s, x) : steps.tick(s, x)
    }
    const end = flyOn(s, steps.messagePassed(s, x, 'leave'))
    expect(stepOf(s, end)).toBe('zone-exit')
    expect(end.log.findLast((x) => x.who === 'pilot')!.text).toMatch(/je quitte la zone par l'ouest|par le sud-ouest/)
    const back = steps.comeBack(s, end)
    expect(back).toMatchObject({ phase: 'decision', flight: end.flight })
    expect(stepOf(s, flyOn(s, back))).toBe('parked')
  })
})

describe('the lists', () => {
  it('never have more choices than the digits, for every message, runway, start and traffic', () => {
    const flights = [
      ...exerciseIds.flatMap(everyFlight),
      ...['07', '25'].flatMap((runway) => [nobody, ninja].flatMap((others) => [true, false].flatMap((weatherKnown) =>
        FROM.map((from) => flight(runway, { start: 'arrival', from, others, weatherKnown }))))),
    ]
    for (const s of flights) for (const raw of pilotLines(s)) {
      const line = offeredAt(s, raw, startState(s))
      for (const [most, list] of [[mostLabels(line), labels(s, line)], [MOST_CHOICES, sentences(s, line).map((x) => x.text)]] as const) {
        expect(list.length, list.join(' | ')).toBeLessThanOrEqual(most)
        expect(new Set(list).size, list.join(' | ')).toBe(list.length)
      }
    }
  })
  it('always have every way to arrive, wrong today or not, and explain the wrong ones', () => {
    const ways = ['en début de vent arrière', 'en finale', 'en base', 'verticale terrain']
    for (const runway of ['07', '25']) for (const others of [nobody, ninja]) for (const weatherKnown of [true, false]) for (const from of FROM) {
      const s = flight(runway, { start: 'arrival', from, others, weatherKnown })
      for (const step of ['arrival', 'overhead']) {
        const line = offeredAt(s, s.texts.steps[step]!.radio![0] as PilotLine, startState(s))
        const expected = step === 'arrival' ? ways : ways.slice(0, 3)
        for (const list of [labels(s, line), sentences(s, line).map((x) => x.text)]) {
          for (const way of expected) {
            // The right runway, unless the pilot has to find it.
            const named = list.filter((x) => x.includes(`je rappelle ${way}`) && (!weatherKnown || way === ways[3] || x.includes(` ${runway}`)))
            expect(named.length, `${runway} ${from} ${way}`).toBeGreaterThan(0)
          }
        }
      }
    }
    const why = (other: Partial<Flight>, way: string) => {
      const s = flight('07', { start: 'arrival', from: 'south', ...other })
      const line = offeredAt(s, s.texts.steps.arrival!.radio![0] as PilotLine, startState(s))
      const label = labels(s, line).find((x) => x.includes(way))!
      return compose(s, line, ['Kobuleti', 'Archer', 'un A-10 au sud', label]).problems?.whys.join()
    }
    expect(why({ others: ninja }, 'en finale')).toContain("Il y a quelqu'un dans le circuit")
    expect(why({ weatherKnown: false }, 'en finale')).toContain('rien ne vous dit quelle piste')
    expect(why({ from: 'north' }, 'en base')).toContain("de l'autre côté de la piste")
  })
})
