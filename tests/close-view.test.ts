import { describe, expect, it } from 'vitest'
import { AIR_VIEW_M, closeSize, BREAK_M, closeView, cornerBox, cornerFor, corners, entersBreak, FINAL_M, GROUND_VIEW_M, needsCloseView, numberPlace, showsMore } from '../src/components/closeView'
import { toPx, type View } from '../src/components/chartView'
import { circuitGivesRunway, stepAt } from '../src/exercise/route'
import { startOrders } from '../src/exercise/orders'
import { initialFt, isBreaking, loadScenario, places, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messagePassed, startSession, tick } from '../src/exercise/session'
import { heightFt } from '../src/sim/flight'
import { fromAxis, onAxis, turnTo, type Point } from '../src/sim/geo'
import { flyCase } from './fly'

const PHONE = { width: 343, height: 243 }
const SCREEN = { width: 760, height: 520 }
const make = (flight: Partial<Flight>, id = 'auto-information') => loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...flight })

/** What the view does in a whole flight. */
function watched(s: Scenario, says: Record<string, string> = {}) {
  const size = closeSize(PHONE)
  const all: { t: number; along: number; onGround: boolean; height: number; needed: boolean; scale: number; plane: number; closest: number }[] = []
  flyCase(s, says, (x) => {
    const { flight, orders, wing } = x
    const view = closeView(s, { ...flight, height: heightFt(flight, s.world) }, wing.map((w) => ({ x: w.flight.x, y: w.flight.y, pair: w.pair && w.phase !== 'taxi' })), size)
    const inside = (p: { x: number; y: number }) => Math.min(size.width / 2 - Math.abs(p.x - view.x) * view.scale, size.height / 2 - Math.abs(p.y - view.y) * view.scale)
    const { along } = onAxis(s.world.runway, flight)
    const near = [flight, ...wing.map((w) => w.flight)]
    all.push({
      t: flight.t, along, onGround: flight.onGround, height: heightFt(flight, s.world), needed: needsCloseView(s, flight, orders, false), scale: view.scale,
      plane: Math.min(inside(flight), !flight.onGround && along < 0 ? inside(s.world.runway) : Infinity, ...(flight.onGround ? wing.filter((w) => w.pair && w.phase !== 'taxi').map((w) => inside(w.flight)) : [])),
      closest: Math.min(Infinity, ...near.flatMap((a, i) => near.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))) * view.scale,
    })
    if (needsCloseView(s, flight, orders, circuitGivesRunway(s, x))) expect(flight.onGround || !circuitGivesRunway(s, x)).toBe(true)
  })
  return all
}

