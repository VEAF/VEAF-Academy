import { describe, expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { script, readyToTalk, tickLive, wholeRouteOf, type LiveSession } from '../../src/exercise/live'
import { callsignOf, type Scenario } from '../../src/exercise/scenario'
import { flyCase, scenarioOf, type Case } from '../fly'
import { closest } from './checks'

const AUTO = 'auto-information'
const planes = Object.keys(aircraft)
/** Every message of a circuit, of the arrivals and of the tower, on both runways, in a light wind and in the strongest one. */
const flights: Case[] = [
  { name: 'laps', exercise: AUTO, runway: '07', flight: {}, says: { firstLap: 'touch' } },
  { name: 'laps, 15 kt ahead', exercise: AUTO, runway: '25', flight: {}, says: { firstLap: 'touch' }, wind: { kt: 15, off: 0 } },
  { name: 'break', exercise: AUTO, runway: '07', flight: { start: 'arrival', from: 'south', wingmen: 1 }, says: { arrival: 'break' }, wind: { kt: 15, off: 0 } },
  { name: 'downwind', exercise: AUTO, runway: '25', flight: { start: 'arrival', from: 'east' }, says: { arrival: 'downwind' }, wind: { kt: 15, off: 30 } },
  { name: 'base, by a point', exercise: AUTO, runway: '07', flight: { start: 'arrival', from: 'west', points: true }, says: { 'to-point': 'base' } },
  { name: 'final', exercise: AUTO, runway: '25', flight: { start: 'arrival', from: 'north' }, says: { arrival: 'final' } },
  { name: 'tower, a circuit', exercise: 'tour-de-piste', runway: '07', flight: {}, says: { contact: 'circuit' }, wind: { kt: 15, off: 0 } },
  { name: 'tower, an arrival', exercise: 'tour-de-piste', runway: '25', flight: { start: 'arrival', from: 'north', waits: false } },
]

/** Longer than that, it does not matter: a last turn waits for its message. */
const LONG_S = 60

/** Seconds left to say each message, the first time, for a pilot who says the ones before it as in `lateS`. */
function windowsOf(s: Scenario, says: Case['says'], lateS?: Record<string, number>) {
  const windows = new Map<string, number>()
  const end = flyCase(s, says, (x) => {
    if (x.phase !== 'flying' || !readyToTalk(s, x)) return
    const route = wholeRouteOf(s, x)
    const line = script(s, route)[x.lineIndex]!
    const step = s.exercise.steps[route[line.stepIndex]!]!
    const name = line.who === 'pilot' ? `${step.id} ${step.calls!.indexOf(line.call)} ${line.stepIndex}` : ''
    if (windows.has(name)) return
    let silent: LiveSession = x
    while (silent.phase === 'flying' && silent.flight.t < x.flight.t + LONG_S && silent.faults.length === x.faults.length && silent.lineIndex === x.lineIndex) silent = tickLive(s, silent)
    windows.set(name, silent.flight.t - x.flight.t)
  }, lateS)
  return { end, windows }
}

/** One second before the end of its window. */
const LAST = { downwind: 17, 'descend-downwind': 17, 'enter-downwind': 17 }

describe('the time to talk', () => {
  it.each(flights.map((x): [string, Case] => [x.name, x]))('%s: enough for every aircraft, as in the A-10C', (_, x) => {
    const slow = windowsOf(scenarioOf(x, 'a10c'), x.says).windows
    expect(slow.size).toBeGreaterThan(3)
    for (const plane of planes) {
      const { windows } = windowsOf(scenarioOf(x, plane), x.says)
      expect([...windows.keys()], plane).toEqual([...slow.keys()])
      for (const [name, s] of windows) {
        const label = `${plane}, ${name}`
        // The answer to the tower: twelve seconds for everybody. Any other message: eighteen, or as long as in the A-10C.
        expect(s, label).toBeGreaterThan(Math.min(slow.get(name)!, 18) - 0.2)
        expect(s, label).toBeGreaterThan(11.8)
        if (/downwind 0/.test(name)) expect(s, label).toBeGreaterThan(17.8)
      }
    }
  })

  it.each(planes)('%s: a downwind call at the last moment is right, and leaves the time for the next message', (plane) => {
    for (const x of flights.filter(({ says, exercise }) => says?.firstLap || says?.arrival === 'downwind' || exercise !== AUTO)) {
      const { end, windows } = windowsOf(scenarioOf(x, plane), x.says, LAST)
      expect(end.faults, x.name).toEqual([])
      for (const [name, s] of windows) expect(s, `${x.name}, ${name}`).toBeGreaterThan(11.8)
    }
  })

  it.each(planes)('%s: the aircraft of the circuit stay as far when the downwind call comes late', (plane) => {
    for (const [i, theirs] of planes.entries()) {
      const x: Case = { name: theirs, exercise: AUTO, runway: i % 2 ? '07' : '25', says: { firstLap: 'touch' }, flight: { theirs, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: i % 3, s: 5 + 15 * i } }] } }
      const { m, finals } = closest(scenarioOf(x, plane), x.says, LAST)
      expect(m, theirs).toBeGreaterThan(1852)
      expect(finals, theirs).toBe(0)
    }
  })
})
