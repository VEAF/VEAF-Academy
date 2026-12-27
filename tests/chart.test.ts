import { describe, expect, it } from 'vitest'
import { boxOf, firstFitting, fitting } from '../src/components/labels'
import { WINDSOCK_PX, windsockAt } from '../src/components/shapes'
import { airfields } from '../src/data'
import { approachChart } from '../src/exercise/chart'
import { loadScenario, type Flight } from '../src/exercise/scenario'
import { chartChoice, showsChart } from '../src/settings/settings'
import { norm360, onAxis, type Point } from '../src/sim/geo'

const s = loadScenario('auto-information')
const chart = s.chart!
const NM = 1852
const course = (a: Point, b: Point) => norm360((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI - s.airfield.magneticVariationDeg.value)

describe('the approach chart', () => {
  it('has its four points outside the zone, and an initial point on each side of the runway', () => {
    expect(chart.points.map((p) => [p.name, p.runways])).toEqual([['Black Sea', ['07']], ['North-East', ['25']], ['East', ['25']], ['South', ['07']]])
    for (const p of chart.initials) {
      const { along, right } = onAxis(s.world.runway, p)
      const beyond = Math.max(-along, along - s.runwayLengthM)
      expect(beyond / NM).toBeGreaterThan(2)
      expect(beyond / NM).toBeLessThan(3)
      expect(Math.abs(right)).toBeLessThan(300)
    }
  })
  it('draws the ways in and out on the courses that are written', () => {
    for (const { points: [from, turn, initial, threshold], courseDeg } of chart.entries) {
      expect(course(from!, turn!)).toBeCloseTo(courseDeg, 0)
      // Then straight on to the runway, never back.
      expect(Math.hypot(turn!.x - threshold!.x, turn!.y - threshold!.y)).toBeGreaterThan(Math.hypot(initial!.x - threshold!.x, initial!.y - threshold!.y))
    }
    for (const { points: [, turn, to], courseDeg } of chart.exits) expect(course(turn!, to!)).toBeCloseTo(courseDeg, 0)
  })
  it('is absent where the data have none', () => {
    expect(approachChart({ ...airfields.kobuleti!, reportingPoints: undefined }, () => ({ x: 0, y: 0 }), [])).toBeUndefined()
  })
  it('shows the points alone where the data have no way in', () => {
    const { chart } = loadScenario('tour-de-piste')
    expect(chart!.points.map((x) => x.name)).toEqual(['OQIZO', 'UMZEL', 'ZINDE'])
    expect([chart!.initials, chart!.entries, chart!.exits]).toEqual([[], [], []])
  })
  it('has both initial points of a flight that comes for a break, in line with the runway, where the data give only their distance', () => {
    const arrival: Flight = { start: 'arrival', from: 'south', weatherKnown: true, others: [] }
    const s = loadScenario('tour-de-piste', undefined, { ...arrival, wingmen: 3 })
    expect(s.chart!.initials.map((x) => x.name).toSorted()).toEqual(['Initial 07', 'Initial 25'])
    for (const p of s.chart!.initials) {
      const { along, right } = onAxis(s.world.runway, p)
      expect(Math.max(-along, along - s.runwayLengthM) / NM).toBeCloseTo(4, 2)
      expect(Math.abs(right)).toBeLessThan(20)
      if (p.runway === s.runway) expect(-along).toBeCloseTo(s.initialM, 0)
    }
    expect(loadScenario('tour-de-piste', undefined, arrival).chart!.initials).toEqual([])
    expect(loadScenario('tour-de-piste', undefined, { ...arrival, start: 'parking', wingmen: 3 }).chart!.initials).toEqual([])
  })
  it('follows the flight until the pilot chooses, and follows it again when they agree with it', () => {
    expect([showsChart('auto', true), showsChart('auto', false), showsChart('shown', false), showsChart('hidden', true)]).toEqual([true, false, true, false])
    expect([chartChoice(false, true), chartChoice(true, false), chartChoice(true, true), chartChoice(false, false)]).toEqual(['hidden', 'shown', 'auto', 'auto'])
  })
})

describe('the windsock on the chart', () => {
  const strip = { start: { x: 100, y: 210 }, end: { x: 300, y: 190 }, width: 20 }
  const tipOf = ({ x, y, turnDeg }: ReturnType<typeof windsockAt>) => ({ x: x + WINDSOCK_PX * Math.sin((turnDeg * Math.PI) / 180), y: y - WINDSOCK_PX * Math.cos((turnDeg * Math.PI) / 180) })
  it('has its thin end where the wind goes', () => {
    const [north, east] = [0, 90].map((from) => windsockAt(strip, false, from)) as [ReturnType<typeof windsockAt>, ReturnType<typeof windsockAt>]
    expect(tipOf(north).y - north.y).toBeCloseTo(WINDSOCK_PX)
    expect(tipOf(east).x - east.x).toBeCloseTo(-WINDSOCK_PX)
  })
  it('never covers the runway, nor its own name, wherever the wind comes from', () => {
    for (const right of [true, false]) {
      for (let from = 0; from < 360; from += 10) {
        const sock = windsockAt(strip, right, from)
        const away = (p: Point) => (((p.y - 210) * 200 - (p.x - 100) * -20) / Math.hypot(200, 20)) * (right ? 1 : -1)
        for (const p of [sock, tipOf(sock), sock.name]) expect(away(p), `${from}`).toBeGreaterThan(10 + 5)
        for (const p of [sock, tipOf(sock)]) expect(Math.abs(p.y - sock.name.y), `${from}`).toBeGreaterThan(12)
      }
    }
  })
  it('stays on the same side of the field for both runways: its place tells nothing', () => {
    const turned = { start: strip.end, end: strip.start, width: 20 }
    const [one, other] = [windsockAt(strip, false, 80), windsockAt(turned, true, 80)]
    expect([other.x, other.y].map(Math.round)).toEqual([one.x, one.y].map(Math.round))
  })
})

describe('the names on the chart', () => {
  it('never cover each other, nor the edges: the first ones win', () => {
    const size = { width: 300, height: 200 }
    const names = [{ text: 'Ozurgeti', x: 100, y: 100 }, { text: 'Laituri', x: 110, y: 104 }, { text: 'Poti', x: 2, y: 50 }, { text: 'Ureki', x: 200, y: 100 }]
    expect(fitting(names, size).map((x) => x.text)).toEqual(['Ozurgeti', 'Ureki'])
    expect(fitting(names, size, [boxOf(names[0]!)]).map((x) => x.text)).toEqual(['Ureki'])
  })
  it('go to the first of their places that is free, and are left out without one', () => {
    const size = { width: 300, height: 200 }
    const before = [{ text: 'UMZEL', x: 100, y: 100 }]
    const places = [104, 60, 150].map((y) => ({ text: 'Initial 07', x: 100, y }))
    expect(firstFitting(places, before, size)).toBe(places[1])
    expect(firstFitting(places, before, size, [boxOf(places[1]!)])).toBe(places[2])
    expect(firstFitting(places.slice(0, 1), before, size)).toBeUndefined()
  })
})
