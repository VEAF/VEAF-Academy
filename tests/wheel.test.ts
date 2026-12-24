import { expect, it } from 'vitest'
import { wheelCounter } from '../src/components/wheel'

const total = (moves: { deltaY: number; wheelDeltaY?: number; deltaMode?: number; everyMs?: number }[]) => {
  const count = wheelCounter()
  let t = 0
  return moves.map(({ everyMs = 20, ...x }) => count({ deltaMode: 0, ...x, timeStamp: (t += everyMs) }))
}
const times = <T>(n: number, x: T) => Array.from({ length: n }, () => x)

it('one notch is one card, without a stop when the wheel rolls fast', () => {
  expect(total(times(6, { deltaY: -100, wheelDeltaY: 120 }))).toEqual([-1, -1, -1, -1, -1, -1])
  // Another zoom, and two notches in one move.
  expect(total([{ deltaY: 66.7, wheelDeltaY: -120 }, { deltaY: 133, wheelDeltaY: -240 }])).toEqual([1, 2])
})
it('a touchpad goes one card further each 100 pixels', () => {
  const moves = total(times(50, { deltaY: 7, wheelDeltaY: -21 }))
  expect(moves.reduce((a, b) => a + b)).toBe(3)
  expect(Math.max(...moves)).toBe(1)
})
it('forgets what is left of a gesture when it turns back, or after a rest', () => {
  expect(total([{ deltaY: 90 }, { deltaY: -90 }, { deltaY: -20 }])).toEqual([0, 0, -1])
  expect(total([{ deltaY: 90 }, { deltaY: 90, everyMs: 1000 }])).toEqual([0, 0])
})
it('counts lines too', () => expect(total(times(2, { deltaY: 3, deltaMode: 1 }))).toEqual([1, 1]))
