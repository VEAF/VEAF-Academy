import { describe, expect, it } from 'vitest'
import { flyLiveOn, startLive, type LiveSession } from '../src/exercise/live'
import { visitorOf } from '../src/exercise/participants'
import { flyOn } from '../src/exercise/reference'
import { newFlight, theirsOf, type Scenario, type Wishes } from '../src/exercise/scenario'
import { listensForRunway, startSession, type Session } from '../src/exercise/session'
import { othersAt } from '../src/exercise/traffic'
import { drawnFor, scenarioOf } from '../src/journal/format'
import { flyCase } from './fly'

const NM = 1852
function numbers(seed: number) {
  let state = seed * 7919
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
const draw = (seed: number, wishes: Partial<Wishes> = {}) => newFlight('auto-information', numbers(seed), { start: 'parking', from: 'any', traffic: 'any', slips: true, stops: true, ...wishes })
const isFar = (s: Scenario) => visitorOf(s)?.plan.far === true
const some = (wishes: Partial<Wishes>, n: number) => Array.from({ length: 200 }, (_, i) => draw(i + 1, wishes)).filter(isFar).slice(0, n)
const name = (s: Scenario) => visitorOf(s)!.callsign.short
const steps = (s: Scenario) => flyOn(s, startSession(s))
const live = (s: Scenario) => flyLiveOn(s, startLive(s))
const paths = (s: Scenario, x: Pick<Session, 'detours'>) => x.detours.filter((d) => d.callsign === name(s)).map((d) => d.path)

/** The closest that the visitor and the pilot are, both in the air, in nautical miles. */
function closestNm(s: Scenario, fly: (visit: (x: LiveSession) => void) => LiveSession): number {
  let least = Infinity
  let last = -1
  fly((x) => {
    const t = Math.floor(x.flight.t)
    if (t === last || x.flight.onGround) return
    last = t
    const it = othersAt(s, x.flight.t, x.detours).find((o) => o.callsign === name(s))?.flight
    if (it && !it.onGround && Math.abs(it.altitudeFt - x.flight.altitudeFt) < 500) least = Math.min(least, Math.hypot(it.x - x.flight.x, it.y - x.flight.y) / NM)
  })
  return least
}

describe.each(['parking', 'arrival'] as const)('the visitor who comes from far away, from the %s', (start) => {
  const flights = some({ start }, 12)
  it('says so in the first seconds, with its aircraft and where it is', () => {
    for (const s of flights) {
      const type = theirsOf(s, name(s)).aircraft.radioName!.value.short
      const said = `Kobuleti, ${name(s)}, un ${type} ${s.runway === '07' ? "à l'ouest" : "à l'est"}, je rappelle en finale ${s.runway}.`
      for (const x of [steps(s), live(s)]) {
        const its = x.log.filter((y) => y.callsign === name(s))
        expect(its[0]!.text.replaceAll('\u00a0', ' ')).toBe(said)
        expect(its[0]!.t).toBeLessThan(15)
      }
      const [first] = othersAt(s, 0, startLive(s).detours).filter((x) => x.callsign === name(s))
      expect(Math.hypot(first!.flight.x, first!.flight.y) / NM).toBeGreaterThan(8)
    }
  })
  it('calls its final while the pilot is on the runway, even for a slow pilot', () => {
    for (const s of flights) {
      for (const x of [steps(s), live(s), flyCase(s, {}, undefined, { all: 12 })]) {
        expect(x.phase).toBe('finished')
        const [slip] = x.slips
        expect([slip?.kind, slip?.callsign, slip?.lenient]).toEqual(['runway', name(s), undefined])
        expect(slip!.heard).toContain(`finale ${s.runway}`)
        expect(paths(s, x)).toContain('goAround')
      }
    }
  }, 60_000)
  it('is right, and lands, when the pilot is not there', () => {
    let lands = 0
    for (const s of flights) {
      const x = flyCase(s, { firstLap: 'touch' }, undefined, { all: 4 })
      expect(x.phase).toBe('finished')
      if (x.slips.length) continue
      lands++
      expect(paths(s, x)).toContain('final')
      expect(x.faults).toEqual([])
    }
    if (start === 'arrival') expect(lands).toBeGreaterThan(5)
  }, 60_000)
  it('never comes close to the pilot in the air', () => {
    const says: Record<string, string>[] = [{}, { firstLap: 'touch' }, { arrival: 'final' }, { arrival: 'base' }]
    for (const s of flights) {
      for (const said of says) {
        // A very slow pilot takes off just as it goes around: a little closer then, one climbing, one turning away.
        for (const [all, least] of [[0, 0.95], [9, 0.95], [25, 0.5]] as const) expect(closestNm(s, (visit) => flyCase(s, said, visit, { all })), `${name(s)}, ${JSON.stringify(said)}, ${all}`).toBeGreaterThan(least)
      }
    }
  }, 240_000)
  it('is the same again from the journal, and an older journal keeps its own visitor', () => {
    const [s] = flights
    const { flight, ...rest } = JSON.parse(JSON.stringify(drawnFor(s!))) as ReturnType<typeof drawnFor>
    const again = scenarioOf({ mode: 'steps', ...rest, flight })
    expect(steps(again).log).toEqual(steps(s!).log)
    const old = scenarioOf({ mode: 'steps', ...rest, flight: { ...flight, slips: { ...flight.slips!, visitor: { ...flight.slips!.visitor!, far: undefined } } } })
    expect(startSession(old).detours).toEqual([])
    expect(steps(old).log.filter((x) => x.callsign === name(s!))[0]!.text).toContain('finale')
  })
})

describe('without the weather', () => {
  it('the pilot learns the runway from the visitor', () => {
    const s = some({ start: 'arrival' }, 60).find((x) => !x.weatherKnown)!
    expect(s.runwayKnown).toBe(true)
    let waited = false
    let decided: Session | undefined
    flyOn(s, startSession(s), (x) => {
      waited ||= listensForRunway(s, x)
      if (x.phase === 'decision') decided ??= x
    })
    expect(waited).toBe(true)
    expect(decided!.log[0]!.callsign).toBe(name(s))
  })
})
