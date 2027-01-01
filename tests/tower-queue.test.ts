import { describe, expect, it } from 'vitest'
import { allSpokenLines } from '../src/audio/lines'
import { onAxis } from '../src/sim/geo'
import { compose, flyLiveOn, sentences, startLive } from '../src/exercise/live'
import { landingLine } from '../src/exercise/queue'
import { flyOn } from '../src/exercise/reference'
import { everyFlight, loadScenario, newFlight, type Flight, type Scenario } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { othersAt, type Detour } from '../src/exercise/traffic'
import type { FlightState } from '../src/sim/flight'

const planes = ['a10c', 'f16c', 'fa18c', 'f14', 'f15e', 'm2000c'] as const
const both = ['tour-de-piste', 'tour-kobuleti'] as const
const numbers = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const who = (short: string) => ({ short, spoken: short })
const flight = (id: string, x: Partial<Flight>) => loadScenario(id, undefined, { start: 'arrival', weatherKnown: true, others: [], ...x })
type Now = { flight: FlightState; detours: readonly Detour[] }

/** Flies it without a mistake, one way or the other. What the tower tells the pilot, and how close two aircraft come. */
function fly(s: Scenario, live: boolean) {
  let closest = Infinity
  let offGround: number | undefined
  let touches: number | undefined
  const see = (now: Now) => {
    const others = othersAt(s, now.flight.t, now.detours).map((x) => ({ callsign: x.callsign, flight: x.flight }))
    if (others.some((x) => s.others.find((o) => o.callsign.short === x.callsign)?.plan.does === 'departs' && !x.flight.onGround)) offGround ??= now.flight.t
    if (now.flight.onGround) touches ??= now.flight.t
    const all = [now.flight, ...others.map((x) => x.flight)]
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y, (a.altitudeFt - b.altitudeFt) * 0.3048))
  }
  const end = live ? flyLiveOn(s, startLive(s), see) : flyOn(s, startSession(s), see)
  const me = s.callsign.short
  return { end, closest, offGround, touches, told: end.log.filter((x) => x.who === 'tower' && x.text.startsWith(`${me},`)).map((x) => x.text), said: end.log.filter((x) => x.who === 'pilot').map((x) => x.text) }
}

/** Whole flights of every aircraft: nearly two minutes on a slow machine, and sometimes more than the usual limit. */
const SLOW = { timeout: 420_000 }

