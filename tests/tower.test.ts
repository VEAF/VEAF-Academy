import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOf } from '../src/audio/lines'
import { compose, flyLiveOn, labels, lineNow, lineOver, rightMessage, SENTENCE_S, silentS, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { choicesOf, circuitGivesRunway, hasWeather, knowsRunway } from '../src/exercise/route'
import { inCircuit, loadScenario, newFlight, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import { inside, turnTo } from '../src/sim/geo'
import { warnings } from '../src/sim/flight'

const flight = (x: Partial<Flight>): Scenario => loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [], ...x })
const stepsOf = (s: Scenario, { route }: LiveSession) => route.map((x) => s.exercise.steps[x]!.id)

/** Flies and talks. `says`: what the pilot announces when a message lets them choose. `silent`: from that step on, they say nothing. */
function fly(s: Scenario, says: string, silent?: string, visit?: (x: LiveSession) => void): LiveSession {
  let x = startLive(s)
  let quiet = false
  while (x.phase === 'flying') {
    if (x.flight.t > 2400) throw new Error('This flight never ends')
    quiet ||= s.exercise.steps[x.route.at(-1)!]!.id === silent
    if (x.onAir) x = x.flight.t - x.onAir.t >= silentS(x.onAir) ? lineOver(s, x) : tickLive(s, x)
    else if (!quiet && x.openSinceT !== undefined) {
      const line = lineNow(s, x)
      const choice = choicesOf(line).find((c) => c.intent === says)?.intent
      x = speak(s, x, x.lineIndex, rightMessage(s, line, choice ?? x.intent))
    } else x = tickLive(s, x)
    visit?.(x)
  }
  return x
}

/** One wind for each runway. */
const winds = { '07': { fromDeg: 70, kt: 8 }, '25': { fromDeg: 250, kt: 8 } } as const
const runways = ['07', '25'] as const
const departures = runways.flatMap((runway) => ['OQIZO', 'UMZEL', 'ZINDE'].flatMap((gate) => ['point', 'by'].map((says) => [runway, gate, says] as const)))
const arrivals = (['north', 'east', 'south', 'west'] as const).flatMap((from) => [false, true].flatMap((waits) => ['point', 'by'].map((says) => [from, waits, says] as const)))

describe('a departure with the tower', () => {
  it.each(departures)('runway %s: leaves by %s, named by its %s, and asks to leave the frequency', (runway, gate, says) => {
    const s = flight({ gate, wind: winds[runway] })
    expect(s.runway).toBe(runway)
    const x = fly(s, says, undefined, ({ flight: f }) => {
      expect(warnings(f, s.world.performance)).toEqual([])
      if (inside(s.zone!.corners, f)) expect(f.altitudeFt).toBeLessThan(1510)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).at(-1)).toBe('to-exit')
    expect(x.log.at(-1)!.text).toBe('Je quitte la fréquence, Archer, au revoir.')
    expect(inside(s.zone!.corners, x.flight)).toBe(false)
  })
})

describe('an arrival with the tower', () => {
  it.each(runways.flatMap((runway) => arrivals.map((x) => [runway, ...x] as const)))('runway %s, from the %s, waits: %s, named by its %s: gets to the parking', (runway, from, waits, says) => {
    const s = flight({ start: 'arrival', from, waits, wind: winds[runway] })
    expect(s.runway).toBe(runway)
    const x = fly(s, says, undefined, (now) => {
      expect(warnings(now.flight, s.world.performance)).toEqual([])
      const told = now.log.some((l) => l.who === 'tower' && /entrez vent arrière/.test(l.text))
      if (!told) expect(inside(s.zone!.corners, now.flight)).toBe(false)
      // « Vent arrière » is said on that leg.
      if (now.log.at(-1)?.text.startsWith('Kutaisi, Archer, vent arrière')) expect(inCircuit(s, now.flight).out).toBeLessThan(s.spacingM + 1200)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).includes('wait-over-point')).toBe(waits)
  })
  it.each([['07', 'left', 'left', 'right'], ['25', 'right', 'right', 'left']] as const)('runway %s: the tower gives the circuit on the side of the point', (runway, ...sides) => {
    const given = (['north', 'west', 'south'] as const).map((from) => {
      const { gate, circuitSign } = flight({ start: 'arrival', from, wind: winds[runway] })
      return [gate!.name, circuitSign === 1 ? 'right' : 'left']
    })
    expect(given).toEqual(['OQIZO', 'UMZEL', 'ZINDE'].map((gate, i) => [gate, sides[i]]))
  })
  it.each(runways)('runway %s: stays out of the zone without an answer, then ends', (runway) => {
    for (const from of ['north', 'east', 'south', 'west'] as const) {
      for (const silent of ['arrival', 'to-point']) {
        const s = flight({ start: 'arrival', from, wind: winds[runway] })
        const x = fly(s, 'point', silent, ({ flight: f }) => expect(inside(s.zone!.corners, f), `${from}, ${silent}`).toBe(false))
        expect(x.phase).toBe('stopped')
      }
    }
  })
})

