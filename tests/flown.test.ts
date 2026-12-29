import { describe, expect, it } from 'vitest'
import { allWho, whoDoes } from '../src/exercise/participants'
import { flyOn } from '../src/exercise/reference'
import { loadScenario, newFlight, theirsOf, type Beside, type Flight, type Scenario } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { othersAt, type Detour } from '../src/exercise/traffic'
import { drawnFor, scenarioOf } from '../src/journal/format'
import { onAxis } from '../src/sim/geo'
import type { FlightState } from '../src/sim/flight'
import { flyCase } from './fly'

const numbers = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const load = (id: string, x: Partial<Flight>) => loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...x })
type Seen = { flight: FlightState; wing: readonly { flight: FlightState }[]; detours: readonly Detour[] }
/** Metres between the closest two, at less than 500 ft from each other and not both on the ground. */
function closest(s: Scenario, fly: (see: (x: Seen) => void) => void): number {
  let m = Infinity
  fly(({ flight, wing, detours }) => {
    const others = othersAt(s, flight.t, detours).map((x) => x.flight)
    const mine = [flight, ...wing.map((x) => x.flight)]
    for (const a of others) for (const b of [...mine, ...others.filter((x) => x !== a)]) {
      if (!(a.onGround || b.onGround) && Math.abs(a.altitudeFt - b.altitudeFt) < 500) m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y))
    }
  })
  return m
}
const byStep = (s: Scenario, see?: (x: Seen) => void) => flyOn(s, startSession(s), see)
const wind = { fromDeg: 120, kt: 4 }
const types = ['a10c', 'fa18c', 'f14'] as const

describe('at Batumi, who lands first comes from out of the zone', () => {
  const behind = (x: Partial<Flight> = {}) => load('tour-batumi', { gate: 'South', first: 'Ninja', firstFrom: 'south', wind, ...x })

  it('lands on the runway of the landings, towards the pilot', () => {
    const s = behind()
    expect([s.runway, theirsOf(s, 'Ninja').runway]).toEqual(['31', '13'])
  })

  it.each([0, 1, 3] as const)('never says to line up behind it: the tower waits for a clear runway, %i wingmen', (wingmen) => {
    for (const aircraft of types) for (const end of [byStep(behind({ aircraft, wingmen })), flyCase(behind({ aircraft, wingmen }))]) {
      expect(end.phase).toBe('finished')
      expect(end.log.some((x) => x.who === 'tower' && x.text.includes('derrière'))).toBe(false)
      const hold = end.log.find((x) => x.who === 'tower' && x.text.includes('maintenez avant point'))!
      const lined = end.log.find((x) => x.who === 'tower' && x.text.includes('alignez-vous'))!
      expect(lined.t).toBeGreaterThan(hold.t)
      const s = behind({ aircraft, wingmen })
      const it = othersAt(s, lined.t, end.detours).find((x) => x.callsign === 'Ninja')!
      expect(it.flight.onGround).toBe(true)
      expect(Math.abs(onAxis(s.world.runway, it.flight).right)).toBeGreaterThan(s.airfield.runway.value.widthM / 2)
    }
  })

  it('is on its way from the first second, and keeps its distance from an arrival', () => {
    for (const aircraft of types) for (const from of ['north', 'west'] as const) {
      const s = load('tour-batumi', { start: 'arrival', from, waits: true, first: 'Ninja', firstFrom: 'south', aircraft, wind })
      expect(startSession(s).detours[0]!.t).toBeLessThan(0)
      expect(closest(s, (see) => byStep(s, see))).toBeGreaterThan(900)
      expect(closest(s, (see) => flyCase(s, {}, see))).toBeGreaterThan(900)
    }
  }, 30_000)
})

