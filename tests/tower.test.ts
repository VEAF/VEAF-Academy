import { describe, expect, it } from 'vitest'
import { compose, flyLiveOn, labels, lineNow, lineOver, rightMessage, SENTENCE_S, silentS, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { choicesOf } from '../src/exercise/route'
import { inCircuit, loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { inside } from '../src/sim/geo'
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

const departures = ['OQIZO', 'UMZEL', 'ZINDE'].flatMap((gate) => ['point', 'by'].map((says) => [gate, says] as const))
const arrivals = (['north', 'east', 'south', 'west'] as const).flatMap((from) => [false, true].flatMap((waits) => ['point', 'by'].map((says) => [from, waits, says] as const)))

describe('a departure with the tower', () => {
  it.each(departures)('leaves by %s, named by its %s, and asks to leave the frequency', (gate, says) => {
    const s = flight({ gate })
    const x = fly(s, says, undefined, ({ flight: f }) => {
      expect(warnings(f, s.world.performance)).toEqual([])
      if (inside(s.zone!.corners, f)) expect(f.altitudeFt).toBeLessThan(1510)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).at(-1)).toBe('to-exit')
    expect(x.log.at(-1)!.text).toBe('Je quitte la fréquence, Archer.')
    expect(inside(s.zone!.corners, x.flight)).toBe(false)
  })
})

describe('an arrival with the tower', () => {
  it.each(arrivals)('from the %s, waits: %s, named by its %s: gets to the parking', (from, waits, says) => {
    const s = flight({ start: 'arrival', from, waits })
    const x = fly(s, says, undefined, (now) => {
      expect(warnings(now.flight, s.world.performance)).toEqual([])
      const told = now.log.some((l) => l.who === 'tower' && /entrez vent arrière/.test(l.text))
      if (!told) expect(inside(s.zone!.corners, now.flight)).toBe(false)
      // « Vent arrière » is said on that leg.
      if (now.log.at(-1)?.text.startsWith('Kutaisi Tour, Archer, vent arrière')) expect(inCircuit(s, now.flight).out).toBeLessThan(s.spacingM + 1200)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).includes('wait-over-point')).toBe(waits)
  })
  it('stays out of the zone without an answer, then ends', () => {
    for (const from of ['north', 'east', 'south', 'west'] as const) {
      for (const silent of ['arrival', 'to-point']) {
        const s = flight({ start: 'arrival', from })
        const x = fly(s, 'point', silent, ({ flight: f }) => expect(inside(s.zone!.corners, f), `${from}, ${silent}`).toBe(false))
        expect(x.phase).toBe('stopped')
      }
    }
  })
})

describe('a pilot who takes their time', () => {
  const delays = Array.from({ length: 41 }, (_, i) => i)
  it.each((['north', 'south', 'west'] as const).flatMap((from) => [false, true].map((waits) => [from, waits] as const)))('from the %s, waits: %s: never enters the zone before the clearance', (from, waits) => {
    const s = flight({ start: 'arrival', from, waits })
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
    expect(x.log[0]!.text).toMatch(/^Kobuleti, Archer, un A-10 en arrivée, je rappelle au point d'entrée/)
    expect(x.log[1]!.text).toBe('Archer, Kobuleti Tour, bonjour, j\'écoute.')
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
  it('explains that the self-information is over', () => {
    const s = manned('south', false)
    expect(flyPerfectly(s).log.at(-1)!.text).toBe('Je roule parking, Archer.')
    const request = s.texts.steps.arrival!.radio![2]!
    expect(request.who === 'pilot' && request.wrong[0]!.why).toMatch(/l'auto-information est finie/)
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
    expect(flyPerfectly(flight({ gate })).log.at(-1)!.text).toBe('Je roule parking, Archer.')
  })
  it.each(['point', 'by'])('leaves the zone, and ends there: named by its %s', (says) => {
    const x = flyPerfectly(flight({ gate: 'OQIZO' }), undefined, says)
    expect(x.log.at(-1)!.text).toBe('Je quitte la fréquence, Archer.')
    expect(x.log.map((l) => l.text).join(' ')).not.toMatch(says === 'point' ? /par le nord/ : /OQIZO/)
  })
  it.each([[false], [true]])('flies an arrival, waits: %s', (waits) => {
    const x = flyPerfectly(flight({ start: 'arrival', from: 'north', waits }))
    expect(x.log.at(-1)!.text).toBe('Je roule parking, Archer.')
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