describe('the wind that the tower gives', () => {
  const numbers = (seed: number) => {
    let a = seed
    return () => (a = (a * 16807) % 2147483647) / 2147483647
  }
  const drawn = Array.from({ length: 400 }, (_, i) => newFlight('tour-de-piste', numbers(7919 * (i + 1)), { start: i % 2 ? 'arrival' : 'parking', from: 'any', traffic: 'any' }))
  it('gives both runways, at the start and on arrival, near their line', () => {
    for (const start of ['parking', 'arrival']) {
      const of25 = drawn.filter((s) => s.start === start && s.runway === '25').length
      expect(of25).toBeGreaterThan(70)
      expect(of25).toBeLessThan(130)
    }
    for (const { wind, runway, airfield } of drawn) {
      const { deg } = runwayDirections(airfield).find((x) => x.name === runway)!
      expect(Math.abs(turnTo(deg, wind.fromDeg))).toBeLessThanOrEqual(40)
      expect(wind.fromDeg % 10).toBe(0)
      expect(wind.kt).toBeGreaterThanOrEqual(5)
      expect(wind.kt).toBeLessThanOrEqual(15)
    }
  })
  it.each(['tour-de-piste', 'tour-kobuleti'].flatMap((id) => ([0, 1, 3] as const).map((wingmen) => [id, wingmen] as const)))('comes with somebody at each flight, or nobody ever, as the pilot asks: %s, %i wingmen', (id, wingmen) => {
    const seen = new Set<string>()
    for (let i = 1; i <= 12; i++) for (const traffic of ['any', 'some', 'none'] as const) {
      const s = newFlight(id, numbers(7919 * i), { start: 'arrival', from: 'any', traffic, wingmen })
      if (traffic === 'any') continue
      const steps = flyPerfectly(s).route.map((x) => s.exercise.steps[x]!.id)
      const met = [...(steps.some((x) => x.endsWith('to-point-wait')) ? ['wait'] : []), ...(steps.includes('tower-initial-taken') ? ['taken'] : [])]
      expect(met, `${traffic} ${wingmen} ${i}`).toHaveLength(traffic === 'some' ? 1 : 0)
      if (met[0]) seen.add(met[0])
    }
    expect([...seen].toSorted()).toEqual(wingmen === 3 ? ['taken', 'wait'] : ['wait'])
  })
  it('is the same with the same numbers', () => {
    const again = () => newFlight('tour-de-piste', numbers(42)).wind
    expect(again()).toEqual(again())
  })
  it('has its sounds, for the tower and for the pilot', () => {
    for (const s of drawn) for (const who of ['tower', 'pilot'] as const) {
      const sound = soundOf(s, { who, text: s.interpolate('{callsign}, piste {runway}, autorisé atterrissage, {wind}.') })
      const wind = ('parts' in sound ? sound.parts : [sound]).slice(-2)
      expect(wind.map((x) => x.text)).toEqual([`Vent ${String(s.wind.fromDeg).padStart(3, '0')} degrés.`, `${s.wind.kt} nœuds.`])
      for (const x of wind) expect(existsSync(`public/audio/${soundFile(x, true)}`), x.text).toBe(true)
    }
  })
  it('hides the runway until the tower gives it', () => {
    for (const start of ['parking', 'arrival'] as const) {
      const s = flight({ start, wind: winds['25'] })
      const x = startLive(s)
      expect(knowsRunway(s, x.route)).toBe(false)
      expect(circuitGivesRunway(s, x)).toBe(true)
      expect(hasWeather(s, x.log)).toBe(false)
      // From its message on, even before the aircraft moves.
      let told: boolean | undefined
      flyLiveOn(s, x, (y) => {
        if (hasWeather(s, y.log)) told ??= circuitGivesRunway(s, y)
        else expect(circuitGivesRunway(s, y)).toBe(true)
      })
      expect(told).toBe(false)
    }
  })
})

