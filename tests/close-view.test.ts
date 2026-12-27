import { describe, expect, it } from 'vitest'
import { closeSize, BREAK_M, closeView, cornerBox, cornerFor, corners, entersBreak, FINAL_M, needsCloseView } from '../src/components/closeView'
import { circuitGivesRunway, stepAt } from '../src/exercise/route'
import { startOrders } from '../src/exercise/orders'
import { initialFt, isBreaking, loadScenario, places, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messagePassed, startSession, tick } from '../src/exercise/session'
import { heightFt } from '../src/sim/flight'
import { fromAxis, onAxis } from '../src/sim/geo'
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
    const view = closeView(s, flight, wing.map((w) => ({ x: w.flight.x, y: w.flight.y, pair: w.pair && w.phase !== 'taxi' })), size)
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
  it.each([['auto-information', 1], ['auto-information', 3], ['tour-de-piste', 3], ['tour-kobuleti', 1]] as const)('is there before the break, as close as on the runway, and goes when it begins: %s, %i wingmen', (id, wingmen) => {
    const s = make({ start: 'arrival', from: 'south', wingmen }, id)
    const size = closeSize(PHONE)
    const seen: { t: number; along: number }[] = []
    let breakT: number | undefined
    flyCase(s, { arrival: 'break', 'lead-arrival': 'by:break' }, ({ flight, orders }) => {
      if (isBreaking(s, orders)) breakT ??= flight.t
      if (flight.onGround || flight.altitudeFt < 1300) return
      const needed = needsCloseView(s, flight, orders, false)
      expect(needed).toBe(entersBreak(s, flight, orders))
      if (needed) seen.push({ t: flight.t, along: onAxis(s.world.runway, flight).along })
    })
    expect(seen[0]!.along).toBeLessThan(-BREAK_M + 20)
    // Up to the break, without a hole, and nothing after it.
    expect(breakT! - seen.at(-1)!.t).toBeCloseTo(0.1)
    expect(new Set(seen.map((x) => x.t)).size).toBe(Math.round((breakT! - seen[0]!.t) / 0.1))
    expect(breakT! - seen[0]!.t).toBeGreaterThan(6)
    // Only the aircraft of the pilot counts: the same scale as alone on the runway, wherever the wingmen are.
    const plane = { ...fromAxis(s.world.runway, 500, 0) }
    const wing = [{ x: plane.x + 100, y: plane.y + 100 }]
    expect(closeView(s, { ...plane, onGround: false }, wing, size, true)).toEqual(closeView(s, { ...plane, onGround: true }, [], size))
  })
  it.each(['auto-information', 'tour-de-piste'])('stays while the question of the break stops the flight, step by step: %s', (id) => {
    const s = make({ start: 'arrival', from: 'south', wingmen: 1 }, id)
    const says: Record<string, string> = { arrival: 'break', 'lead-arrival': 'by:break' }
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
    const plane = { ...places(s).parking, onGround: true }
    const view = closeView(s, plane, [], SCREEN)
    expect(view.y).toBeCloseTo(plane.y)
    expect(Math.abs(view.x - plane.x) * view.scale).toBeLessThan(10)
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
