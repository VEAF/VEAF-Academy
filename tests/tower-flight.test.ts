import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { lineAt } from '../src/exercise/direction'
import { compose, labels, lineNow, lineOver, rightMessage, script, SENTENCE_S, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession, type Message } from '../src/exercise/live'
import { circuitCorners } from '../src/exercise/reference'
import { inCircuit, initialFt, startState, wordsOf, type Flight, type Scenario } from '../src/exercise/scenario'
import { inside } from '../src/sim/geo'
import { warnings } from '../src/sim/flight'
import { flyWing } from '../src/exercise/wingmen'
import { flyCase, scenarioOf } from './fly'
import { whoDoes } from '../src/exercise/participants'

const flight = (runway: '07' | '25', x: Partial<Flight>, plane = 'a10c') => scenarioOf({ name: '', exercise: 'tour-de-piste', runway, flight: { start: 'arrival', ...x } }, plane)
const stepsOf = (s: Scenario, { route }: LiveSession) => route.map((x) => s.exercise.steps[x]!.id)
const said = (x: LiveSession) => x.log.map((l) => l.text)

/** Says everything right, but waits for `lateS` seconds before some messages, by step and by place of the message in it. */
function fly(s: Scenario, lateS: Record<string, number>, sayAt: (now: PilotLine) => Message | undefined = () => undefined): LiveSession {
  let x = startLive(s)
  let since: number | undefined
  let was = -1
  const done = new Set<string>()
  let waited: string | undefined
  while (x.phase === 'flying') {
    if (x.flight.t > 3000) throw new Error('This flight never ends')
    if (x.lineIndex !== was) {
      ;[since, was] = [undefined, x.lineIndex]
      if (waited) done.add(waited)
    }
    if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT !== undefined) {
      const route = wholeRouteOf(s, x)
      const all = script(s, route)
      const { stepIndex } = all[x.lineIndex]!
      const id = `${s.exercise.steps[route[stepIndex]!]!.id}:${all.slice(0, x.lineIndex + 1).filter((l) => l.stepIndex === stepIndex && l.who === 'pilot').length}`
      since ??= x.flight.t
      // Only the first time: after a circuit above the runway, the same message comes again.
      if (!done.has(id) && x.flight.t - since < (lateS[id] ?? 0)) {
        if (lateS[id] !== Infinity) waited = id
        x = tickLive(s, x)
        continue
      }
      x = speak(s, x, x.lineIndex, sayAt(lineNow(s, x)) ?? rightMessage(s, lineNow(s, x), x.intent))
    } else x = tickLive(s, x)
  }
  return x
}