describe('a pilot who takes their time', () => {
  // The window opens more than a minute before the point.
  const delays = Array.from({ length: 41 }, (_, i) => 2 * i)
  const asked = (['north', 'south', 'west'] as const).flatMap((from) => [false, true].map((waits) => [from, waits] as const))
  // The strongest wind too, from both sides of each runway: with it behind, the turn needs more room.
  const blown = [...Object.values(winds), ...[40, 110, 220, 290].map((fromDeg) => ({ fromDeg, kt: 15 }))]
  it.each(blown.flatMap((wind) => asked.map((x) => [`${wind.fromDeg}° ${wind.kt} kt`, ...x, wind] as const)))('wind %s, from the %s, waits: %s: never enters the zone before the clearance', (_, from, waits, wind) => {
    const s = flight({ start: 'arrival', from, waits, wind })
    const entered = delays.filter((delayS) => {
      let x = startLive(s)
      while (x.phase === 'flying' && !x.log.some((l) => l.who === 'tower' && /entrez vent arrière/.test(l.text))) {
        if (inside(s.zone!.corners, x.flight)) return true
        if (x.onAir) x = x.flight.t - x.onAir.t >= silentS(x.onAir) ? lineOver(s, x) : tickLive(s, x)
        else if (x.openSinceT !== undefined && x.flight.t - x.openSinceT >= delayS) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'point'))
        else x = tickLive(s, x)
      }
      return false
    })
    expect(entered).toEqual([])
  })
})

