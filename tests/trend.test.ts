import { describe, expect, it } from 'vitest'
import { lessons } from '../src/data'
import { cardsOf, lessonFilm, lessonScenario } from '../src/exercise/lesson'
import { startOrders } from '../src/exercise/orders'
import { loadScenario } from '../src/exercise/scenario'
import type { FlightState, Orders } from '../src/sim/flight'
import { targetsOf, trendsOf } from '../src/sim/trend'

const s = loadScenario('auto-information', undefined, { start: 'arrival', weatherKnown: true, others: [] })
const state: FlightState = { x: 0, y: 0, t: 10, altitudeFt: 2000, headingDeg: 90, speedKt: 200, verticalFpm: 0, flapsDeg: 0, gearDown: false, speedBrake: 0, onGround: false }
const orders = (other: Partial<Orders> = {}): Orders => ({ ...startOrders(s), power: 'speed', speedKt: 200, lateral: { mode: 'heading', deg: 90 }, vertical: { mode: 'altitude', ft: 2000, fpm: 1000 }, ...other })
const trends = (other: Partial<Orders>, now: Partial<FlightState> = {}) => trendsOf({ ...state, ...now }, orders(other), s.world)

describe('what changes on the instruments', () => {
  it('is nothing in level flight', () => expect(trends({})).toEqual({ speed: 0, altitude: 0, heading: 0 }))
  it('is the speed, up or down', () => {
    expect(trends({ speedKt: 250 }).speed).toBe(1)
    expect(trends({ speedKt: 180 }).speed).toBe(-1)
  })
  it('is the altitude, as soon as the order is given', () => {
    expect(trends({ vertical: { mode: 'altitude', ft: 1000, fpm: 1500 } }).altitude).toBe(-1)
    expect(trends({ vertical: { mode: 'altitude', ft: 3000, fpm: 1500 } }).altitude).toBe(1)
  })
  it('is the heading, through north too', () => {
    expect(trends({ lateral: { mode: 'heading', deg: 20 } }, { headingDeg: 359.5 }).heading).toBe(1)
    expect(trends({ lateral: { mode: 'heading', deg: 340 } }, { headingDeg: 0.5 }).heading).toBe(-1)
  })
  it('is not a small correction', () => expect(trends({ speedKt: 200.3, lateral: { mode: 'heading', deg: 90.4 } })).toEqual({ speed: 0, altitude: 0, heading: 0 }))
})

it('the pilot aims for what the orders say, and for nothing on the ground', () => {
  expect(targetsOf(state, orders({ speedKt: 180, vertical: { mode: 'altitude', ft: 1060, fpm: 1000 } }), s.world)).toEqual({ speedKt: 180, altitudeFt: 1060, headingDeg: 90 })
  expect(targetsOf(state, orders({ vertical: { mode: 'land' } }), s.world).altitudeFt).toBeUndefined()
  expect(targetsOf({ ...state, onGround: true }, orders(), s.world)).toEqual({})
  expect(targetsOf({ ...state, onGround: true }, orders({ power: 'takeoff', rotateKt: 135 }), s.world)).toEqual({ speedKt: 135 })
})

it('a lesson that explains a descent shows it, although nothing moves', () => {
  const lesson = lessons['arrivee-circuit-a10']!
  const flown = lessonScenario(lesson)
  const { session, orders: next } = cardsOf(lesson, flown, lessonFilm(lesson, flown)).find((x) => x.pause.title === 'Descendre')!
  expect(trendsOf(session.flight, next, flown.world).altitude).toBe(-1)
  expect(targetsOf(session.flight, next, flown.world).altitudeFt).toBe(1000)
})