describe('the close view', () => {
  it.each(['a10c', 'f14', 'f15e', 'f16c', 'fa18c', 'm2000c'])('is there on the ground and on short final, and goes once the runway is behind: %s', (aircraft) => {
    const all = watched(make({ aircraft }))
    expect(all.filter((x) => x.onGround && !x.needed)).toEqual([])
    const off = all.findIndex((x) => !x.onGround)
    const land = all.findLastIndex((x) => !x.onGround)
    const gone = all.findIndex((x, i) => i > off && !x.needed)
    expect(all[gone]!.along).toBeGreaterThan(make({}).runwayLengthM - 100)
    // It comes back once, for the landing, and stays.
    const back = all.findIndex((x, i) => i > gone && x.needed)
    expect(all.slice(back).every((x) => x.needed)).toBe(true)
    expect(all[back]!.along).toBeGreaterThan(-FINAL_M - 1)
    expect(all[back]!.along).toBeLessThan(-FINAL_M + 100)
    expect(all[land]!.t - all[back]!.t).toBeGreaterThan(8)
    // The aircraft, and the threshold on final, with room around them. The scale never jumps.
    for (const [i, x] of all.entries()) {
      if (!x.needed) continue
      expect(x.plane).toBeGreaterThan(8)
      if (i && all[i - 1]!.needed) expect(Math.abs(x.scale / all[i - 1]!.scale - 1)).toBeLessThan(0.08)
    }
  })
  it('tells four aircraft apart at the holding point and on the runway, on a phone too', () => {
    const all = watched(make({ wingmen: 3 }))
    const off = all.findIndex((x) => !x.onGround)
    expect(Math.min(...all.slice(0, off).map((x) => x.closest))).toBeGreaterThan(14)
  })
  it('keeps the wingman in sight after a landing in formation', () => {
    const all = watched(make({ start: 'arrival', from: 'south', wingmen: 1 }), { arrival: 'final' })
    const last = all.findLastIndex((x) => !x.onGround)
    expect(all.length - last).toBeGreaterThan(100)
    expect(Math.min(...all.slice(last + 1).map((x) => x.plane))).toBeGreaterThan(8)
  })
  it.each([['auto-information', 1], ['auto-information', 3], ['tour-de-piste', 3], ['tour-kobuleti', 1]] as const)('is there before the break, and goes once the aircraft has turned: %s, %i wingmen', (id, wingmen) => {
    const s = make({ start: 'arrival', from: 'south', wingmen }, id)
    const size = closeSize(PHONE)
    const seen: { t: number; along: number; turned: number }[] = []
    let breakT: number | undefined
    flyCase(s, { arrival: 'break', 'lead-arrival': 'break' }, ({ flight, orders }) => {
      if (isBreaking(s, orders)) breakT ??= flight.t
      if (flight.onGround || flight.altitudeFt < 1300) return
      const needed = needsCloseView(s, flight, orders, false)
      expect(needed).toBe(entersBreak(s, flight, orders))
      if (needed) seen.push({ t: flight.t, along: onAxis(s.world.runway, flight).along, turned: Math.abs(turnTo(flight.headingDeg, s.world.runway.deg)) })
    })
    expect(seen[0]!.along).toBeLessThan(-BREAK_M + 20)
    // Without a hole, up to a turn that the pilot can see, and nothing after it.
    const last = seen.at(-1)!
    expect(last.t - breakT!).toBeGreaterThan(5)
    expect(last.t - breakT!).toBeLessThan(12)
    expect(last.turned).toBeGreaterThan(40)
    expect(last.turned).toBeLessThan(45)
    expect(new Set(seen.map((x) => x.t)).size).toBe(Math.round((last.t - seen[0]!.t) / 0.1) + 1)
    expect(breakT! - seen[0]!.t).toBeGreaterThan(6)
    // Only the aircraft of the pilot counts, wherever the wingmen are. The threshold is in sight some seconds before.
    const plane = { ...fromAxis(s.world.runway, -500, 0), onGround: false, height: 1500 }
    const wing = [{ x: plane.x + 100, y: plane.y + 100 }]
    const view = closeView(s, plane, wing, size, true)
    expect(view).toEqual(closeView(s, plane, [], size, true))
    expect(Math.min(size.width, size.height) / view.scale).toBeCloseTo(AIR_VIEW_M)
    expect(Math.abs(s.world.runway.x - view.x) * view.scale).toBeLessThan(size.width / 2)
  })
  it.each(['auto-information', 'tour-de-piste'])('stays while the question of the break stops the flight, step by step: %s', (id) => {
    const s = make({ start: 'arrival', from: 'south', wingmen: 1 }, id)
    const says: Record<string, string> = { arrival: 'break', 'lead-arrival': 'break' }
    let x = startSession(s)
    const step = () => stepAt(s, x.route, x.stepIndex)
    while (!(x.phase === 'decision' && step().options.some((o) => o.orders?.some((order) => order.do === 'break')))) {
      if (x.flight.t > 1500) throw new Error('Never breaks')
      if (x.phase === 'decision') x = chooseAction(s, x, step().options.find((o) => o.correct)!.id)
      else if (x.phase === 'radio') x = messagePassed(s, x, says[step().id])
      else x = x.phase === 'radioDone' ? leaveRadio(s, x) : tick(s, x)
    }
    expect(needsCloseView(s, x.flight, x.orders, circuitGivesRunway(s, x))).toBe(true)
    x = tick(s, chooseAction(s, x, step().options.find((o) => o.correct)!.id))
    while (Math.abs(turnTo(x.flight.headingDeg, s.world.runway.deg)) < 45) {
      expect(needsCloseView(s, x.flight, x.orders, false)).toBe(true)
      // The flight also stops for the message of the break.
      x = x.phase === 'radio' ? messagePassed(s, x) : x.phase === 'radioDone' ? leaveRadio(s, x) : tick(s, x)
    }
    expect(needsCloseView(s, x.flight, x.orders, false)).toBe(false)
  })
  it('goes at the end of the runway when nobody breaks', () => {
    const s = make({ start: 'arrival', wingmen: 1 })
    const orders = { ...startOrders(s), lateral: { mode: 'line' as const, axis: s.world.runway } }
    const at = (along: number) => ({ ...startState(s), ...fromAxis(s.world.runway, along, 0), altitudeFt: initialFt(s), headingDeg: s.world.runway.deg, onGround: false })
    expect([-BREAK_M - 10, -BREAK_M + 10, 1000, s.runwayLengthM - 10, s.runwayLengthM + 10].map((x) => needsCloseView(s, at(x), orders, false))).toEqual([false, true, true, true, false])
    expect(needsCloseView(s, at(1000), orders, true)).toBe(false)
    // On another way across the airfield, it is not a break.
    expect(needsCloseView(s, at(1000), { ...orders, lateral: { mode: 'track', deg: s.world.runway.deg } }, false)).toBe(false)
  })
  it('stays away from the final of a runway that the pilot has to find, and from the other legs', () => {
    const s = make({ start: 'arrival' })
    const { runway } = s.world
    const orders = startOrders(s)
    const at = (along: number, right: number, ft: number, deg = runway.deg) => ({ ...startState(s), ...fromAxis(runway, along, right), altitudeFt: s.world.elevationFt + ft, headingDeg: deg, onGround: false })
    expect(needsCloseView(s, at(-500, 0, 150), orders, false)).toBe(true)
    expect(needsCloseView(s, at(-500, 0, 150), orders, true)).toBe(false)
    expect(needsCloseView(s, at(-2000, 0, 150), orders, false)).toBe(false)
    expect(needsCloseView(s, at(500, 0, 1500), orders, false)).toBe(false)
    expect(needsCloseView(s, at(-500, 900, 150), orders, false)).toBe(false)
    expect(needsCloseView(s, at(500, 0, 300, runway.deg + 90), orders, false)).toBe(false)
    // At the parking, the same place on both sides, whatever the runway in use.
    const plane = { ...places(s).parking, onGround: true, height: 0 }
    const view = closeView(s, plane, [], SCREEN)
    expect(view.y).toBeCloseTo(plane.y)
    expect(Math.abs(view.x - plane.x) * view.scale).toBeLessThan(10)
  })
})

