import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { soundFile, soundOf, soundOfLabels } from '../../src/audio/lines'
import { lineNow, lineOver, rightMessage, SENTENCE_S, speak, startLive, tickLive, type LiveSession } from '../../src/exercise/live'
import { choicesOf } from '../../src/exercise/route'
import { callsignOf, everyFlight, inCircuit, loadScenario, traitsOf, type Scenario } from '../../src/exercise/scenario'
import { flyPerfectly } from '../../src/exercise/reference'
import { othersAt } from '../../src/exercise/traffic'
import { legNow } from '../../src/exercise/turn'
import { backToDecision, chooseAction, tick, type Session } from '../../src/exercise/session'
import { heightFt, warnings, type FlightState } from '../../src/sim/flight'
import { cases, flyCase, scenarioOf, type Case } from '../fly'
import { whoDoes } from '../../src/exercise/participants'

/** An aircraft of the flight, on its way: what it did wrong. */
function watch(s: Scenario) {
  const found = { limits: new Set<string>(), touches: [] as number[], offLineM: 0, offRunwayM: 0, furthestM: 0, wideM: 0, closestM: Infinity }
  const inAir = new Map<number, boolean>()
  const see = (flights: FlightState[], step: string) => flights.forEach((f, i) => {
    warnings(f, s.world.performance).forEach((w) => found.limits.add(`${w} at ${step}`))
    const { along, out } = inCircuit(s, f)
    if (!f.onGround) {
      inAir.set(i, true)
      for (const other of flights.slice(i + 1)) if (!other.onGround) found.closestM = Math.min(found.closestM, Math.hypot(f.x - other.x, f.y - other.y))
      const height = heightFt(f, s.world)
      if (f.verticalFpm < -200 && height < 200 && height > 150 && along < 0) found.offLineM = Math.max(found.offLineM, Math.abs(out))
    } else {
      if (inAir.get(i)) found.touches.push(along)
      inAir.set(i, false)
      if (f.speedKt > 40) {
        found.offRunwayM = Math.max(found.offRunwayM, Math.abs(out))
        found.furthestM = Math.max(found.furthestM, along)
      }
    }
    if (i === 0 && step === 'abeam') found.wideM = Math.max(found.wideM, out - s.spacingM)
  })
  return { found, see }
}

/** The words said in this flight that have no sound. */
export const silentWords = (s: Scenario, { log }: LiveSession): string[] => log.flatMap(({ who, text, parts }) => {
  const sound = parts ? soundOfLabels(s, parts) : soundOf(s, { who, text })
  return ('parts' in sound ? sound.parts : [sound]).filter((x) => !existsSync(`public/audio/${soundFile(x, true)}`)).map((x) => x.text)
})

/** Flies with these words, where a message lets the pilot choose. `offered`: all that these messages let them say. */
function flySaying(s: Scenario, says: string): { end: LiveSession; offered: Set<string> } {
  const offered = new Set<string>()
  let x = startLive(s)
  while (x.phase === 'flying') {
    if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT !== undefined && !x.late) {
      const line = lineNow(s, x)
      const intents = choicesOf(line).flatMap((c) => c.intent ?? [])
      intents.forEach((c) => offered.add(c))
      x = speak(s, x, x.lineIndex, rightMessage(s, line, intents.find((c) => c === says) ?? x.intent))
    } else x = tickLive(s, x)
  }
  return { end: x, offered }
}

/** What the tower and the pilot say, by every way in and out: early or late, with a tower that makes them wait or not. */
export function withTowerSounds(plane: string) {
  const groups = new Map<string, Scenario[]>()
  for (const id of ['tour-de-piste', 'tour-kobuleti']) for (const x of everyFlight(id).filter((x) => x.aircraft.id === plane)) {
    const group = `${id}, ${x.start}, ${x.wingmen} wingmen`
    groups.set(group, [...(groups.get(group) ?? []), x])
  }
  it.each([...groups])(`has the sound of every sentence really said with a tower: ${plane}, %s`, (_, flights) => {
    // Those with somebody in front of them are what they are: that aircraft is the reason why the tower makes them wait, or fly around.
    for (const s of flights.flatMap((x) => (whoDoes(x, 'lands') ? [x] : [x, { ...x, sequence: 'waits' as const }]))) {
      const flown: { says: string; offered: Set<string> }[] = []
      for (const says of ['circuit', 'point', 'by']) {
        // Neither the one nor the other may be said in this flight: it would be the same again.
        if (flown.some((x) => !x.offered.has(x.says) && !x.offered.has(says))) continue
        const { end, offered } = flySaying(s, says)
        flown.push({ says, offered })
        expect(silentWords(s, end)).toEqual([])
      }
    }
  })
}

