import { describe, expect, it } from 'vitest'
import { allWho, drawnOthers, participantsOf, whoDoes, whoIs } from '../src/exercise/participants'
import { theirsOf, type Callsign, type Flight, type Scenario } from '../src/exercise/scenario'

const name = (short: string): Callsign => ({ short, spoken: short })
const drawn: Pick<Flight, 'others' | 'slips' | 'helicopter'> = {
  others: [{ callsign: name('Ninja'), before: { call: 1, s: 12 } }, { callsign: name('Astro'), before: { call: 3, s: 5 } }],
  slips: { calls: [], visitor: { callsign: name('Bengal'), when: 'landing', aircraft: 'f-15e' } },
  helicopter: { callsign: name('Blade'), t: 80, offDeg: -10 },
}
const all = participantsOf(drawn, name('Arctic'))
const s = { others: all, slips: { calls: [] } } as unknown as Scenario

describe('the participants', () => {
  it('are in one list, always in the same order', () => {
    expect(all.map((x) => [x.callsign.short, x.plan.does])).toEqual([['Ninja', 'laps'], ['Astro', 'laps'], ['Arctic', 'lands'], ['Bengal', 'visits'], ['Blade', 'toParking']])
    expect(participantsOf({ others: [] })).toEqual([])
  })
  it('are found by what they come for, or by their callsign', () => {
    expect(allWho(s, 'laps').map((x) => x.callsign.short)).toEqual(['Ninja', 'Astro'])
    expect(whoDoes(s, 'visits')!.plan.when).toBe('landing')
    expect(whoDoes({ others: [] }, 'lands')).toBeUndefined()
    expect(whoIs(s, 'Blade')!.plan.does).toBe('toParking')
    expect(whoIs(s, 'Nickel')).toBeUndefined()
  })
  it('give back what was drawn: a journal keeps its shape', () => {
    expect(drawnOthers(s)).toEqual({ ...drawn, first: 'Arctic' })
  })
  it('fly their own aircraft when it is not the one of the others', () => {
    const [theirs, own] = [{ others: [] } as unknown as Scenario, { others: [] } as unknown as Scenario]
    const mixed: Scenario = { ...s, theirs, others: all.map((x) => (x.aircraft ? { ...x, flies: own } : x)) }
    expect(theirsOf(mixed, 'Bengal')).toBe(own)
    expect(theirsOf(mixed, 'Ninja')).toBe(theirs)
    expect(theirsOf(mixed)).toBe(theirs)
  })
})
