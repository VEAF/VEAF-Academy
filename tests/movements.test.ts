import { describe, expect, it } from 'vitest'
import { soundFile, soundOf, type Sound } from '../src/audio/lines'
import sentences from '../src/audio/sentences.json'
import { exercises } from '../src/data'
import { leavesRunway } from '../src/exercise/flown'
import type { LiveSession } from '../src/exercise/live'
import { allWho, drawnOthers } from '../src/exercise/participants'
import { flyOn } from '../src/exercise/reference'
import { scenarioAt } from '../src/exercise/route'
import { inCircuit, newFlight, type Scenario } from '../src/exercise/scenario'
import { startSession, type Session } from '../src/exercise/session'
import { isOffRunway, othersAt } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { NM_TO_M, type Point } from '../src/sim/geo'
import type { FlightState } from '../src/sim/flight'
import { flyCase } from './fly'

/** Those who come and go: many flights at random, without a tower then with one, in real time then step by step. */

function numbers(seed: number) {
  let n = seed * 48271 + 11
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
const ALONE = ['auto-information', 'auto-information-kutaisi', 'auto-information-batumi', 'auto-information-krasnodar']
const TOWER = ['tour-de-piste', 'tour-kobuleti', 'tour-batumi', 'tour-krasnodar', 'tour-batumi-deux-sens']
const PLANES = ['a10c', 'f16c', 'fa18c', 'f14', 'f15e', 'm2000c']
const WINGMEN = [0, 0, 0, 1, 0, 0, 3] as const

const flightOf = (id: string, seed: number): Scenario =>
  newFlight(id, numbers(seed), {
    start: exercises[id]!.only ?? (seed % 2 ? 'parking' : 'arrival'), from: 'any', traffic: seed % 3 ? 'some' : 'any', movements: true,
    slips: seed % 4 < 2, aircraft: PLANES[seed % PLANES.length]!, points: seed % 5 === 0, wingmen: WINGMEN[seed % WINGMEN.length]!,
  })

interface Seen { who: string; name: string; flight: FlightState; mine: boolean; comes: boolean; on?: string }
/** What may not happen, second by second. */
function watch(s: Scenario) {
  const faults: string[] = []
  const comes = new Set([...allWho(s, 'moves'), ...allWho(s, 'passes')].map((x) => x.callsign.short))
  const near = new Map<string, number>()
  const places = new Map<string, Point>()
  let last = -1
  let takenS = 0
  const look = (x: Pick<LiveSession | Session, 'flight' | 'route' | 'detours' | 'wing'>) => {
    const t = Math.floor(x.flight.t)
    if (t === last) return
    const next = t === last + 1
    last = t
    const here = scenarioAt(s, x.route)
    const all: Seen[] = [
      { who: 'the pilot', name: 'the pilot', flight: x.flight, mine: true, comes: false, on: here.runway },
      ...othersAt(s.apart ?? s, x.flight.t, x.detours).filter((o) => !o.helicopter).map((o): Seen => ({ who: o.callsign, name: `${o.callsign} ${o.member ?? 1}`, flight: o.flight, mine: false, comes: comes.has(o.callsign), on: o.on })),
    ]
    const moving = all.filter((o) => o.comes)
    for (const o of moving) {
      const { along, out } = inCircuit(s, o.flight)
      const nm = Math.hypot(along, out) / NM_TO_M
      if (!near.has(o.name) && t > 1 && nm < 11.5 && o.flight.speedKt > 1) faults.push(`${t}: ${o.name} appears at ${nm.toFixed(1)} NM`)
      near.set(o.name, nm)
      const before = places.get(o.name)
      if (before && next && Math.hypot(o.flight.x - before.x, o.flight.y - before.y) > 350) faults.push(`${t}: ${o.name} jumps`)
      places.set(o.name, { x: o.flight.x, y: o.flight.y })
    }
    for (const [name, nm] of near) if (!moving.some((o) => o.name === name)) {
      if (nm < 11.5) faults.push(`${t}: ${name} goes away at ${nm.toFixed(1)} NM`)
      near.delete(name)
      places.delete(name)
    }
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
      if (a.who === b.who || !(a.comes || b.comes)) continue
      const d = Math.hypot(a.flight.x - b.flight.x, a.flight.y - b.flight.y)
      if (!a.flight.onGround && !b.flight.onGround && Math.abs(a.flight.altitudeFt - b.flight.altitudeFt) < 300 && d < 900) faults.push(`${t}: ${a.name} is ${Math.round(d)} m from ${b.name}`)
      if (a.flight.onGround && b.flight.onGround && d < 20) faults.push(`${t}: ${a.name} touches ${b.name}`)
      if (a.on && a.on === b.on && a.on === here.runway && legNow(here, a.flight) === 'final' && legNow(here, b.flight) === 'final') faults.push(`${t}: ${a.name} and ${b.name} are both on final`)
    }
    const taken = moving.some((o) => o.on === here.runway && (o.flight.onGround || legNow(here, o.flight) === 'base' || legNow(here, o.flight) === 'final'))
    takenS = taken ? takenS + 1 : 0
    // Drawn for 240 s at the most; then one of them may still wait for the pilot with a 360.
    if (takenS === 300) faults.push(`${t}: the runway is taken for 5 minutes`)
  }
  return { faults, look }
}

