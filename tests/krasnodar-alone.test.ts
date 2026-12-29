import { describe, expect, it } from 'vitest'
import { withClue } from '../src/exercise/clue'
import { directions } from '../src/exercise/arrival'
import { pointRemark } from '../src/exercise/direction'
import { lineNow, rightMessages, startLive } from '../src/exercise/live'
import { flyOn } from '../src/exercise/reference'
import { scenarioAt } from '../src/exercise/route'
import { callsignOf, exerciseFor, inCircuit, newFlight, theirsOf, type Flight } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { othersAt } from '../src/exercise/traffic'
import { flyCase } from './fly'
import { east, flies, ID, krasnodar, points, sideOf, steps, west } from './krasnodar-fly'

const ninja: Flight['others'] = [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 10 } }]
const all = ['05', '23'] as const

describe('Krasnodar without a controller: the point gives the runway', () => {
  it.each(all.flatMap((number) => directions.flatMap((from) => points.map((point) => [number, from, point] as const))))('runways %s, from the %s by %s', (number, from, point) => {
    for (const [plane, wingmen, way] of [['f15e', 0, 'final'], ['a10c', 0, 'downwind'], ['f14', 3, 'break']] as const) {
      const s = krasnodar(number, { start: 'arrival', from, points: true, wingmen }, plane)
      flies(s, { 'entry-point': point, 'to-point': way, 'to-point-across': way }, way === 'break' ? 'break' : 'parked', sideOf(point)[number])
    }
  })
  it('takes off from the runway of the east, and lands without the points on the side it comes from', () => {
    for (const number of all) {
      expect(krasnodar(number, {}).runway).toBe(east[number])
      for (const from of directions) expect(krasnodar(number, { start: 'arrival', from }).runway).toBe(sideOf(from)[number])
    }
  })
  it('has all the points, with a remark for those of the other direction only', () => {
    const served = { '05': ['South', 'West'], '23': ['East', 'North'] }
    for (const number of all) for (const from of directions) {
      const s = krasnodar(number, { start: 'arrival', from, points: true })
      const x = startLive(s)
      const line = lineNow(s, x)
      expect(rightMessages(s, line).map((m) => m.intent).toSorted()).toEqual(points.toSorted())
      for (const point of points) {
        const remark = pointRemark(s, line, x.flight, point) ?? 'plus près'
        if (served[number].includes(point)) expect(remark).toContain('plus près')
        else expect(remark).toContain(`mène à la piste ${sideOf(point)[number === '05' ? '23' : '05']}`)
      }
    }
  })
  it('keeps the last point, after a touch and a way out', () => {
    const s = krasnodar('05', { start: 'arrival', from: 'east', points: true })
    const end = flyCase(s, { 'entry-point': 'West', firstLap: 'touch', 'touch-and-go': 'leave', 'exit-point': 'North' })
    expect(end).toMatchObject({ phase: 'finished', faults: [] })
    const route = steps(s, end)
    expect(route).toEqual(expect.arrayContaining(['to-point-across', 'touch-and-go', 'to-exit']))
    expect(scenarioAt(s, end.route, route.indexOf('to-exit')).runway).toBe(west['05'])
  })
  it('gives the name of the other runway, and the number alone, among the mistakes', () => {
    for (const number of all) {
      const s = krasnodar(number, { start: 'arrival', from: 'west', points: true })
      for (const [id, step] of Object.entries(s.texts.steps)) for (const line of step.radio ?? []) {
        if (line.who !== 'pilot' || !line.elements.some((x) => ('text' in x ? [x.text] : x.choices.map((c) => c.text)).some((x) => x.includes('{runway}')))) continue
        const wrong = line.wrong.map((x) => x.text).join()
        expect(wrong, id).toContain('{parallelRunway}')
        expect(wrong, id).toContain('{runwayNumber}')
      }
    }
  })
})

describe('Krasnodar without a controller: somebody else', () => {
  it('flies on their own runway, and neither counts nor waits, for a pilot on the other one', () => {
    for (const [from, point] of [['west', 'South'], ['south', 'West']] as const) for (const number of all) {
      const s = krasnodar(number, { start: 'arrival', from, points: true, others: ninja, slips: { calls: [{ runway: true, turn: true }] } })
      const says = { 'entry-point': point, 'to-point': 'downwind', 'to-point-across': 'downwind' }
      for (const end of [flyCase(s, says), flyOn(s, startSession(s), undefined, point)]) {
        expect(end.phase).toBe('finished')
        const here = scenarioAt(s, end.route)
        expect(here.runway).toBe(sideOf(point)[number])
        expect(theirsOf(here, 'Ninja').runway).toBe(sideOf(from)[number])
        const said = end.log.filter((x) => x.who === 'pilot').map((x) => x.text).join()
        expect(said).not.toMatch(/numéro|360/)
        const his = end.log.filter((x) => x.who === 'other' && x.t > 300).map((x) => x.text).join()
        expect(his).toContain(sideOf(from)[number])
        expect(his).not.toMatch(/Archer|360/)
        for (const t of [400, 600, 800]) for (const x of othersAt(here, t, end.detours)) expect(inCircuit(here.apart ?? here, x.flight).out).toBeGreaterThan(-1500)
      }
      expect(flyCase(s, says).faults).toEqual([])
    }
  })
  it('counts on the same runway', () => {
    const s = krasnodar('05', { others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 2, s: 10 } }] })
    expect(flyCase(s, {}).log.some((m) => m.who === 'pilot' && m.text.includes('numéro 2'))).toBe(true)
  })
  it('gives the direction to a pilot without the weather, on either runway', () => {
    const s = krasnodar('05', { start: 'arrival', from: 'west', points: true, others: ninja, weatherKnown: false })
    const log = [{ who: 'other', callsign: 'Ninja', text: 'Pashkovsky, Ninja, base main gauche piste 05 gauche.' }]
    expect(withClue(s.across!, 'La piste en service est la {runway}.', log)).toContain('les 05. De votre côté, c\'est la 05 droite')
  })
  it('never is a helicopter: the parking is between the runways', () => {
    for (let seed = 1; seed < 40; seed++) {
      let n = seed
      const s = newFlight(ID, () => (n = (n * 16807) % 2147483647) / 2147483647, { start: 'arrival', from: 'any', traffic: 'some', points: true, slips: true })
      expect(s.others.some((x) => x.plan.does === 'toParking')).toBe(false)
    }
  })
})

it('leaves the exercises of before in their place', () => {
  expect(exerciseFor('parking', false, false)).toBe('auto-information')
  expect(exerciseFor('arrival', false, false, 'leader', 'krasnodar')).toBe(ID)
})