describe('a flight comes for a break with the tower', () => {
  it.each([['07', 'north'], ['07', 'south'], ['25', 'west'], ['25', 'east']] as const)('runway %s, from the %s: gets to the parking', (runway, from) => {
    const s = flight(runway, { from, wingmen: 3 })
    let entered = false
    const x = flyCase(s, {}, (now) => {
      expect(warnings(now.flight, s.world.performance)).toEqual([])
      const here = inside(s.zone!.corners, now.flight)
      entered ||= here
      if (entered) expect(here).toBe(true)
      if (here) expect(now.flight.altitudeFt).toBeLessThan(1510)
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(stepsOf(s, x).at(-1)).toBe('taxi-back')
  })

  it('says the sentences that the VEAF has chosen', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    expect(flyCase(s).log.map((l) => `${l.flight ? '(flight) ' : ''}${l.text}`)).toMatchSnapshot()
  })

  it.each([['tour-de-piste', 0], ['tour-de-piste', 1], ['tour-de-piste', 3], ['tour-kobuleti', 0], ['tour-kobuleti', 1], ['tour-kobuleti', 3]] as const)('says once where it comes from, and may add the point or its direction: %s, %i wingmen', (exercise, wingmen) => {
    const s = scenarioOf({ name: '', exercise, runway: '07', flight: { start: 'arrival', from: 'south', wingmen } }, 'a10c')
    const step = s.texts.steps[wingmen ? 'lead-arrival' : 'arrival']!
    const raw = step.radio!.filter((x) => x.who === 'pilot')[1] as PilotLine
    const line = lineAt(s, raw, startState(s))
    const wish = wingmen ? 'pour un break' : 'pour un atterrissage'
    const usual = rightMessage(s, line)
    expect(usual.text).toMatch(new RegExp(`(?:au|à l').* pieds, ${wish}\\.$`))
    const parts = wordsOf(line, usual.intent).map(s.interpolate)
    for (const more of ['par {gateThe}', 'par {gateBy}'].map(s.interpolate)) {
      expect(labels(s, line)).toContain(more)
      const long = compose(s, line, [...parts, more])
      expect(long.problems, more).toBeUndefined()
      expect(long.advice, more).toBeUndefined()
      const chosen = sentences(s, line).find((x) => x.text.endsWith(`${wish} ${more}.`))!
      expect(chosen, more).not.toHaveProperty('problems')
      expect(chosen.intent, more).toBe(usual.intent)
    }
    // Whatever they say, the tower gives the point of the flight.
    expect(flyCase(s).log.filter((x) => x.who === 'tower').map((x) => x.text).join(' ')).toContain(s.interpolate(wingmen ? 'rappelez {gateAt}.' : 'rappelez {joinAt}.'))
  })

  it.each(['{gateThe}', '{gateBy}'])('answers once to who asks for a break by %s, and for the break only', (way) => {
    const s = flight('25', { from: 'east', wingmen: 1 })
    const x = fly(s, {}, (now) => sentences(s, now).find((y) => !y.problems && y.text.endsWith(s.interpolate(`pour un break par ${way}.`))))
    expect(said(x).filter((y) => y.includes(s.interpolate(`pour un break par ${way}`)))).toHaveLength(1)
    expect(x.log.filter((y) => y.who === 'tower' && y.text.includes('piste en service') && y.text.startsWith('Archer')).map((y) => y.text)).toEqual([expect.stringMatching(/rappelez OQIZO\.$/)])
    expect([x.phase, x.faults]).toEqual(['finished', []])
  })

  it('calls the initial point 4 NM before the threshold', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    let along: number | undefined
    flyCase(s, {}, (x) => { if (stepsOf(s, x).at(-1) === 'tower-initial-call') along ??= inCircuit(s, x.flight).along })
    expect(along! / 1852).toBeCloseTo(-4, 1)
  })
})

describe('a flight takes off with the tower', () => {
  it.each([['a10c', 3, false], ['f14', 1, true], ['f16c', 3, false], ['fa18c', 1, false], ['f15e', 1, true], ['m2000c', 3, false]] as const)('%s, %i wingmen, together: %s', (plane, wingmen, together) => {
    const s = flight('07', { start: 'parking', gate: 'OQIZO', wingmen, together }, plane)
    const x = flyCase(s, {}, (now) => {
      for (const { flight: f } of [now, ...now.wing]) {
        expect(warnings(f, s.world.performance)).toEqual([])
        // A climb that ends goes 50 ft above, as for a pilot alone; a wingman that joins up, 100 ft.
        expect(f.altitudeFt).toBeLessThan(f === now.flight ? 1560 : 1610)
      }
    })
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    const last = wingmen + 1
    const words = said(x)
    const order = ["Archer, alignez-vous et attendez piste 07.", "On s'aligne et on attend piste 07, Archer.", `${last}, aligné.`, 'Kutaisi, Archer, prêt au départ.', 'Archer, piste 07, autorisé décollage, vent 090 degrés 10 nœuds.', 'Piste 07, on décolle, Archer.', `${last}, airborne.`, 'Kutaisi, Archer, airborne.', 'Archer, rappelez OQIZO.']
    expect(words.filter((t) => order.includes(t))).toEqual(order)
  })
  it.each([['lead-holding-point:1', 'lead-line-up'], ['lead-ready:1', 'lead-take-off']])('stops without a clearance: %s is never said', (id, step) => {
    const s = flight('07', { start: 'parking', gate: 'OQIZO', wingmen: 3 })
    const x = fly(s, { [id]: Infinity })
    expect(x.phase).toBe('stopped')
    expect(stepsOf(s, x)).not.toContain(step)
    // Nobody has moved.
    for (const { flight: f } of [x, ...x.wing]) expect(f).toMatchObject({ onGround: true, speedKt: 0 })
  })
})