describe('a controller on duty at Kobuleti', () => {
  const manned = (from: Flight['from'], waits: boolean) => loadScenario('tour-kobuleti', undefined, { start: 'arrival', weatherKnown: true, others: [], from, waits })
  it.each(arrivals)('from the %s, waits: %s, named by its %s: gets to the parking', (from, waits, says) => {
    const s = manned(from, waits)
    const x = fly(s, says, undefined, (now) => {
      expect(warnings(now.flight, s.world.performance)).toEqual([])
      if (!now.log.some((l) => /entrez vent arrière/.test(l.text))) expect(inside(s.zone!.corners, now.flight)).toBe(false)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(x.log[0]!.text).toBe('Kobuleti, Archer, bonjour.')
    expect(x.log[1]!.text).toBe('Archer, Kobuleti, bonjour, j\'écoute.')
  })
  it('stays out of the zone without an answer, and always ends', () => {
    for (const from of ['north', 'east', 'south', 'west'] as const) for (const waits of [false, true]) {
      const s = manned(from, waits)
      const steps = new Set(stepsOf(s, fly(s, 'point')))
      for (const silent of steps) {
        const x = fly(s, 'point', silent, ({ flight: f }) => { if (silent === 'arrival' || silent.startsWith('to-point')) expect(inside(s.zone!.corners, f), `${from}, ${silent}`).toBe(false) })
        expect(['finished', 'stopped'], silent).toContain(x.phase)
      }
    }
  }, 60_000)
  it('explains that nobody informs only the others there', () => {
    const s = manned('south', false)
    expect(flyPerfectly(s).log.at(-1)!.text).toBe('Je quitte la fréquence, Archer, au revoir.')
    const request = s.texts.steps.arrival!.radio![2]!
    expect(request.who === 'pilot' && request.wrong[0]!.why).toMatch(/on ne fait pas d'auto-information/)
  })
})

describe('a pilot who stops talking', () => {
  const cases = [...['OQIZO', 'UMZEL', 'ZINDE'].map((gate) => flight({ gate })), ...(['north', 'south', 'west'] as const).flatMap((from) => [true, false].map((waits) => flight({ start: 'arrival', from, waits })))]
  it('always gets to an end, wherever they stop', () => {
    for (const s of cases) {
      const steps = new Set(stepsOf(s, fly(s, 'point')))
      for (const silent of steps) expect(['finished', 'stopped'], silent).toContain(fly(s, 'point', silent).phase)
    }
  }, 60_000)
})

describe('step by step', () => {
  it.each([['OQIZO'], ['ZINDE']])('flies a circuit from the parking, whatever the point of the day: %s', (gate) => {
    expect(flyPerfectly(flight({ gate })).log.at(-1)!.text).toBe('Je quitte la fréquence, Archer, au revoir.')
  })
  it.each(['point', 'by'])('leaves the zone, and ends there: named by its %s', (says) => {
    const x = flyPerfectly(flight({ gate: 'OQIZO' }), undefined, says)
    expect(x.log.at(-1)!.text).toBe('Je quitte la fréquence, Archer, au revoir.')
    const [first, ...others] = x.log.map((l) => l.text).filter((t) => /par le nord|OQIZO/.test(t))
    expect(first).toContain(says === 'point' ? 'pour une sortie par OQIZO' : 'pour une sortie par le nord')
    // The tower names the point, and so does everybody from then on.
    expect(others.length).toBeGreaterThan(4)
    for (const text of others) expect(text).toMatch(/^(?!.*par le nord).*OQIZO/)
  })
  it.each([[false], [true]])('flies an arrival, waits: %s', (waits) => {
    const x = flyPerfectly(flight({ start: 'arrival', from: 'north', waits }))
    expect(x.log.at(-1)!.text).toBe('Je quitte la fréquence, Archer, au revoir.')
    expect(x.log.filter((l) => /verticale OQIZO/.test(l.text))).toHaveLength(waits ? 2 : 0)
  })
})

describe('the answer to the tower', () => {
  const s = flight({ gate: 'OQIZO' })
  /** Up to the moment when this sentence of the tower is over. */
  function after(words: string): LiveSession {
    let x = startLive(s)
    while (!(x.log.at(-1)?.text.includes(words) && !x.onAir)) {
      if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      else if (x.openSinceT !== undefined) {
        const line = lineNow(s, x)
        x = speak(s, x, x.lineIndex, rightMessage(s, line, choicesOf(line).some((c) => c.intent === 'point') ? 'point' : x.intent))
      } else x = tickLive(s, x)
    }
    return x
  }
  const quiet = (x: LiveSession, until: (x: LiveSession) => boolean) => {
    while (x.phase === 'flying' && !until(x)) x = x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    return x
  }

  it('may begin with the callsign', () => {
    const x = after('rappelez OQIZO')
    const line = lineNow(s, x)
    const [what, name] = labels(s, line) as [string, string]
    expect(compose(s, line, [name, what])).toMatchObject({ text: 'Archer, je rappelle OQIZO.' })
    expect(compose(s, line, [name, what]).problems).toBeUndefined()
    expect(speak(s, x, x.lineIndex, compose(s, line, [name, what])).faults).toEqual([])
  })
  it('is asked once more, and forgetting it is one mistake', () => {
    const x = after('rappelez OQIZO')
    const again = quiet(x, (y) => y.log.length > x.log.length)
    expect(again.log.at(-1)).toMatchObject({ who: 'tower', text: 'Archer, rappelez OQIZO.' })
    expect(again.faults.map((f) => f.kind)).toEqual(['late'])
    const heard = quiet(again, (y) => !y.onAir && y.openSinceT !== undefined)
    const said = speak(s, heard, heard.lineIndex, rightMessage(s, lineNow(s, heard)))
    expect(said.faults).toMatchObject([{ kind: 'late', saidLate: true }])
    // Not a third time.
    const never = quiet(heard, (y) => y.late)
    expect(never.faults).toHaveLength(1)
    expect(never.log.filter((l) => l.text === 'Archer, rappelez OQIZO.')).toHaveLength(2)
  })
  it('flies on to the end afterwards', () => {
    expect(flyLiveOn(s, after('rappelez OQIZO')).phase).toBe('finished')
  })
})
