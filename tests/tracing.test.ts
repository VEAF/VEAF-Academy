import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { fromPx, toPx } from '../src/components/chartView'
import HomeView from '../src/components/HomeView.vue'
import TracingView from '../src/components/TracingView.vue'
import { useChoices } from '../src/components/useChoices'
import { useUnsaved } from '../src/components/useStored'
import { aircraft, airfields } from '../src/data'
import { circuitCorners } from '../src/exercise/reference'
import { checkWay, isWhole, type Verdicts } from '../src/exercise/tracing'
import type { Point } from '../src/sim/geo'
import { fromAxis, NM_TO_M } from '../src/sim/geo'
import { format, ui } from '../src/ui'
import { arrivals, drawTracing, tracingFields, type Tracing } from '../src/scenario/tracing'

/** The pilot draws the way of an arrival: every situation, and what the app says of a way. */

const planes = Object.keys(aircraft)
const fields = tracingFields.flatMap((airfield) => [false, true].map((controlled) => ({ airfield, controlled })))
const NUMBERS = Array.from({ length: 12 }, (_, i) => i + 1)
const all = fields.flatMap((choice) => NUMBERS.map((n) => ({ name: `${choice.airfield}, ${choice.controlled ? 'tower' : 'alone'}, ${n}`, choice, ...drawTracing(choice, planes[n % planes.length]!, n) })))

const RIGHT: Verdicts = { point: 'right', downwind: 'right', order: 'right', final: 'right' }
/** A place of the circuit, in nautical miles: along the runway from its threshold, and away from it on the side of the circuit. */
const at = ({ scenario: s }: Tracing, along: number, out: number): Point => fromAxis(s.world.runway, along * NM_TO_M, out * NM_TO_M * s.circuitSign)
const threshold = (x: Tracing) => at(x, 0, 0)
/** As a pilot would draw it: the point, then the corners of the circuit. */
const byHand = (x: Tracing): Point[] => {
  const [, far, near, line] = circuitCorners(x.scenario)
  return [x.start, x.point, far, near, line, threshold(x)]
}
const check = (x: Tracing, way: Point[]) => checkWay(x.scenario, x.point, way)

describe('the situations', () => {
  it('cover every airfield, with and without a controller, and every runway', () => {
    expect(tracingFields.toSorted()).toEqual(Object.keys(airfields).toSorted())
    for (const { choice, scenario } of all) {
      expect(scenario.airfield.id).toBe(choice.airfield)
      expect(scenario.exercise.controlled).toBe(choice.controlled)
    }
    for (const { airfield } of fields) {
      const offered = Object.keys(airfields[airfield]!.circuits)
      expect(new Set(all.filter((x) => x.choice.airfield === airfield).map((x) => x.scenario.runway)), airfield).toEqual(new Set(offered))
    }
  })
  it('are the same with the same number', () => {
    const choice = { airfield: 'kutaisi', controlled: true }
    expect(drawTracing(choice, 'f16c', 3).flown).toEqual(drawTracing(choice, 'f16c', 3).flown)
  })
  it('are there for every aircraft', () => {
    for (const plane of planes) for (const { airfield, controlled } of fields) expect(arrivals.some((x) => x.aircraft === plane && x.airfield === airfield && x.controlled === controlled), `${plane} ${airfield}`).toBe(true)
  })
  it('have the words of the controller, the reporting point and the side of the circuit', () => {
    for (const { name, choice, told, point, scenario: s } of all) {
      if (!choice.controlled) expect(told, name).toEqual([])
      else {
        expect(told, name).toHaveLength(2)
        expect(told[0]!.text, name).toContain(`rappelez ${point.said}`)
        expect(told[0]!.text, name).toContain(`piste en service ${s.runway}`)
        expect(told[1]!.text, name).toContain(`vent arrière main ${s.circuitSign === 1 ? 'droite' : 'gauche'} piste ${s.runway}`)
      }
    }
  })
})

describe('a right way', () => {
  it('is the one that the app flies', () => {
    for (const x of all) expect(check(x, x.flown), x.name).toEqual(RIGHT)
  })
  it('is the one of the chart, drawn with a few points', () => {
    for (const x of all) expect(check(x, byHand(x)), x.name).toEqual(RIGHT)
  })
  it('may be closer or further than the one of the app', () => {
    for (const x of all) for (const [out, far, near] of [[1.2, 2, -1.8], [4.5, 4.5, -5]] as const) {
      expect(check(x, [x.start, x.point, at(x, far, out), at(x, near, out), at(x, near, 0), threshold(x)]), `${x.name}, ${out} NM`).toEqual(RIGHT)
    }
  })
})

