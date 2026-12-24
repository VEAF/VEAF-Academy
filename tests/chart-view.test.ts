import { describe, expect, it } from 'vitest'
import { framing, move, toPx, within } from '../src/components/chartView'

const size = { width: 600, height: 400 }

describe('the view of the chart', () => {
  const view = framing([{ x: -5000, y: -2000 }, { x: 7000, y: 3000 }], size, 500)

  it('begins with everything on screen', () => {
    for (const p of [{ x: -5000, y: -2000 }, { x: 7000, y: 3000 }]) {
      const { x, y } = toPx(view, size, p)
      expect(x > 0 && x < size.width && y > 0 && y < size.height).toBe(true)
    }
  })
  it('follows the hand', () => {
    const [from, to] = [{ x: 100, y: 100 }, { x: 180, y: 40 }]
    const place = { x: 1000, y: 500 }
    const [before, after] = [toPx(view, size, place), toPx(move(view, size, from, to), size, place)]
    expect(after.x - before.x).toBeCloseTo(80)
    expect(after.y - before.y).toBeCloseTo(-60)
  })
  it('zooms around the pointer, which stays on the same place', () => {
    const place = { x: 3000, y: 1500 }
    const pointer = toPx(view, size, place)
    for (const factor of [2, 0.5]) {
      const zoomed = move(view, size, pointer, pointer, factor)
      expect(zoomed.scale).toBeCloseTo(view.scale * factor)
      expect(toPx(zoomed, size, place).x).toBeCloseTo(pointer.x)
      expect(toPx(zoomed, size, place).y).toBeCloseTo(pointer.y)
    }
  })
  it('never loses the airfield, nor its scale', () => {
    const corner = { x: 0, y: 0 }
    expect(move(view, size, corner, { x: 1e6, y: 0 }).x).toBe(-33_000)
    expect(move(view, size, corner, corner, 1e6).scale).toBe(1)
    expect(move(view, size, corner, corner, 1e-6).scale).toBeCloseTo(400 / 80_000)
    expect(within(view, size)).toEqual(view)
  })
})