describe('two aircraft may land without a break', () => {
  it.each(['a10c', 'f14', 'f15e', 'f16c', 'fa18c', 'm2000c'])('%s: in the circuit of a pilot alone, then together on the runway', (plane) => {
    const s = flight('07', { from: 'north', wingmen: 1 }, plane)
    const x = flyCase(s, { 'lead-arrival': 'land' }, (now) => {
      for (const { flight: f } of [now, ...now.wing]) expect(warnings(f, s.world.performance)).toEqual([])
    })
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(stepsOf(s, x)).toEqual(['lead-arrival', 'to-point', 'join-downwind', 'enter-downwind', 'abeam', 'base', 'final', 'pair-landing', 'pair-out', 'tower-runway-clear', 'taxi-back'])
    const words = said(x)
    expect(words).toContain('Kutaisi, Archer, OQIZO.')
    expect(words).toContain('Piste 07, on atterrit, Archer.')
    // The leader talks for both.
    expect(words.filter((t) => t.includes('Archer 2') || t.includes('sorti'))).toEqual([])
    expect(words.at(-6)).toBe('Kutaisi, Archer, piste dégagée.')
  })
  it('is wrong for four', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const line = s.texts.steps['lead-arrival']!.radio!.flatMap((x) => (x.who === 'pilot' ? x.elements : [])).find((x) => 'choices' in x)!
    expect('choices' in line && line.choices.map((c) => c.intent)).toEqual(['break'])
  })
})

describe('at Kobuleti with a controller', () => {
  const kobuleti = (runway: '07' | '25', x: Partial<Flight>, plane = 'a10c') => scenarioOf({ name: '', exercise: 'tour-kobuleti', runway, flight: { start: 'arrival', ...x } }, plane)
  it.each([['a10c', '07', 'south', 3], ['f14', '25', 'north', 3], ['f16c', '07', 'west', 1], ['fa18c', '25', 'east', 3], ['f15e', '07', 'north', 3], ['m2000c', '07', 'west', 3]] as const)('%s, runway %s from the %s, %i wingmen: a break', (plane, runway, from, wingmen) => {
    const s = kobuleti(runway, { from, wingmen }, plane)
    const x = flyCase(s, {}, (now) => expect(warnings(now.flight, s.world.performance)).toEqual([]))
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(said(x)[0]).toBe('Kobuleti, Archer, bonjour.')
    expect(said(x)[1]).toBe("Archer, Kobuleti, bonjour, j'écoute.")
    expect(stepsOf(s, x)).toContain('tower-break')
    expect(stepsOf(s, x)).not.toContain('tower-circuit-again')
  })
  it.each(['a10c', 'fa18c'])('%s: a circuit above the runway when the exchange is not over at the break', (plane) => {
    const s = kobuleti('07', { from: 'south', wingmen: 3 }, plane)
    const x = fly(s, { 'tower-initial-call:1': 90 })
    expect(x.phase).toBe('finished')
    expect(stepsOf(s, x).filter((i) => i === 'tower-circuit-again')).toHaveLength(1)
  })
  it('two aircraft may land without a break', () => {
    const x = flyCase(kobuleti('07', { from: 'west', wingmen: 1 }), { 'lead-arrival': 'land' })
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(said(x)).toContain('Piste 07, on atterrit, Archer.')
  })
})

