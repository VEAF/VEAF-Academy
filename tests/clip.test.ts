import { describe, expect, it } from 'vitest'
import { areaPath, linePath, outlinePath } from '../src/components/clip'
import { between, startsFrom } from '../src/components/useSmooth'

const size = { width: 1000, height: 600 }
const points = (path: string) => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const)

describe('what is drawn of a line', () => {
  it('is the line itself when all of it is on screen', () => {
    expect(linePath([{ x: 10, y: 20 }, { x: 500, y: 300 }, { x: 900, y: 20 }], size)).toBe('M10.0 20.0L500.0 300.0L900.0 20.0')
  })
  it('stops a little outside the chart, and comes back in another piece', () => {
    const path = linePath([{ x: -50_000, y: 100 }, { x: 60_000, y: 100 }, { x: 60_000, y: 300 }, { x: -50_000, y: 300 }], size)
    expect(path).toBe('M-40.0 100.0L1040.0 100.0M1040.0 300.0L-40.0 300.0')
  })
  it('is nothing when the line is elsewhere, even when its box covers the chart', () => {
    expect(linePath([{ x: -2000, y: 500 }, { x: 500, y: -2000 }], size)).toBe('')
    expect(linePath([], size)).toBe('')
  })
  it('keeps the dashes in place when the chart moves', () => {
    const at = (dx: number) => points(linePath([{ x: -50_000 + dx, y: 100 }, { x: 60_000 + dx, y: 100 }], size, 13))[0]![0]
    for (const dx of [0, 3, 40, 777]) {
      expect((((at(dx) - (-50_000 + dx)) % 13) + 13) % 13).toBeCloseTo(0, 5)
      expect(at(dx)).toBeGreaterThan(-60)
    }
  })
})

describe('what is drawn of a shape', () => {
  const box = (m: number) => [{ x: -m, y: -m }, { x: m, y: -m }, { x: m, y: m }, { x: -m, y: m }]
  it('fills the chart from inside a very large one, with nothing far away', () => {
    const found = points(areaPath(box(80_000), size))
    expect(new Set(found.map(([x]) => x))).toEqual(new Set([-40, 1040]))
    expect(new Set(found.map(([, y]) => y))).toEqual(new Set([-40, 640]))
    expect(areaPath(box(10).map(({ x, y }) => ({ x: x + 5000, y })), size)).toBe('')
    expect(areaPath([], size)).toBe('')
  })
  it('has an outline that is closed on screen, and only its visible sides when it is larger', () => {
    expect(outlinePath(box(30), size)).toMatch(/Z$/)
    expect(outlinePath(box(500), size)).toBe('M500.0 -40.0L500.0 500.0L-40.0 500.0')
    expect(outlinePath([], size)).toBe('')
  })
})

describe('an aircraft between two steps', () => {
  it('goes straight, and turns the short way through the north', () => {
    expect(between({ x: 0, y: 0, headingDeg: 358 }, { x: 10, y: 20, headingDeg: 4 }, 0.5)).toEqual({ x: 5, y: 10, headingDeg: 361 })
  })
  it('begins where it is on screen, unless it is new or the flight has jumped', () => {
    const shown = new Map([['a', { x: 0, y: 0, headingDeg: 0 }], ['b', { x: 0, y: 0, headingDeg: 0 }]])
    const to = new Map([['a', { x: 13, y: 0, headingDeg: 0 }], ['b', { x: 9000, y: 0, headingDeg: 0 }], ['c', { x: 5, y: 5, headingDeg: 0 }]])
    expect([...startsFrom(shown, to).values()].map((x) => x.x)).toEqual([0, 9000, 5])
  })
})
