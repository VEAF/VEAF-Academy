import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOf } from '../src/audio/lines'
import { aircraft, exerciseTexts, lessons } from '../src/data'
import { briefingText } from '../src/exercise/briefing'
import { briefingSaid } from '../src/exercise/follow'
import { asSeen } from '../src/exercise/direction'
import { compose, flyLiveOn, isTime, lineNow, lineOver, nextWords, results, rightMessage, silentS, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import type { PilotLine } from '../src/data/schema'
import { loadScenario, newFlight, planeNames, type Flight, type Scenario } from '../src/exercise/scenario'
import { othersAt } from '../src/exercise/traffic'
import { drawnFor, scenarioOf, type Journal } from '../src/journal/format'

/** Always the same numbers, for the flights that the app draws. */
function numbers(seed: number) {
  return () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0
    return seed / 2 ** 32
  }
}
const planes = Object.keys(aircraft)
const flights = ['auto-information-ailier', 'tour-de-piste-ailier'].flatMap((id) => (['parking', 'arrival'] as const).flatMap((start) => ([1, 3] as const).flatMap((wingmen) => [0, 1, 2, 3, 4, 5].map((i) => {
  const plane = planes[i % planes.length]!
  const s = newFlight(id, numbers(1 + i * 7919 + wingmen), { start, from: 'any', traffic: i % 2 ? 'some' : 'any', slips: true, wingmen, callsign: { name: planeNames[i % planeNames.length]!.short }, aircraft: plane, points: i % 3 === 0, together: i % 2 === 0 })
  return [`${id}, ${start}, ${wingmen + 1} ${plane}, flight ${i}`, s] as const
}))))
const mine = (log: readonly { who: string; text: string }[]) => log.filter((x) => x.who === 'pilot').map((x) => x.text)

/** A pilot who never says a word. */
function silent(s: Scenario): LiveSession {
  let now = startLive(s)
  while (now.phase === 'flying') {
    if (now.flight.t > 3600) throw new Error('The exercise never ends')
    now = now.onAir && now.flight.t - now.onAir.t >= silentS(now.onAir) ? lineOver(s, now) : tickLive(s, now)
  }
  return now
}

describe('the last wingman', () => {
  it.each(flights)('flies and talks without a mistake, in both modes: %s', (_, s) => {
    const live = flyLiveOn(s, startLive(s))
    expect(live.faults).toEqual([])
    expect(results(s, live).map((x) => x.outcome)).toEqual(results(s, live).map(() => 'skipped'))
    expect(live.led!.world.faults, 'of the leader').toEqual([])
    const steps = flyPerfectly(s)
    expect(mine(steps.log)).toEqual(mine(live.log))
    expect(mine(live.log)).toHaveLength(s.start === 'arrival' ? 3 : 5)
    const files = [...live.log, ...steps.log].map((x) => soundOf(s, x)).flatMap((x) => ('parts' in x ? x.parts : [x]))
    expect([...new Set(files.filter((x) => !existsSync(`public/audio/${soundFile(x, true)}`)).map((x) => `${x.who}: ${x.text}`))], 'without a sound').toEqual([])
    // The app never talks in place of the pilot.
    const self = s.interpolate('{self}')
    expect(live.log.filter((x) => x.who === 'other' && x.callsign === self)).toEqual([])
  })
  it.each(flights.filter((_, i) => i % 5 === 0))('never keeps the leader waiting forever, even without a word: %s', (_, s) => {
    const flown = silent(s)
    expect(flown.phase).toBe('finished')
    expect(flown.faults.map((x) => x.kind)).toEqual(Array(s.start === 'arrival' ? 3 : 5).fill('late'))
  })
})

const flightOf = (exercise: string, start: 'parking' | 'arrival', wingmen: 1 | 3, more: Partial<Flight> = {}) =>
  loadScenario(exercise, undefined, { start, wingmen, from: 'north', weatherKnown: true, others: [], callsign: { name: 'Archer' }, ...more })
const said = (exercise: string, start: 'parking' | 'arrival', wingmen: 1 | 3) => {
  const s = flightOf(exercise, start, wingmen)
  return flyLiveOn(s, startLive(s)).log.filter((x) => x.who === 'pilot').map((x) => `${x.flight ? 'flight' : 'common'}: ${x.text}`)
}