describe('at Krasnodar, somebody may fly on the runway beside', () => {
  const condor = (x: Partial<Beside>): Beside => ({ callsign: { short: 'Condor', spoken: 'Condor' }, t: -60, aircraft: 'f14', ...x })
  const southWest = { fromDeg: 230, kt: 8 }
  const ways: [string, Partial<Flight>][] = [
    ['lands on the left one while the pilot takes off', { beside: condor({ from: 'west' }) }],
    ['lands on the right one while the pilot lands on the left one', { start: 'arrival', from: 'west', beside: condor({ from: 'south' }) }],
    ['takes off from the right one while the pilot lands on the left one', { start: 'arrival', from: 'west', beside: condor({}) }],
    ['lands on the left one while the pilot lands on the right one', { start: 'arrival', from: 'south', beside: condor({ from: 'north' }) }],
    ['takes off from the 23 left while the pilot lands on the 23 right', { start: 'arrival', from: 'north', wind: southWest, beside: condor({}) }],
    ['lands on the 23 right while the pilot lands on the 23 left', { start: 'arrival', from: 'east', wind: southWest, beside: condor({ from: 'west' }) }],
    ['lands on the 23 right while the pilot takes off', { wind: southWest, beside: condor({ from: 'north' }) }],
  ]
  const said = (log: readonly { text: string }[], name: string) => log.map((x) => x.text).filter((x) => x.includes(name))

  it.each(ways)('%s', (_, flight) => {
    for (const aircraft of types) {
      const s = load('tour-krasnodar', { aircraft, ...flight })
      const alone = load('tour-krasnodar', { aircraft, ...flight, beside: undefined })
      expect(theirsOf(s, 'Condor').runway).toBe(s.parallel!.runway)
      const [end, live] = [byStep(s), flyCase(s)]
      expect([end.phase, live.phase, live.faults]).toEqual(['finished', 'finished', []])
      expect(closest(s, (see) => byStep(s, see))).toBeGreaterThan(1500)
      // It changes nothing for the pilot: same number, same clearances.
      expect(said(end.log, 'Archer')).toEqual(said(byStep(alone).log, 'Archer'))
      for (const { log } of [end, live]) {
        const his = said(log, 'Condor')
        expect(his.length).toBeGreaterThan(3)
        expect(new Set(his).size).toBe(his.length)
        expect(his.join()).not.toContain(s.runway)
      }
    }
  })

  it('leaves the zone after a take-off, and is gone', () => {
    const s = load('tour-krasnodar', { start: 'arrival', from: 'west', beside: condor({}) })
    const { detours } = startSession(s)
    expect(othersAt(s, 0, detours)).toHaveLength(1)
    expect(othersAt(s, 900, detours)).toHaveLength(0)
  })

  it('is drawn on the other runway only, never in the name of somebody else, and the journal keeps it', () => {
    let some = 0
    for (let seed = 1; seed <= 120; seed++) {
      const wishes = { start: seed % 2 ? 'arrival' : 'parking', from: 'any', traffic: 'any' } as const
      const s = newFlight('tour-krasnodar', numbers(seed), wishes)
      expect(whoDoes(newFlight('tour-krasnodar', numbers(seed), { ...wishes, traffic: 'none' }), 'beside')).toBeUndefined()
      const it = whoDoes(s, 'beside')
      if (!it) continue
      some++
      expect(it.plan.t).toBeLessThan(0)
      expect(theirsOf(s, it.callsign.short).runway).toBe(s.parallel!.runway)
      const names = [s.callsign.short, ...s.others.map((x) => x.callsign.short)]
      expect(new Set(names).size).toBe(names.length)
      const again = scenarioOf({ mode: 'steps', ...drawnFor(s) })
      expect(allWho(again, 'beside').map(({ callsign, plan, aircraft }) => ({ callsign, plan, aircraft }))).toEqual([{ callsign: it.callsign, plan: it.plan, aircraft: it.aircraft }])
    }
    expect(some).toBeGreaterThan(15)
    expect(some).toBeLessThan(60)
  })
})