describe('its scale', () => {
  const s = make({})
  const at = (height: number, size: { width: number; height: number }) => closeView(s, { ...fromAxis(s.world.runway, 500, 0), onGround: height === 0, height }, [], size).scale
  it('shows as much as decided on the ground and in the air, and goes from one to the other little by little', () => {
    const size = closeSize({ width: 1100, height: 700 })
    expect(size.height / at(0, size)).toBeCloseTo(GROUND_VIEW_M)
    expect(size.height / at(500, size)).toBeCloseTo(AIR_VIEW_M)
    for (let ft = 0; ft < 300; ft += 5) expect(at(ft, size) / at(ft + 5, size)).toBeLessThan(1.05)
    expect(at(0, size) / at(1, size)).toBeLessThan(1.01)
  })
  it('shows nothing more than a chart that is already close to the aircraft', () => {
    const plane = fromAxis(s.world.runway, 500, 0)
    const close = { ...plane, scale: 0.5 }
    const chart = (view: View) => ({ scale: view.scale, px: (p: Point) => toPx(view, SCREEN, p) })
    expect(showsMore(close, chart({ ...plane, scale: 0.02 }), SCREEN, plane)).toBe(true)
    expect(showsMore(close, chart({ ...plane, scale: 0.4 }), SCREEN, plane)).toBe(false)
    // The pilot looks somewhere else.
    expect(showsMore(close, chart({ x: plane.x + 5000, y: plane.y, scale: 0.4 }), SCREEN, plane)).toBe(true)
  })
})

describe('the number of a wingman', () => {
  const plane = { x: 100, y: 100 }
  it('is beside its aircraft, on the side where there is no other one, and does not move without a reason', () => {
    expect(numberPlace(undefined, plane, [{ x: 100, y: 116 }])).toEqual({ x: 17, y: 0 })
    const left = numberPlace(undefined, plane, [{ x: 118, y: 100 }])
    expect(left).toEqual({ x: -17, y: 0 })
    expect(numberPlace(left, plane, [{ x: 160, y: 100 }])).toEqual(left)
    // In the middle of a row.
    expect(numberPlace(undefined, plane, [{ x: 80, y: 104 }, { x: 120, y: 96 }])).toEqual({ x: 0, y: 18 })
  })
})

describe('its corner', () => {
  it.each([PHONE, SCREEN, { width: 600, height: 176 }])('is in the chart, away from the zoom buttons and from the ruler: $width x $height', (chart) => {
    const size = closeSize(chart)
    for (const wind of [true, false]) {
      for (const corner of corners) {
        const box = cornerBox(corner, chart, size, wind)
        expect(Math.min(box.x, box.y, chart.width - box.x - box.width)).toBeGreaterThanOrEqual(0)
        if (corner.endsWith('Right') && box.y < 176) expect(box.x + box.width).toBeLessThanOrEqual(chart.width - 48)
        expect(box.y + box.height).toBeLessThanOrEqual(chart.height - (corner === 'bottomLeft' ? 50 : 0))
      }
    }
  })
  it('changes only when it covers the aircraft or the windsock, and the aircraft comes first', () => {
    const size = closeSize(SCREEN)
    const middle = (corner: (typeof corners)[number]) => {
      const { x, y, width, height } = cornerBox(corner, SCREEN, size, false)
      return { x: x + width / 2, y: y + height / 2, width: 10, height: 10 }
    }
    expect(cornerFor('topLeft', SCREEN, size, [middle('bottomRight')], false)).toBe('topLeft')
    expect(cornerFor('bottomRight', SCREEN, size, [middle('bottomRight')], false)).toBe('bottomLeft')
    expect(cornerFor('bottomRight', SCREEN, size, [middle('bottomRight'), middle('bottomLeft')], false)).toBe('topLeft')
    // Everywhere something: the windsock is covered, not the aircraft.
    const whole = { x: 0, y: 0, ...SCREEN }
    expect(cornerFor('bottomRight', SCREEN, size, [middle('bottomRight'), whole], false)).not.toBe('bottomRight')
  })
})
