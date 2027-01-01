import { describe, expect, it } from 'vitest'
import { exercises } from '../src/data'
import { directions } from '../src/exercise/arrival'
import { allWho, whoDoes } from '../src/exercise/participants'
import { flyPerfectly } from '../src/exercise/reference'
import { newFlight, worldOf, type Scenario, type Wishes } from '../src/exercise/scenario'
import { drawnFor, scenarioOf } from '../src/journal/format'
import { checkScenario, drawOf, drawScenario, everyKind, newNumber, numbersOf, type Kind } from '../src/scenario/draw'
import { fixed, freeTraining, LAST_NUMBER, newScenario, RANDOM, readScenario, type Choices } from '../src/scenario/format'
import { flyCase } from './fly'

const pilot = { aircraft: 'a10c', callsign: 'Archer' }
const live = { steps: false }
const steps = { steps: true }
/** Without those who come and go: they take a while to draw. */
const alone = { steps: false, alone: true } as const
const situation = (s: Scenario) => JSON.stringify(drawnFor(s))
const named = ({ flight, airfield, controlled, wingmen, role }: Kind): Choices => ({ flight, airfield, controlled, wingmen, role })
const ofA10 = everyKind.filter((x) => x.aircraft === 'a10c')
const nameOf = (x: Kind) => `${x.exercise}, ${x.flight}, ${x.wingmen} wingmen`

describe('the draws of before the scenarios', () => {
  /** What the home page asked for, in the version before: `useChoices.ts` of 8e8b6fb5. */
  const asked = (kind: Kind, isLive: boolean, traffic: Wishes['traffic'], slips: boolean, points: boolean, together: boolean, from: Wishes['from']): Wishes => {
    const listens = !isLive && slips && !exercises[kind.exercise]!.follows
    return {
      start: ['arrival', 'ils', 'tacan'].includes(kind.flight) ? 'arrival' : 'parking', from, traffic, slips: slips && (isLive || listens), stops: listens,
      points, wingmen: kind.wingmen, together, callsign: { name: pilot.callsign }, aircraft: pilot.aircraft,
    }
  }
  it.each(ofA10.map((x) => [nameOf(x), x] as const))('are the same, with the same numbers: %s', (_, kind) => {
    let n = 0
    for (const isLive of [true, false]) for (const traffic of ['any', 'some', 'none'] as const) for (const slips of [true, false]) for (const points of [false, true]) for (const from of ['any', 'north', 'west'] as const) {
      // The app had no other aircraft there, whatever the choice.
      if (traffic === 'some' && !kind.others) continue
      // Step by step, a wingman now has the situation of the other levels: see below.
      if (!isLive && slips && exercises[kind.exercise]!.follows) continue
      const together = ++n % 2 === 0
      const file = newScenario({
        ...named(kind), others: traffic === 'any' ? RANDOM : traffic, mistakes: slips && kind.others, points: points && (kind.points || kind.controlled),
        ...(kind.flight === 'departure' && kind.wingmen === 1 && { together }), ...(kind.flight === 'arrival' && { from: from === 'any' ? RANDOM : from }),
      })
      // Those who come and go are drawn after all that, with numbers of their own.
      const now = drawScenario(file, n, pilot, { steps: !isLive, alone: true }).scenario
      const before = newFlight(kind.exercise, numbersOf(`${n} flight`), asked(kind, isLive, traffic, slips && kind.others, points && (kind.points || kind.controlled), kind.flight === 'departure' && kind.wingmen === 1 && together, kind.flight === 'arrival' ? from : 'any'))
      expect(now.exercise.id).toBe(kind.exercise)
      expect(situation(now)).toBe(situation(before))
      expect(now.stops).toBe(before.stops)
    }
  })
  it('have the same odds: the numbers are as even as those of the browser', () => {
    const all = Array.from({ length: 20_000 }, (_, i) => numbersOf(`${i + 1} flight`)())
    for (let part = 0; part < 10; part++) expect(all.filter((x) => Math.floor(x * 10) === part).length / all.length).toBeCloseTo(0.1, 1.5)
    expect(all.every((x) => x >= 0 && x < 1)).toBe(true)
    // And from one number to the next of the same flight.
    const next = numbersOf('1 flight')
    const row = Array.from({ length: 20_000 }, next)
    expect(row.reduce((a, b) => a + b) / row.length).toBeCloseTo(0.5, 1.5)
    expect(new Set(row).size).toBeGreaterThan(19_900)
  })
})