describe('a wrong way', () => {
  /** The same way with its circuit changed, in every situation. */
  const each = (way: (x: Tracing) => Point[], seen: (x: Verdicts, name: string) => void) => {
    for (const x of all) seen(check(x, [x.start, x.point, ...way(x)]), x.name)
  }
  it('has its circuit on the other side', () => {
    each((x) => [at(x, 3.5, -3), at(x, -3.9, -3), at(x, -3.9, 0), threshold(x)], (v, name) => expect(v, name).toEqual({ ...RIGHT, downwind: 'side', order: 'skipped' }))
  })
  it('goes around the circuit the other way', () => {
    each((x) => [at(x, -4, 3), at(x, 5, 3), at(x, 5, 0), at(x, 1.3, 0)], (v, name) => expect(v, name).toMatchObject({ point: 'right', final: 'otherEnd' }))
    const x = all.find((y) => y.scenario.airfield.id === 'kutaisi')!
    expect(checkWay(x.scenario, x.point, [at(x, -4, 3), at(x, 5, 3), at(x, 5, 0), at(x, 1.3, 0)])).toMatchObject({ downwind: 'reverse', order: 'skipped', final: 'otherEnd' })
  })
  it('goes straight to the final', () => {
    each((x) => [at(x, -7, 0), threshold(x)], (v, name) => {
      expect(v.final, name).toBe('right')
      expect([v.downwind, v.order].every((y) => y === 'right'), name).toBe(false)
    })
  })
  it('joins the downwind leg too late', () => {
    const x = all[0]!
    expect(check(x, [at(x, 0.4, 8), at(x, 0.4, 3), at(x, -3.9, 3), at(x, -3.9, 0), threshold(x)]).order).toBe('late')
  })
  it('turns too early, and gets to the runway by its middle', () => {
    each((x) => [at(x, 3.5, 3), at(x, 0.9, 3), at(x, 0.9, 0)], (v, name) => expect(v, name).toMatchObject({ point: 'right', downwind: 'right', order: 'early', final: 'askew' }))
  })
  it('goes far across the line of the runway', () => {
    each((x) => [at(x, 3.5, 3), at(x, -3.9, 3), at(x, -3.9, -2), at(x, -2.5, 0), threshold(x)], (v, name) => expect(v.order, name).toBe('across'))
  })
  it('does not go by the reporting point, or goes there too late', () => {
    const x = all.find((y) => y.scenario.airfield.id === 'krasnodar')!
    const circuit = [at(x, 3.5, 3), at(x, -3.9, 3), at(x, -3.9, 0), threshold(x)]
    const far = fromAxis({ ...x.point, deg: 0 }, 0, 20 * NM_TO_M)
    const field = fromAxis(x.scenario.world.runway, 0, 0)
    const from = { x: 2 * field.x - far.x, y: field.y + 20 * NM_TO_M }
    const [beside] = [from, far].filter((p) => check(x, [p, ...circuit]).point !== 'right')
    expect(check(x, [beside!, ...circuit])).toEqual({ ...RIGHT, point: 'missed' })
    expect(check(x, [beside!, ...circuit.slice(0, 3), x.point, at(x, -3.9, 0), threshold(x)]).point).toBe('after')
  })
  it('ends on the runway beside', () => {
    for (const x of all.filter((y) => y.scenario.parallel)) {
      const s = x.scenario.parallel!
      const way = [x.start, x.point, at(x, 3.5, 3), at(x, -3.9, 3), fromAxis(s.world.runway, -3.9 * NM_TO_M, 0), fromAxis(s.world.runway, 0, 0)]
      expect(check(x, way).final, x.name).toBe('beside')
    }
  })
  it('is not checked before it gets to a runway', () => {
    for (const x of all) {
      const way = byHand(x)
      expect(isWhole(x.scenario, [x.start]), x.name).toBe(false)
      expect(isWhole(x.scenario, way.slice(0, -1)), x.name).toBe(false)
      expect(isWhole(x.scenario, way), x.name).toBe(true)
    }
  })
})

describe('the page', () => {
  const page = async (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => (await renderToString(createSSRApp(view, props))).replaceAll('&#39;', "'")
  it('is offered by the home page, with its own airfield', async () => {
    const mine = useChoices({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'leader' }, useUnsaved)
    mine.plan.value = 'trace'
    const html = await page(HomeView, { choices: mine })
    for (const x of [ui.tracing.which, ui.tracing.about, ui.start]) expect(html).toContain(x)
    for (const x of [ui.aid.legend, ui.flight.title]) expect(html).not.toContain(x)
    expect(mine.canStart.value).toBe(true)
    expect(mine.toTrace.value).toEqual({})
    mine.tracedField.value = 'batumi'
    mine.tracedControl.value = 'no'
    expect(mine.toTrace.value).toEqual({ airfield: 'batumi', controlled: false })
    expect(mine.toHear.value).toEqual({})
  })
  it('says that the arrival is being made', async () => {
    expect(await page(TracingView, { choice: {}, aircraft: 'f16c' })).toContain(ui.tracing.preparing)
  })
  it('fills every word of its texts', () => {
    const words = { airfield: 'a', runway: 'b', other: 'c', point: 'd', side: 'e', from: 'f' }
    for (const x of [ui.tracing.place, ui.tracing.alone, ...Object.values(ui.tracing.good), ...Object.values(ui.tracing.why)]) expect(format(x, words)).not.toMatch(/[{}]/)
  })
  it('puts the point where the finger is', () => {
    const [view, size] = [{ x: 1200, y: -800, scale: 0.02 }, { width: 390, height: 500 }]
    const back = toPx(view, size, fromPx(view, size, { x: 30, y: 400 }))
    expect(back.x).toBeCloseTo(30)
    expect(back.y).toBeCloseTo(400)
  })
})