/** Flies these cases without a mistake: alone, with one wingman and with three. */
export function fliesRight(plane: string, groups: (keyof typeof cases)[]) {
  describe.each(groups)(`${plane}, %s`, (group) => {
    it.each(cases[group].map((x): [string, Case] => [x.name, x]))('%s', (_, x) => {
      const s = scenarioOf(x, plane)
      const { found, see } = watch(s)
      const end = flyCase(s, x.says, ({ flight, wing, route }) => see([flight, ...wing.map((w) => w.flight)], s.exercise.steps[route.at(-1)!]!.id))
      expect(end.phase).toBe('finished')
      expect(end.faults).toEqual([])
      expect([...found.limits]).toEqual([])
      expect(silentWords(s, end)).toEqual([])
      // On the runway: at the right place, near its middle, and slow before its end.
      for (const along of found.touches) {
        expect(along).toBeGreaterThan(150)
        expect(along).toBeLessThan(700)
      }
      expect(found.offRunwayM).toBeLessThan(20)
      expect(found.furthestM).toBeLessThan(s.runwayLengthM - 100)
      // The turns end where they must: on the downwind leg, then on the line of the runway.
      expect(found.wideM).toBeLessThan(100)
      expect(found.offLineM).toBeLessThan(40)
      expect(found.closestM).toBeGreaterThan(50)
    })
  })
}

/** Flies with somebody in the circuit. Metres to them, for the whole flight of the pilot, at less than 400 ft above or below. */
export function closest(s: Scenario, says?: Record<string, string>, lateS?: Record<string, number>) {
  let m = Infinity
  let finals = 0
  const end = flyCase(s, says, ({ flight, wing, detours }) => {
    for (const { flight: other } of othersAt(s, flight.t, detours)) {
      for (const f of [flight, ...wing.map((w) => w.flight)]) {
        if (f.onGround || other.onGround) continue
        if (Math.abs(f.altitudeFt - other.altitudeFt) < 400) m = Math.min(m, Math.hypot(f.x - other.x, f.y - other.y))
        if (legNow(s, f) === 'final' && legNow(s, other) === 'final') finals++
      }
    }
  }, lateS)
  return { end, m, finals }
}

/** This aircraft with each type in the circuit, anywhere in its lap: slow behind fast, and fast behind slow. */
export function withOthers(plane: string) {
  const places = [[0, 5], [0, 65], [1, 5], [1, 80], [2, 35], [2, 50]] as const
  describe.each(Object.keys(aircraft))(`${plane}, with a %s in the circuit`, (theirs) => {
    it.each([
      ['laps', 0, 1852], ['break', 1, 1500], ['break', 3, 900],
    ] as const)('%s, %s wingmen: at least one aircraft between them, and never two on the final', (way, wingmen, leastM) => {
      places.forEach(([call, before], i) => {
        const runway = i % 2 ? '07' : '25'
        const x: Case = {
          name: `${runway}, ${call} ${before}`, exercise: 'auto-information', runway, wind: i % 3 ? { kt: 15, off: 0 } : { kt: 8, off: -20 }, says: way === 'laps' ? { firstLap: 'touch' } : { arrival: way },
          flight: { ...(way === 'break' && { start: 'arrival', from: before % 2 ? 'south' : 'north', wingmen }), theirs, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s: before } }] },
        }
        const s = scenarioOf(x, plane)
        expect((s.theirs ?? s).aircraft.id).toBe(theirs)
        const { end, m, finals } = closest(s, x.says, { break: i % 2 ? 0 : 6 })
        expect(end.phase, x.name).toBe('finished')
        expect(silentWords(s, end)).toEqual([])
        expect(m, x.name).toBeGreaterThan(leastM)
        expect(finals, x.name).toBe(0)
      })
    })
  })
}