describe('the tower makes the flight wait', () => {
  it.each([['07', 'south'], ['25', 'west'], ['25', 'east']] as const)('runway %s, from the %s: turns out of the zone, then goes in for good', (runway, from) => {
    const s = flight(runway, { from, wingmen: 3, waits: true })
    let entered = false
    const x = flyCase(s, {}, (now) => {
      const cleared = said(now).some((t) => t.startsWith(`Archer, rappelez initial piste ${runway}`))
      const here = inside(s.zone!.corners, now.flight)
      if (!cleared) for (const { flight: f } of [now, ...now.wing]) expect(inside(s.zone!.corners, f)).toBe(false)
      entered ||= here
      if (entered) expect(here).toBe(true)
    })
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(stepsOf(s, x).slice(0, 4)).toEqual(['lead-arrival', 'lead-to-point-wait', 'lead-wait-over-point', 'tower-initial'])
  })
  it('sends it around once when the place is taken at the initial point', () => {
    const s = flight('07', { from: 'north', wingmen: 1, taken: true })
    const x = flyCase(s, {})
    expect(x).toMatchObject({ phase: 'finished', faults: [] })
    expect(stepsOf(s, x).slice(2, 7)).toEqual(['tower-initial-taken', 'tower-taken-call', 'tower-taken-again', 'tower-initial-call', 'tower-break'])
    // The other aircraft talks in between.
    const ours = said(x).filter((text) => !text.includes(whoDoes(s, 'lands')!.callsign.short))
    const from = ours.indexOf('Archer, circuit blanc, rappelez initial piste 07.')
    expect(ours.slice(from, from + 4)).toEqual([
      'Archer, circuit blanc, rappelez initial piste 07.', 'Circuit blanc, on rappelle initial piste 07, Archer.',
      'Kutaisi, Archer, initial piste 07.', 'Archer, numéro 1, autorisé break main gauche, rappelez dernier virage.',
    ])
  })
  it('never does both, and never sends a pilot alone around', () => {
    expect(flight('07', { from: 'north', wingmen: 1, taken: true, waits: true }).sequence).not.toBe('around')
    expect(flight('07', { from: 'north', taken: true }).sequence).not.toBe('around')
  })
})

describe('a wingman that goes around', () => {
  it('says it itself, then gets its own clearance, and nobody asks the leader for anything', () => {
    const s = flight('07', { from: 'north', wingmen: 1 })
    let x = startLive(s)
    let blocked = false
    while (x.phase === 'flying' && x.flight.t < 3000) {
      const w = x.wing[0]!
      // Somebody still stands where it lands: that never happens by itself.
      if (!blocked && w.phase === 'final' && x.flight.onGround) {
        blocked = true
        const { y, x: east } = s.world.runway
        const rad = (s.world.runway.deg * Math.PI) / 180
        const stands = { ...x.flight, x: east + 500 * Math.sin(rad), y: y + 500 * Math.cos(rad), speedKt: 0 }
        let wing = x.wing
        const said = []
        for (let i = 0; i < 1200 && wing[0]!.phase === 'final'; i++) {
          const next = flyWing(s, wing, { flight: stands, orders: x.orders })
          wing = next.wing
          said.push(...next.says)
        }
        x = { ...x, wing, owed: [...x.owed, ...said] }
      }
      if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      else if (x.openSinceT !== undefined) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), x.intent))
      else x = tickLive(s, x)
    }
    const texts = said(x)
    const from = texts.indexOf('Archer 2, remise de gaz.')
    expect(from).toBeGreaterThan(0)
    expect(texts.slice(from).filter((t) => t.includes('Archer 2'))).toEqual([
      'Archer 2, remise de gaz.',
      'Kutaisi, Archer 2, vent arrière main gauche piste 07.', 'Archer 2, numéro 1, rappelez base main gauche piste 07.', 'Numéro 1, je rappelle base main gauche piste 07, Archer 2.',
      'Kutaisi, Archer 2, base main gauche piste 07.', 'Archer 2, rappelez finale piste 07.', 'Je rappelle finale piste 07, Archer 2.',
      'Kutaisi, Archer 2, finale piste 07.', 'Archer 2, piste 07, autorisé atterrissage, vent 090 degrés 10 nœuds.', "Piste 07, j'atterris, Archer 2.",
    ])
    expect(texts).toContain('2, sorti.')
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(texts.at(-6)).toBe('Kutaisi, Archer, piste dégagée.')
  })
})

