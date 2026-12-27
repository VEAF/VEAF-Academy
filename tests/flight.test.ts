import { describe, expect, it } from 'vitest'
import { groundVelocity, headingForTrack, step, STEP_S, stallSpeed, warnings, type FlightState, type Orders, type World } from '../src/sim/flight'
import { fromAxis, onAxis, turnTo } from '../src/sim/geo'

const world: World = {
  runway: { x: 0, y: 0, deg: 90 },
  elevationFt: 100,
  wind: { fromDeg: 0, kt: 0 },
  performance: {
    rotateKt: 55, climbFpm: 700, stallCleanKt: 48, stallLandingKt: 40, bankDeg: 25, airKtS: 1.5, takeoffKtS: 3,
    flapLimits: [{ deg: 10, maxKt: 110 }, { deg: 30, maxKt: 85 }],
  },
}
const level: FlightState = {
  t: 0, x: 0, y: 0, altitudeFt: 1100, headingDeg: 0, speedKt: 90, verticalFpm: 0, flapsDeg: 0, gearDown: true, speedBrake: 0, onGround: false,
}
const cruise: Orders = {
  lateral: { mode: 'track', deg: 0 }, power: 'speed', speedKt: 90,
  vertical: { mode: 'altitude', ft: 1100, fpm: 500 }, flapsDeg: 0, gearDown: true, rotateKt: 55,
}
const run = (state: FlightState, orders: Orders, seconds: number, w = world) => {
  for (let i = 0; i < Math.round(seconds / STEP_S); i++) state = step(state, orders, w)
  return state
}

describe('geometry', () => {
  it('turns the short way, and right when it is exactly behind', () => {
    expect(turnTo(350, 10)).toBeCloseTo(20)
    expect(turnTo(10, 350)).toBeCloseTo(-20)
    expect(turnTo(0, 180)).toBe(180)
  })
  it('goes to an axis and back', () => {
    const axis = { x: 100, y: -50, deg: 131 }
    const { along, right } = onAxis(axis, fromAxis(axis, 800, -300))
    expect(along).toBeCloseTo(800)
    expect(right).toBeCloseTo(-300)
  })
})

describe('flight model', () => {
  it('covers the distance its speed says', () => {
    expect(run(level, cruise, 60).y).toBeCloseTo((90 * 1852) / 60, 0)
  })
  it('gives the same result every time', () => {
    const orders: Orders = { ...cruise, lateral: { mode: 'track', deg: 200 }, speedKt: 70 }
    expect(run(level, orders, 40)).toEqual(run(level, orders, 40))
  })
  it('turns on the side it is told, even the long way', () => {
    const left = run(level, { ...cruise, lateral: { mode: 'track', deg: 90, turn: 'left' } }, 3)
    expect(left.headingDeg).toBeGreaterThan(330)
  })
  it('crabs into the wind to hold its track', () => {
    const windy = { ...world, wind: { fromDeg: 90, kt: 20 } }
    const after = run({ ...level, headingDeg: headingForTrack(0, 90, windy.wind) }, cruise, 60, windy)
    expect(after.headingDeg).toBeGreaterThan(10)
    expect(Math.abs(after.x)).toBeLessThan(1)
  })
  it('joins a line and stays on it, with wind', () => {
    const windy = { ...world, wind: { fromDeg: 45, kt: 15 } }
    const axis = { x: 900, y: 0, deg: 0 }
    const after = run({ ...level, headingDeg: 90 }, { ...cruise, lateral: { mode: 'line', axis } }, 90, windy)
    expect(Math.abs(onAxis(axis, after).right)).toBeLessThan(5)
    const v = groundVelocity(after, windy.wind)
    expect(Math.abs((Math.atan2(v.x, v.y) * 180) / Math.PI)).toBeLessThan(1)
  })
  it('climbs to an altitude and levels off', () => {
    const after = run(level, { ...cruise, vertical: { mode: 'altitude', ft: 1600, fpm: 700 } }, 80)
    expect(after.altitudeFt).toBeCloseTo(1600, 0)
  })
  it('sinks when it stalls, whatever the pilot wants', () => {
    const after = run({ ...level, speedKt: 50 }, { ...cruise, speedKt: 35 }, 15)
    expect(after.altitudeFt).toBeLessThan(level.altitudeFt - 50)
    expect(warnings(after, world.performance)).toContain('stall')
  })
  it('takes off at rotation speed, and later when the pilot pulls too early', () => {
    const start: FlightState = { ...level, altitudeFt: 100, headingDeg: 90, speedKt: 0, onGround: true }
    const orders: Orders = { ...cruise, power: 'takeoff', lateral: { mode: 'line', axis: world.runway } }
    const liftoff = (o: Orders) => {
      let s = start
      while (s.onGround && s.t < 200) s = step(s, o, world)
      return s
    }
    const normal = liftoff(orders)
    expect(normal.speedKt).toBeGreaterThanOrEqual(55)
    expect(normal.x).toBeLessThan(400)
    expect(liftoff({ ...orders, rotateKt: 38 }).x).toBeGreaterThan(normal.x * 2)
  })
  it('lands past the threshold, softly, and slows down', () => {
    const final: FlightState = { ...level, x: -1500, altitudeFt: 500, headingDeg: 90, speedKt: 65, flapsDeg: 30 }
    const orders: Orders = {
      ...cruise, power: 'rollout', speedKt: 65, flapsDeg: 30,
      lateral: { mode: 'line', axis: world.runway }, vertical: { mode: 'land' },
    }
    let s = final
    let touch = 0
    while (!s.onGround && s.t < 200) {
      touch = s.verticalFpm
      s = step(s, orders, world)
    }
    expect(s.x).toBeGreaterThan(200)
    expect(s.x).toBeLessThan(700)
    expect(touch).toBeGreaterThan(-250)
    expect(run(s, orders, 30).speedKt).toBeCloseTo(10)
  })
})

describe('limits', () => {
  it('lowers the stall speed with the flaps', () => {
    expect(stallSpeed(world.performance, 0)).toBe(48)
    expect(stallSpeed(world.performance, 30)).toBe(40)
  })
  it('warns about flaps and gear speeds', () => {
    const fast = { ...level, speedKt: 95 }
    expect(warnings({ ...fast, flapsDeg: 10 }, world.performance)).toEqual([])
    expect(warnings({ ...fast, flapsDeg: 30 }, world.performance)).toEqual(['flaps'])
    expect(warnings(fast, { ...world.performance, gearMaxKt: 90 })).toEqual(['gear'])
  })
})