describe('what the last wingman says, and where', () => {
  it.each(['auto-information-ailier', 'tour-de-piste-ailier'])('on a departure: %s', (id) => {
    expect(said(id, 'parking', 3)).toEqual(['common: Archer 4.', 'flight: 4.', 'flight: 4, aligné.', 'flight: 4.', 'flight: 4, airborne.'])
    const [checkIn, briefing, ...rest] = said(id, 'parking', 1)
    expect(checkIn).toBe('common: Archer 2.')
    expect(briefing).toMatch(/^flight: 2, impairs à (gauche|droite), pairs à (gauche|droite), run up à ton annonce, décollage à 5 secondes, rotation 135, j'annonce airborne\.$/)
    expect(rest).toEqual(['flight: 2, aligné.', 'flight: 2, run up, green.', 'flight: 2, airborne.'])
  })
  it('on an arrival', () => {
    for (const [wingmen, n] of [[1, 2], [3, 4]] as const) {
      expect(said('tour-de-piste-ailier', 'arrival', wingmen)).toEqual([`common: Archer ${n}, break.`, `common: Archer ${n}, dernier virage.`, `flight: ${n}, sorti.`])
      expect(said('auto-information-ailier', 'arrival', wingmen)).toEqual([`common: Archer ${n}, break.`, `common: Kobuleti, Archer ${n}, dernier virage et finale, piste 07, complet.`, `flight: ${n}, sorti.`])
    }
  })
  it('the leader gives the same briefing as in their own lesson', () => {
    const s = flightOf('auto-information-ailier', 'parking', 3)
    const words = lessons['depart-a-quatre']!.pauses.find((x) => x.briefing)!.briefing!.value
    expect(briefingSaid(s).map((x) => x.text)[0]).toBe(briefingText(s.leads!, words))
    expect(exerciseTexts['tour-de-piste-ailier']!.briefing).toEqual(exerciseTexts['auto-information-ailier']!.briefing)
  })
})

/** Flies right up to this moment, talking when it is time to. */
function until(s: Scenario, stop: (x: LiveSession) => boolean): LiveSession {
  let now = startLive(s)
  while (!stop(now)) {
    if (now.phase !== 'flying') throw new Error('This moment never comes')
    if (now.onAir && now.flight.t - now.onAir.t >= silentS(now.onAir)) now = lineOver(s, now)
    else now = !now.onAir && isTime(s, now) ? speak(s, now, now.lineIndex, nextWords(s, now)) : tickLive(s, now)
  }
  return now
}
const texts = (x: LiveSession) => x.faults.map((f) => [f.kind, ...(f.message?.problems?.whys ?? [])])

describe('the mistakes of the last wingman', () => {
  const s = flightOf('tour-de-piste-ailier', 'parking', 3)
  const due = until(s, (x) => x.lineIndex === 0 && isTime(s, x))
  const line = lineNow(s, due)
  it('to answer before their turn', () => {
    const early = until(s, (x) => x.log.length === 1 && !x.onAir)
    expect(texts(speak(s, early, 0, rightMessage(s, line)))).toEqual([['early']])
  })
  it('to talk while somebody else does', () => {
    const busy = until(s, (x) => x.onAir?.callsign === 'Archer 3')
    expect(texts(speak(s, busy, 0, rightMessage(s, line)))).toEqual([['over']])
  })
  it('to forget their number, or to talk in the place of the leader', () => {
    expect(texts(speak(s, due, 0, compose(s, line, ['Archer'])))[0]!.join(' ')).toContain('désigne toute la patrouille')
    const call = line.wrong.map((x) => s.interpolate(x.text)).find((x) => x.startsWith('Kutaisi, '))!
    expect(line.wrong.find((x) => s.interpolate(x.text) === call)!.why).toContain('à la place du leader')
  })
  it('to talk on the wrong frequency', () => {
    expect(texts(speak(s, due, 0, { ...rightMessage(s, line), flight: true }))[0]![1]).toContain('Mon annonce')
    const next = until(s, (x) => x.lineIndex === 1 && isTime(s, x))
    expect(texts(speak(s, next, 1, { ...rightMessage(s, lineNow(s, next)), flight: undefined }))[0]![1]).toContain('Ma patrouille')
  })
  it('the callsign of the flight on its own frequency is only a remark', () => {
    const next = until(s, (x) => x.lineIndex === 1 && isTime(s, x))
    const message = compose(s, lineNow(s, next), ['Archer 4'])
    expect(message.problems).toBeUndefined()
    expect(message.advice).toBeDefined()
  })
  it('« finale » is right once the turn is over, and only then', () => {
    const a = flightOf('tour-de-piste-ailier', 'arrival', 1)
    const seen = (x: LiveSession) => asSeen(a, raw, x.flight, x.detours)
    const raw = a.texts.steps['last-turn']!.radio![0] as PilotLine
    let now = until(a, (x) => a.exercise.steps[x.route[x.stepIndex]!]!.id === 'last-turn' && isTime(a, x))
    expect(compose(a, seen(now), ['Archer 2', 'finale']).problems).toBeDefined()
    expect(compose(a, seen(now), ['Archer 2', 'dernier virage']).problems).toBeUndefined()
    while (compose(a, seen(now), ['Archer 2', 'finale']).problems) {
      if (now.flight.onGround) throw new Error('Never on final')
      now = tickLive(a, now)
    }
    expect(compose(a, seen(now), ['Archer 2', 'dernier virage']).problems).toBeDefined()
  })
})

describe('the journal of the last wingman', () => {
  it('keeps the role, and those who fly around', () => {
    for (const [, s] of flights) {
      const again = scenarioOf(JSON.parse(JSON.stringify({ mode: 'live', ...drawnFor(s) })) as Journal)
      expect(again.exercise.follows).toBe(s.exercise.follows)
      expect(again.leads!.others).toEqual(s.leads!.others)
      expect(again.leads!.first?.short).toBe(s.leads!.first?.short)
      expect(othersAt(again, 60)).toEqual(othersAt(s, 60))
    }
    expect(flights.some(([, s]) => othersAt(s, 60).length)).toBe(true)
  })
})