describe('who uses the runway before the pilot', SLOW, () => {
  it.each(both.flatMap((id) => planes.map((aircraft, i) => ({ id, aircraft, i }))))('$id, $aircraft: every flight ends without a mistake', ({ id, aircraft, i }) => {
    let queued = 0
    for (let seed = i + 1; queued < 5; seed += planes.length) {
      const s = newFlight(id, numbers(seed), { start: seed % 4 ? 'arrival' : 'parking', from: 'any', traffic: 'any', aircraft })
      if (!s.queued) continue
      queued++
      for (const live of [false, true]) {
        const { end, closest } = fly(s, live)
        expect([end.phase, 'faults' in end ? end.faults : []], `${seed} ${live}`).toEqual(['finished', []])
        // The closest of all: one behind the other, at the holding point.
        expect(closest, `${seed} ${live}`).toBeGreaterThan(45)
      }
    }
  }, 120_000)

  it.each([false, true])('holds for the one that takes off, live: %s', (live) => {
    for (const id of both) {
      const s = flight(id, { start: 'parking', queue: { departs: { callsign: who('Condor'), aircraft: 'fa18c' } } })
      const { told, said } = fly(s, live)
      expect(told).toContain('Archer, maintenez avant point d\'attente, numéro 2 au départ.')
      expect(said).toContain('Je maintiens avant point d\'attente, numéro 2 au départ, Archer.')
    }
  })

  it.each([false, true])('continues the approach while somebody takes off, and is cleared before the threshold, live: %s', (live) => {
    for (const id of both) for (const aircraft of planes) {
      const s = flight(id, { from: 'north', aircraft, queue: { departs: { callsign: who('Condor'), aircraft: 'f16c' } } })
      const { end, told, said, offGround, touches } = fly(s, live)
      expect(end.log.find((x) => x.text.startsWith('Condor, alignez-vous'))!.who).toBe('tower')
      expect(told).toContain('Archer, continuez approche, F-16 au départ.')
      expect(said).toContain('Je continue l\'approche, Archer.')
      expect(told.some((x) => x.includes('autorisé atterrissage'))).toBe(true)
      expect(touches! - offGround!).toBeGreaterThan(20)
    }
  }, 120_000)

  it('is number 3 behind two that land, on the same runway, whatever the way in', () => {
    for (const id of both) for (const s of everyFlight(id).filter((x) => x.aircraft.id === 'f16c' && x.others.some((o) => o.plan.does === 'leads'))) {
      const leader = s.others.find((o) => o.plan.does === 'leads')!
      expect(leader.flies!.world.runway.deg, `${id} ${s.from}`).toBe(s.world.runway.deg)
      expect(leader.flies!.gate!.name).not.toBe(s.gate!.name)
      const { told, said } = fly(s, true)
      expect(told.some((x) => /numéro 3, suivez/.test(x)), `${id} ${s.from}`).toBe(true)
      expect(said.some((x) => x.startsWith('Numéro 3, je rappelle base'))).toBe(true)
    }
  }, 120_000)

  it('says that the runway is being left only while it is', () => {
    const s = flight('tour-de-piste', { from: 'south', aircraft: 'fa18c', waits: true, first: 'Ninja', queue: { close: true } })
    const { end } = fly(s, true)
    const t = end.log.find((x) => x.text.startsWith('Archer, continuez approche'))!
    expect(t.text).toMatch(/dégageant la piste\.$/)
    const ninja = othersAt(s, t.t, end.detours).find((x) => x.callsign === 'Ninja')!
    expect(ninja.flight.onGround).toBe(true)
    expect(onAxis(s.world.runway, ninja.flight).along).toBeGreaterThan(0)
  })

  it('refuses the traps, and takes « mon approche » and a message without the number', () => {
    const steps = loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [] })
    const all = flight('tour-de-piste', { start: 'parking', queue: { departs: { callsign: who('Condor'), aircraft: 'f16c' } } })
    const answers = (id: string, text: string) => all.texts.steps[id]!.radio!.filter((x) => x.who === 'pilot').flatMap((x) => sentences(all, x)).find((x) => x.text === text)
    expect(steps.queued).toBeUndefined()
    for (const good of ['Je continue l\'approche, Archer.', 'Je continue mon approche, Archer.']) expect(answers('final-continue', good)?.problems, good).toBeUndefined()
    expect(answers('final-continue', 'Je continue mon approche, Archer.')).toBeDefined()
    expect(answers('final-continue', 'Je remets les gaz, Archer.')!.problems).toBeDefined()
    const line = all.texts.steps['holding-point-second']!.radio!.filter((x) => x.who === 'pilot').at(-1)!
    expect(compose(all, line, ['Je maintiens avant point d\'attente', 'Archer']).problems).toBeUndefined()
    expect(compose(all, line, ['Je m\'aligne', 'numéro 2 au départ', 'Archer']).problems).toBeDefined()
    expect(compose(all, line, ['numéro 2 au départ', 'Archer']).problems).toBeDefined()
    expect(answers('holding-point-second', 'Je m\'aligne, numéro 2 au départ, Archer.')!.problems).toBeDefined()
  })

  it('is drawn for a pilot alone, at Kutaisi and Kobuleti, and never when nobody else is asked for', () => {
    const drawn = (id: string, traffic: 'any' | 'none', wingmen?: 1 | 3) => Array.from({ length: 300 }, (_, i) => newFlight(id, numbers(i + 1), { start: 'arrival', from: 'any', traffic, wingmen }))
    for (const id of both) {
      const flights = drawn(id, 'any')
      const does = (what: string) => flights.filter((s) => s.others.some((o) => o.plan.does === what))
      const [departs, first, leads] = [does('departs'), does('lands'), does('leads')]
      expect(departs.filter((s) => first.includes(s))).toEqual([])
      expect(departs.length / (300 - first.length)).toBeCloseTo(0.3, 0)
      expect(leads.length / first.length).toBeGreaterThan(0.25)
      expect(leads.length / first.length).toBeLessThan(0.55)
      for (const s of [...drawn(id, 'none'), ...drawn(id, 'any', 1)]) expect(s.queued).toBeUndefined()
    }
    for (const id of ['tour-batumi-deux-sens', 'tour-krasnodar']) for (const s of drawn(id, 'any')) expect(s.queued).toBeUndefined()
  })

  it('counts the leader only until it is down', () => {
    const s = flight('tour-de-piste', { from: 'north', waits: true, first: 'Ninja', queue: { leads: { callsign: who('Condor'), aircraft: 'f14', from: 'south' } } })
    const lines: string[] = []
    flyLiveOn(s, startLive(s), (x) => {
      const line = landingLine(s, x.flight, x.detours).map((y) => y.callsign).join()
      if (line !== lines.at(-1)) lines.push(line)
    })
    expect(lines.indexOf('Ninja,Archer')).toBeGreaterThan(lines.indexOf('Condor,Ninja,Archer'))
    expect(lines).toContain('Condor,Ninja,Archer')
  })

  it('has every sentence in the list to be spoken', () => {
    const spoken = both.flatMap((id) => everyFlight(id)).filter((s) => s.queued && s.aircraft.id === 'f16c').flatMap(allSpokenLines).map((x) => x.spoken)
    for (const x of ['Numéro 3, suivez un F seize, rappelez base main gauche', 'Maintenez avant point d\'attente', 'Continuez approche, F seize au départ.', 'Continuez approche, F seize dégageant la piste.', 'Je continue l\'approche.']) expect(spoken.some((y) => y.startsWith(x)), x).toBe(true)
    // Nobody is number 3 elsewhere: no sound is made for it.
    const elsewhere = ['tour-batumi-deux-sens', 'tour-krasnodar'].flatMap((id) => everyFlight(id)).flatMap(allSpokenLines).map((x) => x.spoken)
    expect(elsewhere.filter((x) => x.startsWith('Numéro 3'))).toEqual([])
  })
})