describe('without an answer from the tower', () => {
  it.each(['a10c', 'f14', 'f15e', 'f16c', 'fa18c', 'm2000c'])('%s: no break, a circuit above the runway, then the initial point again', (plane) => {
    const s = flight('07', { from: 'north', wingmen: 3 }, plane)
    const x = fly(s, { 'tower-initial-call:1': 90 })
    const steps = stepsOf(s, x)
    expect(x.phase).toBe('finished')
    expect(steps.filter((i) => i === 'tower-circuit-again')).toHaveLength(1)
    expect(steps.filter((i) => i === 'tower-initial-call')).toHaveLength(2)
    expect(steps.filter((i) => i === 'tower-break')).toHaveLength(1)
    expect(said(x)).toContain('Archer, circuit blanc, rappelez initial piste 07.')
    expect(said(x)).toContain('Circuit blanc, on rappelle initial piste 07, Archer.')
  })

  it('stops the second time', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-initial-call:1': Infinity })
    expect(x.phase).toBe('stopped')
    expect(stepsOf(s, x).filter((i) => i === 'tower-initial-call')).toHaveLength(2)
  })

  it('stops at 200 ft without a clearance to land', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-last-turn:1': 900 })
    expect(x.phase).toBe('stopped')
    expect(x.flight.altitudeFt - s.airfield.elevationFt.value).toBeLessThan(260)
    expect(x.flight.onGround).toBe(false)
  })
})

describe('the wingmen on the frequency of the tower', () => {
  it('keep quiet until the leader has read back', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const x = fly(s, { 'tower-last-turn:1': 26 })
    const call = x.log.findIndex((l) => l.who === 'pilot' && l.text.endsWith('dernier virage.') && l.text.startsWith('Kutaisi'))
    expect(x.log.slice(call, call + 3).map((l) => l.who)).toEqual(['pilot', 'tower', 'pilot'])
    expect(said(x).some((t) => /^Archer 2, (dernier virage|finale)\.$/.test(t))).toBe(true)
  })

  it('say that they are on the final when their last turn is over', () => {
    const s = flight('07', { from: 'north', wingmen: 3 })
    const texts = said(fly(s, { 'tower-last-turn:1': 44, 'tower-last-turn:2': 26 }))
    expect(texts).toContain('Archer 2, finale.')
    expect(texts).not.toContain('Archer 2, dernier virage.')
  })
})

describe('the circuit above the runway', () => {
  const every = ['a10c', 'f14', 'f15e', 'f16c', 'fa18c', 'm2000c'].flatMap((plane) => (['tour-de-piste', 'tour-kobuleti'] as const).flatMap((exercise) => (['07', '25'] as const).map((runway) => [plane, exercise, runway] as const)))
  it.each(every)('%s, %s, runway %s: above the legs of the circuit, in the control zone', (plane, exercise, runway) => {
    const s = scenarioOf({ name: '', exercise, runway, flight: { start: 'arrival', from: 'south', wingmen: 3, taken: true }, wind: { kt: 15, off: 40 } }, plane)
    const [upwind, , base] = circuitCorners(s).map((p) => inCircuit(s, p).along) as [number, number, number, number]
    const flown: { along: number; out: number }[] = []
    flyCase(s, {}, (x) => {
      if (stepsOf(s, x).at(-1) !== 'tower-taken-again') return
      expect(Math.abs(x.flight.altitudeFt - initialFt(s))).toBeLessThan(30)
      for (const { flight: f } of [x, ...x.wing]) expect(inside(s.zone!.corners, f)).toBe(true)
      flown.push(inCircuit(s, x.flight))
    })
    // The crosswind leg, then the whole downwind leg, and past the base leg.
    expect(Math.abs(Math.max(...flown.map((p) => p.along)) - upwind)).toBeLessThan(250)
    const downwind = flown.filter((p) => p.out > s.spacingM / 2 && p.along < upwind - 2000 && p.along > base + 2000)
    expect(downwind.length).toBeGreaterThan(20)
    for (const p of downwind) expect(Math.abs(p.out - s.spacingM)).toBeLessThan(250)
  })
})