/** Every second in which the leader of four may announce the break, with somebody anywhere in the circuit. */
export function breaksLate(plane: string) {
  const places = [0, 1, 2].flatMap((call) => [5, 20, 35, 50, 65, 80].map((s) => [call, s] as const))
  it.each([0, 2, 4, 6, 8, 10, 12, 14])(`${plane}: a break %s s after its window opens`, (lateS) => {
    places.forEach(([call, before], i) => {
      const runway = (i + lateS / 2) % 2 ? '25' : '07'
      const x: Case = {
        name: `${runway}, ${call} ${before}`, exercise: 'auto-information', runway, wind: i % 4 < 2 ? { kt: 8, off: -10 } : { kt: 15, off: 0 },
        flight: { start: 'arrival', from: 'south', wingmen: 3, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s: before } }] }, says: { arrival: 'break' },
      }
      const { end, m } = closest(scenarioOf(x, plane), x.says, { break: lateS })
      expect(end.phase, x.name).toBe('finished')
      expect(m, x.name).toBeGreaterThan(900)
    })
  })
}

/** Every wrong option, in the step-by-step mode: it does what its explanation says, and leads back to the decision. */
export function flownWrong(plane: string) {
  const at = (exercise: string, flight: object) => loadScenario(exercise, undefined, { start: 'parking', weatherKnown: true, others: [], aircraft: plane, ...flight })
  const flights: [string, Scenario, string][] = [
    ...['touch', 'stop', 'leave'].map((says): [string, Scenario, string] => ['auto-information', at('auto-information', {}), says]),
    ...['downwind', 'base', 'final', 'break', 'overhead'].map((says): [string, Scenario, string] => ['auto-information', at('auto-information', { start: 'arrival', from: 'south' }), says]),
    ...['circuit', 'point'].map((says): [string, Scenario, string] => ['tour-de-piste', at('tour-de-piste', {}), says]),
    ...[true, false].map((waits): [string, Scenario, string] => ['tour-de-piste', at('tour-de-piste', { start: 'arrival', from: 'north', waits }), 'point']),
  ]
  it(`${plane}: explains each mistake as it happens`, () => {
    const seen = new Set<string>()
    for (const [exercise, s, says] of flights) {
      try {
        flyPerfectly(s, (x) => {
          // Somebody who always announces a touch-and-go never stops.
          if (says === 'touch' && x.route.filter((i) => s.exercise.steps[i]!.id === 'touch-and-go').length > 1) throw ENOUGH
          wrongOnes(exercise, s, x, seen)
        }, says)
      } catch (e) {
        if (e !== ENOUGH) throw e
      }
    }
    const { fullFlapsLimit, flaps, brakes, downwindFlapsLimit } = traitsOf(flights[0]![1].aircraft)
    const flown = (option: string) => [...seen].some((x) => x.endsWith(`/${option}`))
    expect(flown('full-flaps')).toBe(fullFlapsLimit)
    expect(flown('pull-late')).toBe(!fullFlapsLimit)
    expect(flown('gear-first')).toBe(!flaps)
    expect(flown('no-brakes')).toBe(brakes)
    expect(seen.has('tour-de-piste/abeam/flaps-first')).toBe(downwindFlapsLimit)
  }, 60_000)
}

const ENOUGH = new Error('enough')

function wrongOnes(exercise: string, s: Scenario, before: Session, seen: Set<string>) {
  const step = s.exercise.steps[before.route[before.stepIndex]!]!
  for (const option of step.options.filter((x) => !x.correct)) {
    const name = `${exercise}/${step.id}/${option.id}`
    if (seen.has(name)) continue
    seen.add(name)
    let x = chooseAction(s, before, option.id)
    const found = new Set<string>()
    let tookOffAt: number | undefined
    while (x.phase === 'consequence') {
      x = tick(s, x)
      warnings(x.flight, s.world.performance).forEach((w) => found.add(w))
      if (!x.flight.onGround) tookOffAt ??= x.flight.speedKt
    }
    expect(x.phase, name).toBe('correction')
    expect(backToDecision(x).flight, name).toEqual(before.flight)
    const said = s.texts.steps[step.id]!.options[option.id]!.explain ?? ''
    // The words of the explanation: the flight must show it.
    if (/[Vv]ous dépassez la (limite|vitesse maximale) des volets|dépasse (leur|la) limite/.test(s.interpolate(said))) expect([...found], name).toContain('flaps')
    if (option.id === 'gear-first' && s.aircraft.phases.arrival!.value.speedKt > (s.aircraft.gear.value as { maxKt: number }).maxKt) expect([...found], name).toContain('gear')
    if (option.id === 'too-slow') expect([...found], name).toContain('stall')
    if (option.id === 'pull-late' && tookOffAt) expect(tookOffAt, name).toBeGreaterThan(s.aircraft.rotateKt.value + 15)
    if (option.id === 'pull-late' && step.id === 'take-off') expect(tookOffAt, name).toBeDefined()
  }
}
