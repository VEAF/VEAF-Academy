import { describe, expect, it } from 'vitest'
import { fromField } from '../src/exercise/arrival'
import { flyLiveOn, startLive } from '../src/exercise/live'
import * as engine from '../src/exercise/helicopter'
import { callsignOf, helicopterNames, inCircuit, loadScenario, newFlight, places, runwayDirections, type Flight, type Helicopter, type Scenario } from '../src/exercise/scenario'
import { lappingAt, othersAt } from '../src/exercise/traffic'
import { allWho, whoDoes } from '../src/exercise/participants'

const ID = 'auto-information'
const helicopterAt = (s: Scenario, t: number) => engine.helicopterAt(s, whoDoes(s, 'toParking')!.plan, t)
const helicopterCalls = (s: Scenario) => engine.helicopterCalls(s, whoDoes(s, 'toParking')!)
const blade = callsignOf({ name: 'Blade' }, helicopterNames)
const bengal: Flight['others'] = [{ callsign: { short: 'Bengal', spoken: 'Bengal' }, before: { call: 0, s: 15 } }]
function flight(runway: string, helicopter: Partial<Helicopter> = {}, more: Partial<Flight> = {}) {
  const { deg } = runwayDirections(loadScenario(ID).airfield).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  return loadScenario(ID, conditions, { start: 'parking', weatherKnown: true, others: [], helicopter: { callsign: blade, t: 10, offDeg: 0, ...helicopter }, ...more })
}
const offs = [-40, -20, 0, 20, 40]

describe('the helicopter', () => {
  it.each(['07', '25'])('comes to the parking low and slow, on the side of the apron, runway %s', (runway) => {
    for (const offDeg of offs) {
      const s = flight(runway, { offDeg })
      const { parkingM } = s.exercise.ground!.value
      // There from the first second, further away, and silent.
      expect(fromField(s, helicopterAt(s, 0)).m).toBeGreaterThan(fromField(s, helicopterAt(s, 10)).m)
      let before = helicopterAt(s, 10)
      for (let t = 11; t < 400; t++) {
        const f = helicopterAt(s, t)
        // Never over the runway, nor over the place of the pilot.
        expect(inCircuit(s, f).out * s.circuitSign * s.apronSign).toBeGreaterThan(parkingM + 100)
        expect(f.altitudeFt - s.world.elevationFt).toBeLessThanOrEqual(300)
        expect(f.speedKt).toBeLessThanOrEqual(90)
        expect(Math.hypot(f.x - before.x, f.y - before.y)).toBeLessThan(47)
        before = f
      }
      expect(before).toMatchObject({ onGround: true, speedKt: 0 })
      const { parking } = places(s)
      expect(Math.hypot(before.x - parking.x, before.y - parking.y)).toBeLessThan(500)
      // It stays there.
      expect(helicopterAt(s, 2000)).toMatchObject({ x: before.x, y: before.y, onGround: true })
    }
  })

  it('says where it comes from, then that it is parked', () => {
    // The apron of Kobuleti is on the south side.
    expect(helicopterCalls(flight('07')).map((x) => x.text)).toEqual(['Kobuleti, Blade, un Huey au sud, arrivée directe parking.', 'Kobuleti, Blade, posé parking.'])
    const all = offs.map((offDeg) => helicopterCalls(flight('07', { offDeg }))[0]!.text)
    expect(new Set(all).size).toBeGreaterThan(1)
  })

  it('has no place in the circuit, and changes no message of the pilot', () => {
    const s = flight('07', {}, { others: bengal })
    const words = (x: typeof s) => flyLiveOn(x, startLive(x)).log.filter((l) => l.callsign !== 'Blade').map((l) => l.text)
    expect(othersAt(s, 60).map((x) => x.callsign)).toEqual(['Bengal', 'Blade'])
    expect(lappingAt(s, 60).map((x) => x.callsign)).toEqual(['Bengal'])
    expect(words(s)).toEqual(words({ ...s, others: allWho(s, 'laps') }))
  })

  it.each(['07', '25'])('stays away from the pilot and from the others, runway %s', (runway) => {
    for (const start of ['parking', 'arrival'] as const) for (const offDeg of [-40, 0, 40]) for (const t of [5, 180, 360]) {
      const s = flight(runway, { offDeg, t }, { others: bengal, start, from: 'south' })
      const elevation = s.world.elevationFt
      const end = flyLiveOn(s, startLive(s), ({ flight: f, detours }) => {
        const all = othersAt(s, f.t, detours)
        const it = all.find((x) => x.helicopter)?.flight
        // Parked, it is far from the runway: see above.
        if (!it || it.onGround) return
        for (const o of [f, ...all.filter((x) => !x.helicopter).map((x) => x.flight)]) {
          const m = Math.hypot(o.x - it.x, o.y - it.y)
          const clear = o.onGround || o.altitudeFt < elevation + 300 ? m > 100 : m > 1000 || o.altitudeFt - it.altitudeFt > 400
          expect(clear, `${start} ${offDeg} ${t}, at ${f.t}: ${m} m, ${o.altitudeFt - it.altitudeFt} ft`).toBe(true)
        }
      })
      expect(end.faults).toEqual([])
      expect(end.log.filter((l) => l.callsign === 'Blade')).toHaveLength(2)
    }
  }, 60_000)

  it('comes from time to time, never when the pilot wants to be alone', () => {
    const draw = (seed: number, traffic: 'any' | 'none') => {
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      return newFlight(ID, random, { start: 'parking', from: 'any', traffic, slips: true })
    }
    const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 1)
    const comes = seeds.map((x) => draw(x, 'any')).flatMap((x) => whoDoes(x, 'toParking') ?? [])
    expect(comes.length).toBeGreaterThan(30)
    expect(comes.length).toBeLessThan(90)
    for (const { callsign } of comes) expect(callsign.short).toBe('Blade')
    expect(seeds.some((x) => whoDoes(draw(x, 'none'), 'toParking'))).toBe(false)
    // No aeroplane has its name.
    for (const x of seeds.map((x) => draw(x, 'any'))) expect([...x.others.filter((o) => o.plan.does !== 'toParking').map((o) => o.callsign.short), x.callsign.short]).not.toContain('Blade')
  })
})