describe('a number', () => {
  const free = freeTraining({ aircraft: 'f16c', callsign: 'Ninja', role: RANDOM })
  it('always gives the same flight, whatever the order of the choices and who flies it', () => {
    for (let n = 1; n <= 60; n++) {
      const { scenario, file } = drawScenario(free, n, pilot, live)
      const turned = Object.fromEntries(Object.entries(free).toReversed())
      expect(situation(drawScenario(readScenario(turned), n, { aircraft: 'f14', callsign: 'Nitro' }, live).scenario)).toBe(situation(scenario))
      expect(drawOf(scenario)).toEqual({ file, number: n })
      // The journal of the flight has all it needs to be flown again.
      expect(situation(scenarioOf({ mode: 'live', ...drawnFor(scenario) }))).toBe(situation(scenario))
    }
    expect(new Set(Array.from({ length: 60 }, (_, i) => situation(drawScenario(free, i + 1, pilot, live).scenario))).size).toBeGreaterThan(50)
  })
  it('gives the same situation at each level of help', () => {
    const quiet = (x: ReturnType<typeof drawnFor>) => ({ ...x, flight: { ...x.flight, slips: undefined, firstSlips: undefined, stops: undefined, theirs: undefined } })
    for (let n = 1; n <= 120; n++) {
      const [a, b] = [live, steps].map((x) => drawScenario(free, n, pilot, x).scenario) as [Scenario, Scenario]
      expect(quiet(drawnFor(b))).toEqual(quiet(drawnFor(a)))
      // Step by step, the last wingman answers nobody. All the others hear the same mistakes.
      if (a.exercise.follows) expect([worldOf(b).slips, whoDoes(worldOf(b), 'lands')?.plan.slips, b.stops]).toEqual([undefined, undefined, undefined])
      else expect(JSON.stringify(drawnFor(b).flight.slips)).toBe(JSON.stringify(drawnFor(a).flight.slips))
    }
  })
  it('goes with the aircraft and the callsign of the pilot, when the scenario names none', () => {
    const { file, scenario } = drawScenario(newScenario({ flight: 'ils' }), 3, { aircraft: 'f14', callsign: 'Nitro' }, live)
    expect([scenario.aircraft.id, scenario.callsign.short, file.aircraft, file.callsign]).toEqual(['f14', 'Nitro', 'f14', 'Nitro'])
  })
  it('is short enough to be told', () => {
    expect([newNumber(() => 0), newNumber(() => 1 - 2 ** -32)]).toEqual([1, LAST_NUMBER])
    for (const n of [0, 1.5, -1, NaN, LAST_NUMBER + 1]) expect(() => drawScenario(free, n, pilot, live)).toThrow(/de 1 à 999999/)
  })
})

