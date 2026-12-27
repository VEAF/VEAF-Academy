import { describe, expect, it } from 'vitest'
import { closeSize, closeView, cornerBox, cornerFor, corners, FINAL_M, needsCloseView } from '../src/components/closeView'
import { circuitGivesRunway } from '../src/exercise/route'
import { loadScenario, places, startState, type Flight, type Scenario } from '../src/exercise/scenario'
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
    const { flight, wing } = x
    const view = closeView(s, flight, wing.map((w) => ({ x: w.flight.x, y: w.flight.y, pair: w.pair && w.phase !== 'taxi' })), size)
    const inside = (p: { x: number; y: number }) => Math.min(size.width / 2 - Math.abs(p.x - view.x) * view.scale, size.height / 2 - Math.abs(p.y - view.y) * view.scale)
    const { along } = onAxis(s.world.runway, flight)
    const near = [flight, ...wing.map((w) => w.flight)]
    all.push({
      t: flight.t, along, onGround: flight.onGround, height: heightFt(flight, s.world), needed: needsCloseView(s, flight, false), scale: view.scale,
      plane: Math.min(inside(flight), !flight.onGround && along < 0 ? inside(s.world.runway) : Infinity, ...(flight.onGround ? wing.filter((w) => w.pair && w.phase !== 'taxi').map((w) => inside(w.flight)) : [])),
      closest: Math.min(Infinity, ...near.flatMap((a, i) => near.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))) * view.scale,
    })
    if (needsCloseView(s, flight, circuitGivesRunway(s, x))) expect(flight.onGround || !circuitGivesRunway(s, x)).toBe(true)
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
  it('stays away from the final of a runway that the pilot has to find, and from the other legs', () => {
    const s = make({ start: 'arrival' })
    const { runway } = s.world
    const at = (along: number, right: number, ft: number, deg = runway.deg) => ({ ...startState(s), ...fromAxis(runway, along, right), altitudeFt: s.world.elevationFt + ft, headingDeg: deg, onGround: false })
    expect(needsCloseView(s, at(-500, 0, 150), false)).toBe(true)
    expect(needsCloseView(s, at(-500, 0, 150), true)).toBe(false)
    expect(needsCloseView(s, at(-2000, 0, 150), false)).toBe(false)
    expect(needsCloseView(s, at(500, 0, 1500), false)).toBe(false)
    expect(needsCloseView(s, at(-500, 900, 150), false)).toBe(false)
    expect(needsCloseView(s, at(500, 0, 300, runway.deg + 90), false)).toBe(false)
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
