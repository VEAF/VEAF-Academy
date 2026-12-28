import { describe, expect, it } from 'vitest'
import { exercises } from '../src/data'
import type { LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { everyFlight, inCircuit, newFlight, type Flight, type Scenario, type Wishes } from '../src/exercise/scenario'
import type { Session } from '../src/exercise/session'
import { fromField } from '../src/exercise/arrival'
import { firstHas, othersAt } from '../src/exercise/traffic'
import { NM_TO_M } from '../src/sim/geo'
import { flyCase, scenarioOf } from './fly'
import { whoDoes } from '../src/exercise/participants'

/** The same draw each time. */
function dice(seed: number) {
  let x = seed
  return () => (x = (x * 16807) % 2147483647) / 2147483647
}
/** Faster than any of them, in a second. */
const JUMP_M = 260
/** Out of the zone of the airfield: an aircraft may leave there, but never come from nowhere. */
const FAR_NM = 12
const SHORT_FINAL_M = 0.6 * NM_TO_M

/** Everybody is there from the first second, nobody jumps, and nobody vanishes close to the airfield. */
function checkWorld(s: Scenario, x: LiveSession | Session, about: string) {
  // Not yet the visitor who comes on a long final when the pilot is on the runway: nobody knows that moment before.
  const visitor = whoDoes(s, 'visits')
  const late = visitor && visitor.plan.when !== 'holding' ? visitor.callsign.short : undefined
  const at = (t: number) => new Map(othersAt(s, t, x.detours).filter((o) => o.callsign !== late).map((o) => [o.callsign, o.flight]))
  let before = at(0)
  for (let t = 1; t <= x.flight.t; t++) {
    const now = at(t)
    for (const callsign of now.keys()) expect(before.has(callsign), `${about}: ${callsign} comes from nowhere at ${t}`).toBe(true)
    for (const [callsign, was] of before) {
      const is = now.get(callsign)
      if (!is) expect(fromField(s, was).m / NM_TO_M, `${about}: ${callsign} vanishes at ${t}`).toBeGreaterThan(FAR_NM)
      else expect(Math.hypot(is.x - was.x, is.y - was.y), `${about}: ${callsign} jumps at ${t}`).toBeLessThan(JUMP_M)
    }
    before = now
  }
}

describe('the other aircraft are there from the first second', () => {
  const wishes = Object.keys(exercises).flatMap((id) => {
    const kinds = new Map(everyFlight(id).map((x) => [`${x.start}, ${x.wingmen} wingmen${x.points ? ', by the points' : ''}`, x]))
    return [...kinds].map(([kind, x]) => [id, kind, x] as const)
  })
  it.each(wishes.map(([id, kind, x], i) => [`${id}, ${kind}`, id, x, i] as const))('%s', (about, id, x, i) => {
    for (const [traffic, slips] of [['some', false], ['any', false], ['some', true]] as const) {
      const wish: Wishes = { start: x.start, from: 'any', traffic, wingmen: x.wingmen, points: x.points, slips }
      const s = newFlight(id, dice(7919 * i + (traffic === 'any' ? 3 : 1) + (slips ? 5 : 0)), wish)
      checkWorld(s, flyCase(s), about)
      checkWorld(s, flyPerfectly(s), `${about}, step by step`)
    }
  }, 60_000)
})

const directions = ['north', 'east', 'south', 'west'] as const
const cases = ['tour-de-piste', 'tour-kobuleti'].flatMap((exercise) => directions.flatMap((from, i) => ([{ waits: true, wingmen: 0 }, { waits: true, wingmen: 1 }, { waits: true, wingmen: 3 }, { waits: undefined, taken: true, wingmen: 1 }, { waits: undefined, taken: true, wingmen: 3 }] as const).map((x, n) => ({
  exercise, from, plane: ['a10c', 'f16c', 'f14', 'm2000c', 'f15e', 'fa18c'][(i + n) % 6]!, first: ['Bengal', 'Archer', 'Ninja', 'Saphir', 'Condor'][(i * 2 + n) % 5]!, ...x,
} as const))))
const arrive = ({ exercise, plane, ...flight }: { exercise: string; plane: string } & Partial<Flight>) =>
  scenarioOf({ name: '', exercise, runway: '07', flight: { start: 'arrival', callsign: { name: 'Nitro' }, ...flight } }, plane)

describe('the aircraft that an arrival waits for', () => {
  it.each(cases)('$exercise, from the $from, $plane behind $first, $wingmen wingmen: it says each leg, and the tower tells the truth', (x) => {
    const s = arrive(x)
    const who = whoDoes(s, 'lands')!.callsign.short
    expect(who).toBe(x.first)
    for (const now of [flyCase(s), flyPerfectly(s)]) {
      const live = 'faults' in now
      if (live) expect(now.faults).toEqual([])
      expect(now.phase).toBe('finished')
      checkWorld(s, now, who)
      const its = now.log.filter((l) => l.text.includes(who))
      const calls = [...(x.waits ? [] : ['airborne']), 'vent arrière main', 'base main', 'finale piste']
      // In order, each one with the answer of the tower and its read-back, that nobody cuts.
      let at = -1
      for (const call of calls) {
        at = its.findIndex((l, i) => i > at && l.who === 'other' && l.text.includes(`${who}, ${call}`))
        expect(at, `${call}, ${live}`).toBeGreaterThanOrEqual(0)
        const all = now.log.findIndex((l) => l === its[at])
        expect(now.log.slice(all + 1, all + 3).map((l) => [l.who, l.text.includes(who)])).toEqual([['tower', true], ['other', true]])
      }
      const t = (words: string) => now.log.find((l) => l.who === 'tower' && l.text.startsWith('Nitro') && l.text.includes(words))!.t
      const there = othersAt(s, t(x.waits ? 'attendez' : 'circuit blanc'), now.detours).find((o) => o.callsign === who)!
      expect(there.flight.onGround).toBe(false)
      // Who would go in at once would find the runway taken, and who goes in when the tower says it finds it free. A break is cleared once it is on a short final, below, and a landing once the runway is free.
      if (x.waits) {
        const [told, enters, lands] = [t('attendez'), t(x.wingmen ? 'rappelez initial' : 'entrez vent arrière'), t('autorisé atterrissage')]
        const taken = x.wingmen ? t('autorisé break') : lands
        const clearT = Array.from({ length: Math.ceil(lands) + 1 }, (_, i) => i).find((i) => i > told && firstHas(s, 'firstClear', i, now.detours))!
        // The tower keeps 50 seconds more, by the times of its simulated flights: a little different from these ones.
        expect(clearT + 60, 'conflict').toBeGreaterThan(told + taken - enters)
        expect(clearT, 'room').toBeLessThanOrEqual(Math.ceil(lands))
        expect(enters - told, 'wait').toBeLessThan(135)
      }
      if (x.wingmen) expect(inCircuit(s, othersAt(s, t('autorisé break'), now.detours).find((o) => o.callsign === who)!.flight).along, 'break').toBeGreaterThan(-SHORT_FINAL_M)
      expect(firstHas(s, 'firstClear', t('autorisé atterrissage'), now.detours), 'landing').toBe(true)
      // At the end, it is still there, on the parking.
      const last = othersAt(s, now.flight.t, now.detours).find((o) => o.callsign === who)!
      expect(last.flight.onGround).toBe(true)
      expect(last.flight.speedKt).toBeLessThan(1)
      expect(Math.hypot(last.flight.x - now.flight.x, last.flight.y - now.flight.y)).toBeGreaterThan(40)
    }
  }, 60_000)

  it.each([15, 45])('leaves the pilot the time for their calls, even %i seconds late', (late) => {
    for (const x of cases) {
      const s = arrive(x)
      const now = flyCase(s, {}, undefined, { 'to-point-wait': late, 'lead-to-point-wait': late })
      expect(now.phase).toBe('finished')
      expect(now.faults.filter((f) => f.kind !== 'late'), `${x.exercise}, ${x.from}, ${x.plane}`).toEqual([])
      checkWorld(s, now, `${x.exercise}, ${x.from}, ${x.plane}`)
    }
  }, 120_000)
})