const listed = new Set(sentences.map((x) => `${x.name}-radio.mp3`))
const unlisted = (s: Scenario, log: LiveSession['log']) => log.flatMap((l) => {
  const sound: Sound = soundOf(s, l)
  return ('parts' in sound ? sound.parts : [sound]).filter((x) => !listed.has(soundFile(x, true))).map((x) => `${x.who}: ${x.text}`)
})

const flights = (ids: string[], each: number) => ids.flatMap((id, i) => Array.from({ length: each }, (_, n) => [id, 1 + n * 7 + i * 3] as const))

describe.each([['without a tower', ALONE, 7], ['with a tower', TOWER, 6]] as const)('those who come and go, %s', (_, ids, each) => {
  it.each(flights([...ids], each))('let the pilot fly to the end: %s, flight %i', (id, seed) => {
    const s = flightOf(id, seed)
    const { faults, look } = watch(s)
    const end = flyCase(s, seed % 3 ? {} : { firstLap: 'touch' }, look, seed % 4 === 1 ? { all: 15 } : {}, true)
    expect(faults).toEqual([])
    if (seed % 4 !== 1) expect(end.faults).toEqual([])
    expect(unlisted(s, end.log)).toEqual([])
  })
  it.each(flights([...ids], 3))('let them fly to the end, step by step: %s, flight %i', (id, seed) => {
    const s = flightOf(id, 1000 + seed)
    const { faults, look } = watch(s)
    flyOn(s, startSession(s), look)
    expect(faults).toEqual([])
  })
})

describe('for the last wingman, who follows a leader', () => {
  it.each(flights(['auto-information-ailier', 'tour-de-piste-ailier'], 4))('the flight goes to its end: %s, flight %i', (id, seed) => {
    const s = newFlight(id, numbers(seed), { start: seed % 2 ? 'parking' : 'arrival', from: 'any', traffic: 'some', movements: true, wingmen: seed % 3 ? 1 : 3 })
    const all = allWho(s.leads!, 'moves').length + allWho(s.leads!, 'passes').length
    const before = drawnOthers(s.leads!)
    expect(flyOn(s, startSession(s)).phase).toBe('finished')
    expect(unlisted(s.leads!, flyCase(s, {}, undefined, {}, true).log.filter((x) => x.who === 'other'))).toEqual([])
    if (id === 'auto-information-ailier') expect(all).toBeGreaterThan(0)
    expect(before.movements?.length ?? 0).toBe(all)
  })
})

describe('what is drawn', () => {
  it('is the same with the same numbers', () => {
    for (const id of ['auto-information', 'tour-de-piste']) for (const seed of [1, 2, 3, 4]) expect(drawnOthers(flightOf(id, seed)), `${id} ${seed}`).toEqual(drawnOthers(flightOf(id, seed)))
  })
  it('has somebody who comes or goes when the pilot wants somebody, and sometimes nobody or several', () => {
    const counts = Array.from({ length: 30 }, (_, seed) => allWho(newFlight('auto-information', numbers(seed), { start: seed % 2 ? 'parking' : 'arrival', from: 'any', traffic: 'some', movements: true }), 'moves'))
    expect(counts.every((x) => x.length > 0)).toBe(true)
    expect(Math.max(...counts.map((x) => x.length))).toBeGreaterThan(2)
    expect(counts.flat().some((x) => x.plan.wingmen)).toBe(true)
    expect(counts.flat().some((x) => x.plan.from)).toBe(true)
    expect(counts.flat().some((x) => x.plan.laps && !x.plan.from)).toBe(true)
    expect(counts.flat().some((x) => x.plan.t > 300)).toBe(true)
  })
  it('has nobody when the pilot wants nobody, and nobody of them when it is not asked for, as in older journals', () => {
    for (const id of ['auto-information', 'tour-de-piste']) for (let seed = 1; seed < 8; seed++) {
      expect(newFlight(id, numbers(seed), { start: 'parking', from: 'any', traffic: 'none', movements: true }).others).toEqual([])
      const s = newFlight(id, numbers(seed), { start: 'parking', from: 'any', traffic: 'some' })
      expect([...allWho(s, 'moves'), ...allWho(s, 'passes')]).toEqual([])
    }
  })
  it('leaves the runway to the pilot: with a tower, who comes after them waits until they have left it', () => {
    const s = Array.from({ length: 40 }, (_, seed) => flightOf('tour-de-piste', seed)).find((x) => allWho(x, 'passes').some((y) => y.plan.after))!
    const { callsign } = allWho(s, 'passes').find((x) => x.plan.after)!
    let left = false
    flyOn(s, startSession(s), (x) => {
      left ||= leavesRunway(scenarioAt(s, x.route), x)
      const other = othersAt(s, x.flight.t, x.detours).find((o) => o.callsign === callsign.short && !o.member)
      if (!left && other) expect(other.flight.onGround && isOffRunway(s, other.flight) && other.flight.speedKt < 1).toBe(true)
    })
    expect(left).toBe(true)
  })
})