describe('a draw can always be flown', () => {
  const free = freeTraining({ callsign: RANDOM, aircraft: RANDOM, role: RANDOM })
  it('is a flight that the app has, with one aircraft at most in the circuit', () => {
    const seen = new Set<string>()
    for (let n = 1; n <= 1500; n++) {
      const { kind, scenario: s } = drawScenario(free, n, pilot, n % 15 ? alone : live)
      seen.add(nameOf({ ...kind, aircraft: '' }))
      expect([s.exercise.id, s.wingmen, s.aircraft.id, s.start]).toEqual([kind.exercise, kind.wingmen, kind.aircraft, ['arrival', 'ils', 'tacan'].includes(kind.flight) ? 'arrival' : 'parking'])
      const world = worldOf(s)
      const laps = allWho(world, 'laps').length
      const visitor = whoDoes(world, 'visits')
      expect(laps + allWho(world, 'lands').length).toBeLessThanOrEqual(1)
      // Beside somebody who flies laps, a visitor only comes to line up.
      if (visitor && laps) expect(visitor.plan.when).toBe('holding')
      const everybody = [s.callsign.short, ...world.others.map((x) => x.callsign.short)]
      expect(new Set(everybody).size).toBe(everybody.length)
    }
    // Nothing is left out.
    expect([...seen].toSorted()).toEqual([...new Set(everyKind.map(nameOf))].toSorted())
  })
  it.each(Array.from({ length: 16 }, (_, i) => i + 1))('is flown to its end: number %i', (n) => {
    expect(flyCase(drawScenario(free, n, pilot, live).scenario, {}, undefined, {}, true)).toMatchObject({ phase: 'finished', faults: [] })
    expect(flyPerfectly(drawScenario(free, n, pilot, steps).scenario).phase).toBe('finished')
  })
  it('only draws among what is asked', () => {
    const drawn = Array.from({ length: 200 }, (_, i) => drawScenario(newScenario({ flight: { among: ['circuit', 'arrival'] }, wingmen: { among: [0, 1] }, from: { among: ['north', 'south'] }, others: { among: ['none', 'some'] }, controlled: false }), i + 1, pilot, live))
    expect(new Set(drawn.map((x) => `${x.kind.flight} ${x.kind.wingmen}`))).toEqual(new Set(['circuit 0', 'arrival 0', 'arrival 1']))
    expect(new Set(drawn.filter((x) => x.kind.flight === 'arrival').map((x) => x.scenario.from))).toEqual(new Set(['north', 'south']))
    expect(directions).toHaveLength(4)
  })
})

describe('those who come and go in a scenario', () => {
  it.each([['kobuleti', '07'], ['kobuleti', '25'], ['batumi', '13'], ['batumi', '31']])('are drawn for the weather that it asks for: %s, runway %s', (airfield, runway) => {
    for (let n = 1; n <= 4; n++) {
      const { scenario: s } = drawScenario(newScenario({ flight: 'circuit', airfield, controlled: false, others: 'some', runway }), n, pilot, live)
      expect(s.runway).toBe(runway)
      expect(allWho(s, 'moves').length).toBeGreaterThan(0)
      expect(flyCase(s, {}, undefined, {}, true)).toMatchObject({ phase: 'finished', faults: [] })
    }
  })
})

describe('the weather of a scenario', () => {
  const drawn = (choices: Choices) => Array.from({ length: 80 }, (_, i) => drawScenario(newScenario(choices), i + 1, pilot, alone).scenario)
  it('is the one it asks for, and the rest of the flight does not change', () => {
    for (const airfield of ['kobuleti', 'kutaisi']) {
      // At Kobuleti, a controller gives the runway with the reporting point, not with the wind: that flight takes no runway asked for.
      const shape: Choices = { flight: 'circuit', airfield, controlled: airfield === 'kutaisi' }
      const usual = drawn(shape)
      const runway = airfield === 'kobuleti' ? '25' : '07'
      const asked = drawn({ ...shape, runway, windKt: { between: [6, 8] }, qnhHpa: 1018 })
      for (const [i, s] of asked.entries()) {
        expect(s.runway).toBe(runway)
        expect(s.wind.kt).toBeGreaterThanOrEqual(6)
        expect(s.wind.kt).toBeLessThanOrEqual(8)
        expect(s.conditions?.qnhHpa ?? s.qnhHpa).toBe(1018)
        expect(drawnFor(s).flight.others).toEqual(drawnFor(usual[i]!).flight.others)
        expect(s.gate?.name).toBe(usual[i]!.gate?.name)
      }
    }
  })
  it('keeps the dew point below the temperature', () => {
    for (const s of drawn({ flight: 'circuit', airfield: 'kobuleti', temperatureC: { between: [8, 10] } })) {
      expect(s.conditions!.temperatureC).toBeLessThanOrEqual(10)
      expect(s.conditions!.temperatureC - s.conditions!.dewPointC).toBeGreaterThanOrEqual(4)
    }
  })
  it('gives the wind that it names', () => {
    for (const s of drawn({ flight: 'arrival', airfield: 'kutaisi', windFromDeg: 90, windKt: 12 })) expect(s.wind).toEqual({ fromDeg: 90, kt: 12 })
  })
  it('is one that the exercise may draw itself, everywhere', () => {
    for (const id of new Set(everyKind.map((x) => x.exercise))) {
      const { weather, wind, airfield } = exercises[id]!
      if (!weather && !(wind && 'stepDeg' in wind.value)) continue
      const kind = everyKind.find((x) => x.exercise === id)!
      const usual = new Set(Array.from({ length: 2000 }, (_, i) => newFlight(id, numbersOf(`${i} wind`), { start: 'parking', from: 'any', traffic: 'none' }).wind.fromDeg))
      for (let deg = 10; deg <= 360; deg += 10) {
        const asked = newScenario({ ...named(kind), windFromDeg: deg })
        if (usual.has(deg)) expect(drawScenario(asked, 1, pilot, live).scenario.wind.fromDeg, `${airfield}, ${deg}`).toBe(deg)
        else expect(() => checkScenario(asked, pilot), `${airfield}, ${deg}`).toThrow('Direction du vent')
      }
    }
  })
})

