import { describe, it } from 'vitest'
import { directions } from '../src/exercise/arrival'
import { alone, flies, planes, points, runways, sizes } from './batumi-fly'

describe.each(planes)('Batumi without a controller: %s', (plane) => {
  describe.each(runways)('runway %s', (runway) => {
    it.each(sizes.flatMap((wingmen) => points.map((point) => [wingmen, point] as const)))('goes out, %i wingmen, by %s', (wingmen, point) => {
      const says = { airborne: 'leave', 'exit-point': point, 'lead-airborne-point': point }
      flies(alone(runway, { wingmen, points: true }, plane), says, wingmen ? 'lead-to-exit' : 'to-exit')
    })
    const ways = [[0, 'downwind'], [0, 'base'], [0, 'final'], [0, 'overhead'], [1, 'downwind'], [1, 'break'], [3, 'break'], [3, 'overhead']] as const
    it.each(ways.flatMap(([wingmen, way]) => points.map((point) => [wingmen, way, point] as const)))('comes in, %i wingmen, %s, by %s', (wingmen, way, point) => {
      // Another direction for each one.
      const from = directions[(ways.findIndex((x) => x[0] === wingmen && x[1] === way) + points.indexOf(point) + planes.indexOf(plane) + 1) % 4]!
      const s = alone(runway, { start: 'arrival', from, wingmen, points: true }, plane)
      flies(s, { 'entry-point': point, 'to-point': way, overhead: wingmen === 3 ? 'break' : 'downwind' }, way === 'break' || (wingmen === 3 && way === 'overhead') ? 'break' : 'parked')
    })
    it('flies a touch-and-go', () => {
      flies(alone(runway, { others: [] }, plane), { firstLap: 'touch', airborne: 'stay' }, 'touch-and-go')
    })
  })
})