describe('a scenario that cannot be', () => {
  const why = (choices: Choices) => {
    try {
      checkScenario(newScenario(choices), pilot)
    } catch (error) {
      return (error as Error).message.replaceAll('\u00a0', ' ')
    }
  }
  it('is refused, with the choices that do not go together', () => {
    expect(why({ flight: 'ils', airfield: 'krasnodar' })).toBe("Ce vol n'existe pas dans l'app : « Terrain : Krasnodar-Pashkovsky » ne va pas avec « Vol : Approche ILS ».")
    expect(why({ flight: 'ils', controlled: false })).toContain('« Contrôleur : Non »')
    expect(why({ wingmen: 0, role: 'wingman' })).toContain('« Votre place : Dernier ailier »')
    expect(why({ flight: 'ils', wingmen: { among: [1, 3] } })).toContain('au hasard parmi Patrouille de deux, Patrouille de quatre')
    expect(why({ flight: 'ils', others: 'some' })).toContain("« Autres avions : Il y a quelqu'un »")
    expect(why({ airfield: 'kobuleti', controlled: true, windKt: 12 })).toContain('« Force du vent : 12 kt »')
    expect(why({ windKt: { between: [40, 50] } })).toBe("Aucun vol de l'app n'a « Force du vent : au hasard, de 40 kt à 50 kt ».")
    expect(why({ flight: 'circuit', airfield: 'kutaisi', runway: '07', windFromDeg: 250 })).toContain('« Direction du vent : 250° »')
    // The wind only gives the direction: the point of entry tells which runway.
    expect(why({ airfield: 'krasnodar', windFromDeg: 140 })).toContain('« Direction du vent : 140° »')
    for (const windFromDeg of [50, 230]) expect(why({ airfield: 'krasnodar', windFromDeg })).toBeUndefined()
    expect(why({ airfield: 'krasnodar', runway: '23 droite' })).toContain('« Piste en service : 23 droite »')
    expect(why({ flight: 'circuit', airfield: 'kobuleti', runway: '13' })).toContain('« Piste en service : 13 »')
  })
  it('is refused for a choice that no flight has', () => {
    expect(why({ flight: 'circuit', from: 'north' })).toBe('« Vous arrivez : Du nord » ne sert dans aucun vol de ce scénario.')
    expect(why({ flight: 'arrival', together: true })).toContain('Décollage à deux')
    expect(why({ flight: 'ils', mistakes: true })).toContain('Erreurs des autres avions')
  })
  it('and every other one gives a flight', () => {
    expect(why({})).toBeUndefined()
    expect(why({ others: 'some', runway: '25' })).toBeUndefined()
    for (const kind of everyKind) expect(why({ ...named(kind), aircraft: kind.aircraft })).toBeUndefined()
    expect(fixed(newScenario({ flight: 'ils' }).flight)).toBe('ils')
  })
})
