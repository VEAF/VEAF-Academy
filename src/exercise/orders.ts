import type { OrderData } from '../data/schema'
import { flapLimit, headingForTrack, isTurning, stallSpeed, step as fly, STEP_S, trackOf, turnRadius, usualRadius, type FlightState, type FullTurn, type Orders, type Performance } from '../sim/flight'
import { fromAxis, inside, norm360, onAxis, turnTo, type Point } from '../sim/geo'
import { circuitCorners } from './reference'
import { clearDeg, clearSide, aboveCircuitFt, aroundCircuit, at, circleDeg, LONGEST_S, pointAhead, downwindLine, downwindStart, entryRoute, entryTurn, initialFpm, initialTime, initialTimeByZone, lateDescentT, slopeHeightFt, tightDeg, waitingTurn, wayAway, waysToFinal, wayTo, wideTurn, wideTurnBank, wideTurnFt, zoneDescentT } from './arrival'
import { downwindLeadM, reached } from './events'
import { ilsArcM, vectorTrue } from './ils'
import { arcOrder } from './tacan'
import { breakBankDeg, HOLDING_ALONG_M, HOLDING_POINT_M, inCircuit, initialFt, isDeparting, MAGIC, phaseOf, places, STAND_M, startState, traitsOf, type Scenario } from './scenario'

/** The aircraft as in this phase. Still too fast for the flaps or the gear: they wait until it is slow enough. */
function configured(before: Orders, { speedKt }: FlightState, p: Performance, phase: ReturnType<typeof phaseOf>): Orders {
  const tooFast = speedKt > flapLimit(p, phase.flapsDeg) || (phase.gearDown && speedKt > (p.gearMaxKt ?? Infinity))
  return { ...before, ...phase, whenSlow: tooFast || undefined }
}

export function startOrders(s: Scenario): Orders {
  const parked: Orders = {
    lateral: { mode: 'line', axis: s.world.runway },
    power: 'speed',
    speedKt: 0,
    vertical: { mode: 'altitude', ft: s.world.elevationFt, fpm: 500 },
    flapsDeg: phaseOf(s, 'takeoff').flapsDeg,
    gearDown: true,
    rotateKt: s.world.performance.rotateKt,
  }
  if (s.start === 'parking') return parked
  const state = startState(s)
  const { altitudeFt: ft } = state
  const deg = s.mission ? trackOf(state, s.world.wind) : state.headingDeg
  return { ...parked, ...(s.mission && !s.handover && { tuned: MAGIC }), ...phaseOf(s, 'arrival'), lateral: { mode: 'track', deg }, vertical: { mode: 'altitude', ft, fpm: 500 } }
}

/** The turns to these legs are fast, so tighter. The other ones have the usual bank. */
const bankOf = (s: Scenario, leg: Extract<OrderData, { do: 'leg' }>['leg']) => (leg === 'crosswind' || leg === 'downwind' ? s.aircraft.circuitBankDeg.value : undefined)

function legOrder(s: Scenario, leg: Extract<OrderData, { do: 'leg' }>['leg']): Orders['lateral'] {
  const { runway } = s.world
  const turn = s.circuitSign === 1 ? 'right' : 'left'
  const quarter = 90 * s.circuitSign
  switch (leg) {
    case 'upwind':
    case 'final':
      return { mode: 'line', axis: runway }
    case 'crosswind':
      return { mode: 'track', deg: norm360(runway.deg + quarter), turn }
    case 'downwind':
      return downwindLine(s, s.spacingM)
    case 'base':
      return { mode: 'track', deg: norm360(runway.deg - quarter), turn }
  }
}

/** From the middle of the runway to the middle of each half: two aircraft land side by side. */
const halfM = (s: Scenario) => s.airfield.runway.value.widthM / 4
/** The half of the wingman, +1 on the right: where the wind comes from. Otherwise the outside of the circuit, where it already is. */
export function wingSide(s: Scenario): 1 | -1 {
  const { runway, wind } = s.world
  const fromRightKt = wind.kt * Math.sin(((wind.fromDeg - runway.deg) * Math.PI) / 180)
  if (Math.abs(fromRightKt) > s.exercise.pairLanding!.value.windSideKt) return fromRightKt > 0 ? 1 : -1
  return s.circuitSign === 1 ? -1 : 1
}

/** From the crosswind leg, one turn at a constant bank. An arrival is already nearly along the leg. */
function toDownwindLine(s: Scenario, state: FlightState): Orders['lateral'] {
  const line = downwindLine(s, s.spacingM)
  const turned = turnTo(s.world.runway.deg, state.headingDeg) * s.circuitSign
  return line.mode === 'line' && Math.abs(turned - 90) < ACROSS_DEG && inCircuit(s, state).out < s.spacingM ? { ...line, arcM: downwindLeadM(s, state) } : line
}
/** That close to the direction of the crosswind leg, with the wind. */
const ACROSS_DEG = 30

export function halfOfRunway(s: Scenario, who: 'leader' | 'wingman'): Extract<Orders['lateral'], { mode: 'line' }> {
  const { runway } = s.world
  return { mode: 'line', axis: { ...fromAxis(runway, 0, (who === 'leader' ? -1 : 1) * wingSide(s) * halfM(s)), deg: runway.deg } }
}

/** They wait on the exit, each one behind the other: from the centre line, the last one, then the leader, at least. */
const LAST_WAITS_M = 82
const LEADER_WAITS_M = 140
/** Between two of them. More would not fit between the holding point and the taxiway for four aircraft. */
const QUEUE_M = 26
/** Each one turns by this much there: nobody is in the blast of the one before, nor in the stones it throws. */
const QUEUE_DEG = 45

/** Room to turn from the exit into the taxiway. */
const JOINS_M = 20

/** The way there along the taxiway, from the apron or from an exit of the runway. `place`: in a flight, the leader is the first one. */
export function taxiPath(s: Scenario, state: FlightState, to: Extract<OrderData, { do: 'taxi' }>['to'], rank = 1): Extract<Orders['lateral'], { mode: 'path' }> {
  const place = places(s)
  const { along } = onAxis(s.world.runway, state)
  const taxiwayM = s.exercise.ground?.value.taxiwayM ?? 0
  const here = { x: state.x, y: state.y }
  const start = [here, place.at(along, taxiwayM)]
  /** Where they come from. */
  const side = along < place.parkingAlong ? -1 : 1
  if (to === 'parking') {
    const beside = (p: Point) => fromAxis({ ...p, deg: s.world.runway.deg }, side * (rank - 1) * STAND_M, 0)
    // Who waited at the end of the exit is already on the taxiway, or almost.
    const there = Math.abs(inCircuit(s, state).out) > taxiwayM - JOINS_M ? [here, place.at(along - side * 2 * JOINS_M, taxiwayM)] : start
    return { mode: 'path', points: [...there, beside(place.parkingTurn), beside(place.parking)] }
  }
  // One behind the other on the exit, the leader first. All turned to the side of the parking: behind them is the end of the runway, not the runway.
  if (to === 'aside') {
    const outM = Math.max(LEADER_WAITS_M, LAST_WAITS_M + s.wingmen * QUEUE_M) - (rank - 1) * QUEUE_M
    return { mode: 'path', points: [here, place.at(along, outM)], standDeg: norm360(s.world.runway.deg + s.apronSign * (90 + side * QUEUE_DEG)) }
  }
  return { mode: 'path', points: to === 'holdingPoint' ? [...start, place.holdingTurn, place.holdingPoint] : [...start, place.otherTurn, place.otherEnd] }
}

// --- A flight that takes off -----------------------------------------------------------------------

type Path = Extract<Orders['lateral'], { mode: 'path' }>
const departure = (s: Scenario) => s.exercise.formationTakeoff!.value

/** To the holding point, one behind the other, the leader first. Each one then turns away from who is behind it: the blast goes away from the runway. */
export function queuePath(s: Scenario, state: FlightState, n: number): Path {
  const { at, holdingTurn } = places(s)
  const { taxiwayM } = s.exercise.ground!.value
  const { along } = onAxis(s.world.runway, state)
  const back = (n - 1) * QUEUE_M
  const left = taxiwayM - HOLDING_POINT_M - back
  // Four aircraft: the last one is still on the taxiway, as far from the one before as the others.
  const end = left < 0 ? [at(HOLDING_ALONG_M + Math.sqrt(QUEUE_M ** 2 - (left + QUEUE_M) ** 2), taxiwayM)] : [holdingTurn, at(HOLDING_ALONG_M, HOLDING_POINT_M + back)]
  return { mode: 'path', points: [{ x: state.x, y: state.y }, at(along, taxiwayM), ...end], standDeg: norm360(s.world.runway.deg - s.apronSign * (90 - departure(s).queueDeg)) }
}

/** On the runway, the last one stops this far from the threshold. */
const LAST_LINES_UP_M = 110
export const LINE_UP_KT = 15
/** One on the left, one on the right: nobody is right behind the one before. */
export const takeoffLine = (s: Scenario, n: number) => halfOfRunway(s, n % 2 ? 'leader' : 'wingman')

/** From the holding point to its place on the runway, the leader in front. */
export function lineUpPath(s: Scenario, state: FlightState, n: number): Path {
  const { axis } = takeoffLine(s, n)
  const { along } = onAxis(s.world.runway, state)
  const stop = LAST_LINES_UP_M + (s.wingmen + 1 - n) * departure(s).gapM
  const here = { x: state.x, y: state.y }
  // The last one of four joins the exit first.
  const turn = Math.abs(along - HOLDING_ALONG_M) > 5 ? [places(s).holdingTurn] : []
  return { mode: 'path', points: [here, ...turn, fromAxis(axis, HOLDING_ALONG_M, 0), fromAxis(axis, stop, 0)] }
}

/** On its way back to the initial point, above the circuit: nobody follows this aircraft to the runway. */
export const isComingBack = ({ toInitial }: Orders): boolean => toInitial === 'back'
/** The aircraft needs this much room to turn into an exit. */
const EXIT_M = 40
/** The aircraft stops there, clear of the runway: past the holding point. */
const CLEAR_M = 90
/** Speed gained on the ground between the two parts of a touch-and-go. */
const TOUCH_KT = 12

/**
 * Around a 360 in the circuit: hardly wider than the tightest turn. A longer one would bring the aircraft too close
 * to who comes behind, and each one would make the other wait at every lap.
 */
export const TURN_ROOM = 1.05

function fullTurn(s: Scenario, state: FlightState, before: Orders, towards: 'circuit' | 'outside'): FullTurn {
  const side = towards === 'circuit' ? s.circuitSign : -s.circuitSign
  // At the speed the aircraft will have: it may still be slowing down.
  const radius = TURN_ROOM * usualRadius(before.speedKt, s.world.performance)
  const deg = trackOf(state, s.world.wind)
  return { mode: 'fullTurn', centre: fromAxis({ x: state.x, y: state.y, deg }, 0, radius * side), radius, turn: side === 1 ? 'right' : 'left', deg, sinceT: state.t }
}

/** Places looked at on a circle. */
const CIRCLE_POINTS = 36
/** A tight circle from here. On the side of the circuit, unless it goes further into the control zone. */
function circleOutside(s: Scenario, state: FlightState): FullTurn {
  const radius = TURN_ROOM * turnRadius(state.speedKt, circleDeg(state.speedKt))
  const deg = trackOf(state, s.world.wind)
  const [best] = ([1, -1] as const)
    .map((side) => {
      const centre = fromAxis({ x: state.x, y: state.y, deg }, 0, radius * side)
      const points = Array.from({ length: CIRCLE_POINTS }, (_, i) => fromAxis({ ...centre, deg: (i * 360) / CIRCLE_POINTS }, radius, 0))
      return { side, centre, within: points.filter((p) => s.zone && inside(s.zone.corners, p)).length, away: s.zone ? Math.hypot(centre.x, centre.y) : 0 }
    })
    .toSorted((a, b) => a.within - b.within || b.away - a.away)
  return { mode: 'fullTurn', centre: best!.centre, radius, turn: best!.side === 1 ? 'right' : 'left', deg, sinceT: state.t }
}

/** On the runway line at the end of the last turn: that close to it, and to its direction. */
const ON_LINE = { m: 60, deg: 5 }
/** Nobody takes longer to turn. */
const LAST_TURN_S = 120
/** Levelling off at the end of the turn takes this long. */
const EASE_S = 5

/**
 * From the downwind leg to the runway line in one turn, going down to the usual slope of a final. The flight itself says where
 * the turn ends, wind included.
 */
function lastTurn(s: Scenario, state: FlightState, before: Orders): Orders {
  const { runway, wind } = s.world
  const turned: Orders = { ...before, bankDeg: undefined, lateral: legOrder(s, 'final') }
  const over = (now: FlightState) => Math.abs(onAxis(runway, now).right) < ON_LINE.m && Math.abs(turnTo(trackOf(now, wind), runway.deg)) < ON_LINE.deg
  let now = state
  for (let orders = turned; !over(now) && now.t < state.t + LAST_TURN_S; now = fly(now, orders, s.world)) {
    if (orders === turned && reached(s, now, orders, 'finalTurn')) orders = { ...turned, ...phaseOf(s, 'final') }
  }
  const ft = s.world.elevationFt + slopeHeightFt(onAxis(runway, now).along)
  return { ...turned, vertical: { mode: 'altitude', ft, fpm: Math.max((60 * (state.altitudeFt - ft)) / (now.t - state.t - EASE_S), 0) } }
}

type Way = Extract<Orders['lateral'], { mode: 'path' }>
/** Where the way of the chart is too short for a stable final, it meets the runway line further, by such steps. */
const LONGER_M = 500
const LONGEST_FINAL_M = 12_000
/** An aircraft that comes to the point from the other side of the airfield turns back there: it needs more room, if nothing shorter is stable. */
const FURTHEST_FINAL_M = 20_000
/** Without a way on the chart, the shortest final to try begins there, along the runway line. */
const MEETS_FINAL_M = -8000
/** How far ahead the pilot looks on this way, in radii of a turn: far, the turns are wide and cut the corners. */
const LOOKS_AHEAD = [1, 1.5, 2, 3, 4]
/** More than that, from the point to the final, is a detour: another way may be shorter. */
const FEW_DEG = 180
/** That close to the runway line, an aircraft that turns onto the final is not in the way of the circuit. */
const CLEAR_OF_FINAL_M = 1500
/** On the final: that close to the runway line, and to its direction. */
const ON_FINAL = { m: 60, deg: 4 }

/**
 * From a reporting point to the final, along the way of the chart, or a little wider if the final would not be stable, or if
 * the aircraft would turn too much. Without a way on the chart, straight to the runway line, or around the circuit. Nothing: it does
 * not come from a point, or a tower sent it to one that does not serve this runway.
 */
function finalRoute(s: Scenario, state: FlightState, orders: Orders): Way | undefined {
  const ahead = pointAhead(s, state, orders)
  if (!ahead) return undefined
  const onChart = entryTurn(s, state, orders)
  const turn = onChart ?? (s.gate ? undefined : at(s, MEETS_FINAL_M, 0))
  if (!turn) return undefined
  // The way of the chart is already clear of the circuit.
  const box = onChart ? undefined : circuitCorners(s)
  const around = onChart ? [] : aroundCircuit(s, ahead.point, turn).slice(0, -1)
  const { x, y } = ahead.point
  const from = [...(ahead.pastM < 0 ? [{ x: state.x, y: state.y }] : []), { x, y }]
  const radius = usualRadius(phaseOf(s, 'downwind').speedKt, s.world.performance)
  let best: { way: Way; turnedDeg: number } | undefined
  const course = ahead.pastM < 0 ? (Math.atan2(x - state.x, y - state.y) * 180) / Math.PI : state.headingDeg
  // An aircraft that has to turn back at the point does it at once, on one side: it would cross the way of the chart otherwise.
  const sides = [[], ...[2, -2].map((n) => [fromAxis({ x, y, deg: course }, 0, n * radius)])]
  for (const [nearest, furthest] of [[inCircuit(s, turn).along, -LONGEST_FINAL_M], [-LONGEST_FINAL_M - LONGER_M, -FURTHEST_FINAL_M]] as const) if (!best) for (const aside of sides) for (let along = nearest; along >= furthest; along -= aside.length ? 2 * LONGER_M : LONGER_M) {
    for (const far of LOOKS_AHEAD) {
      const way: Way = { mode: 'path', toFinal: true, points: [...from, ...aside, ...around, at(s, along, 0), at(s, 0, 0)], aheadM: far * radius }
      const turnedDeg = settles(s, state, { ...orders, lateral: way }, best?.turnedDeg, box)
      if (turnedDeg === undefined) continue
      best = { way, turnedDeg }
      if (turnedDeg < FEW_DEG) return way
    }
  }
  return best?.way ?? { mode: 'path', toFinal: true, points: [...from, ...around, at(s, -LONGEST_FINAL_M, 0), at(s, 0, 0)] }
}

/**
 * On this way, is the aircraft stable on the final, slow enough and at the height of the circuit, before it meets the slope? The
 * degrees it turns until then. Nothing: it is not, or it turns at least `most`, or it goes through the circuit, `box`.
 */
function settles(s: Scenario, state: FlightState, orders: Orders, most = Infinity, box?: Point[]): number | undefined {
  const { speedKt } = phaseOf(s, 'approach')
  let leavesT: number | undefined
  let joined = false
  let turnedDeg = 0
  for (let now = state, last = state; now.t < state.t + LONGEST_S; last = now, now = fly(now, orders, s.world)) {
    turnedDeg += Math.abs(turnTo(last.headingDeg, now.headingDeg))
    if (turnedDeg >= most || (box && inside(box, now) && inCircuit(s, now).out > CLEAR_OF_FINAL_M)) return undefined
    if (leavesT === undefined && reached(s, now, orders, 'nearField')) {
      leavesT = now.t
      orders = { ...orders, speedKt }
    }
    if (leavesT === undefined) continue
    if (!joined && reached(s, now, orders, 'longFinal')) {
      // The flaps wait for this speed.
      if (now.speedKt > speedKt + 1) return undefined
      joined = true
      orders = { ...orders, lateral: legOrder(s, 'final') }
    }
    const { along, out } = inCircuit(s, now)
    // Still before the place where the slope is as high as the circuit, or on the way to the runway line.
    if (slopeHeightFt(along) > s.patternAltitudeFt - s.world.elevationFt || (!joined && Math.abs(out) > ON_FINAL.m)) continue
    const off = Math.abs(turnTo(now.headingDeg, headingForTrack(s.world.runway.deg, now.speedKt, s.world.wind)))
    return joined && Math.abs(out) < ON_FINAL.m && off < ON_FINAL.deg && lateDescentT(s, now, now.altitudeFt, now.t) >= leavesT ? turnedDeg : undefined
  }
  return undefined
}

/** On the downwind leg: that close to its line, and to its direction. */
const ON_DOWNWIND = { m: 250, deg: 10 }
/** Rolled out this close to the beginning of the leg, the aircraft flies all of it. */
const NEAR_BEGINNING_M = 300
/** When no way gets there: a metre of the leg that is missing counts as much as this many metres more. */
const MISSING = 2
/** The aim moves towards the right place at each try. */
const TRIES = 6
/** Beside the leg, further than a half turn by that much: room for the wind. */
const HALF_TURN_ROOM = [2.1, 2.4, 2.8]
/** A second out of the control zone, once in it, is worth that many. */
const OUT_AGAIN = 3
/** Nobody flies that far inside the line of the leg before its beginning. */
const INSIDE_M = 250
/** The base leg is that much further before the threshold than the downwind leg is aside. */
const BASE_PAST_M = 1500
/** Nobody takes longer to join the downwind leg. */
const TO_DOWNWIND_S = 400

/**
 * From a reporting point to the downwind leg: the shortest way that never goes inside the circuit, and ends where the leg
 * begins, at the corner of the crosswind leg. The flight itself says where the turn ends, wind included: the aim moves until it
 * is the right place. An aircraft that comes from behind flies along the leg first, then turns back, tighter if the zone is narrow.
 */
function toDownwind(s: Scenario, state: FlightState, before: Orders): Pick<Orders, 'lateral' | 'bankDeg'> {
  const start = downwindStart(s)
  const here = { x: state.x, y: state.y }
  const { speedKt } = phaseOf(s, 'downwind')
  const end = at(s, start - 2 * LINE_AFTER_M, s.spacingM)
  let best: { way: Pick<Orders, 'lateral' | 'bankDeg'>; cost: number; off: number } | undefined
  // From behind the base leg, closer to the runway line than the downwind leg: around the corner first, if no other way works.
  const around = at(s, -s.spacingM - 2 * BASE_PAST_M, s.spacingM + BASE_PAST_M)
  for (const first of [[], [around]]) for (const bankDeg of best ? [] : [undefined, tightDeg(s)]) {
    const radius = bankDeg ? turnRadius(speedKt, bankDeg) : usualRadius(speedKt, s.world.performance)
    for (const beside of [undefined, ...HALF_TURN_ROOM.map((x) => x * radius)]) {
      let along = start + radius
      for (let i = 0; i < TRIES; i++) {
        const way = { bankDeg, lateral: { mode: 'path' as const, points: [here, ...first, ...(beside ? [at(s, along, s.spacingM + beside)] : []), at(s, along, s.spacingM), end] } }
        const flown = joinsDownwind(s, state, { ...before, ...way, speedKt })
        if (!flown) break
        // Before the beginning, the leg is only longer. After it, a part of the leg is missing.
        const off = Math.max((flown.along - start) * (flown.along < start ? -MISSING : 1) - NEAR_BEGINNING_M, 0)
        if (!best || off < best.off || (off === best.off && flown.cost < best.cost)) best = { way, cost: flown.cost, off }
        if (!off) break
        along += start - flown.along
      }
    }
  }
  if (!best) throw new Error('No way gets to the downwind leg')
  return best.way
}
/** The path goes on along the leg for this long, twice. */
const LINE_AFTER_M = 4000

/** Where this way joins the downwind leg, and its cost in seconds. Nothing: it goes inside the circuit, or never gets there. */
function joinsDownwind(s: Scenario, state: FlightState, orders: Orders): { along: number; cost: number } | undefined {
  const start = downwindStart(s)
  const leg: Orders = { ...orders, bankDeg: bankOf(s, 'downwind'), lateral: legOrder(s, 'downwind') }
  let cost = 0
  let entered = false
  for (let now = state, given = orders; now.t < state.t + TO_DOWNWIND_S; now = fly(now, given, s.world)) {
    const { along, out } = inCircuit(s, now)
    if (out < s.spacingM - INSIDE_M && along < start + INSIDE_M && along > -s.spacingM - BASE_PAST_M) return undefined
    const off = Math.abs(turnTo(now.headingDeg, headingForTrack(s.world.runway.deg + 180, now.speedKt, s.world.wind)))
    if (Math.abs(out - s.spacingM) < ON_DOWNWIND.m && off < ON_DOWNWIND.deg) return { along, cost }
    if (given === orders && reached(s, now, orders, 'downwindEntry')) given = leg
    const within = !s.zone || inside(s.zone.corners, now)
    entered ||= within
    cost += STEP_S * (entered && !within ? OUT_AGAIN : 1)
  }
  return undefined
}

/** Nobody takes longer to get to the base leg or to the final. */
const JOIN_S = 900
/** The second when this way brings the aircraft there. */
function joinTime(s: Scenario, state: FlightState, orders: Orders, event: 'baseEntry' | 'longFinal', most = state.t + JOIN_S): number | undefined {
  for (let now = state; now.t < most; now = fly(now, orders, s.world)) if (reached(s, now, orders, event)) return now.t
  return undefined
}

/** The way that gets there first, with its time. The flight itself says it: some of them would make the aircraft turn around. */
function soonest(s: Scenario, state: FlightState, orders: Orders, ways: Way[], event: 'baseEntry' | 'longFinal'): Way {
  let best: Way | undefined
  for (const way of ways) {
    const arriveT = joinTime(s, state, { ...orders, lateral: way }, event, best?.arriveT)
    if (arriveT !== undefined) best = { ...way, arriveT }
  }
  if (!best) throw new Error(`No way gets there: ${event}`)
  return best
}

/** Rule of the VEAF: the flaps come up while braking on the runway, which puts more weight on the wheels. Not where they move by themselves. */
const braking = (s: Scenario): Partial<Orders> => ({
  speedBrake: s.aircraft.speedBrakes?.rollOut.value,
  ...(traitsOf(s.aircraft).flaps && { flapsDeg: 0, whenSlow: undefined }),
})

/** Is the aircraft already on its way to the point where the downwind leg begins, or in a circle out of the zone, which it finishes first? */
function staysOnTheWay(s: Scenario, state: FlightState, orders: Orders): boolean {
  if (orders.lateral.mode === 'fullTurn') return s.gate === s.downwindGate || state.turning?.sinceT !== orders.lateral.sinceT || isTurning(state)
  const ahead = pointAhead(s, state, orders)
  return ahead?.point.name === s.downwindGate?.name && ahead!.pastM < 0
}

/** Applies one order from the data files on top of the orders already given. `intent`: what the pilot has announced. */
/** From the arc to the level before the last descent: no faster, to level off without going through it. */
const STEP_DOWN_FPM = 2000

export function giveOrder(s: Scenario, state: FlightState, before: Orders, order: OrderData, intent?: string): Orders {
  const p = s.world.performance
  // Until it is down at the altitude of the arrivals, it comes down at their rate.
  const fpm = s.transitMaxFt !== undefined && state.altitudeFt > s.transitMaxFt ? Math.min(p.climbFpm, s.exercise.arrival?.value.descentFpm ?? Infinity) : p.climbFpm
  switch (order.do) {
    case 'hold':
      return { ...before, power: 'speed', speedKt: 0 }
    case 'taxi':
      return { ...before, power: 'speed', speedKt: s.exercise.ground?.value.taxiKt ?? 0, lateral: isDeparting(s) && order.to === 'holdingPoint' ? queuePath(s, state, 1) : taxiPath(s, state, order.to) }
    // Flown by the engine: see `follow.ts`.
    case 'follow':
      return before
    case 'checkIn':
      return { ...before, checkIn: true }
    case 'tune':
      return { ...before, tuned: undefined }
    case 'runUp':
      return { ...before, power: 'speed', speedKt: 0, runUp: true }
    case 'lineUp':
      if (isDeparting(s)) return { ...before, power: 'speed', speedKt: LINE_UP_KT, lateral: lineUpPath(s, state, 1) }
      return { ...before, power: 'speed', speedKt: 6, lateral: legOrder(s, 'upwind') }
    case 'takeoff':
      return {
        ...before,
        power: 'takeoff',
        speedBrake: 0,
        lateral: isDeparting(s) ? takeoffLine(s, 1) : legOrder(s, 'upwind'),
        rotateKt: p.rotateKt * (order.rotateFactor ?? 1),
        speedKt: phaseOf(s, 'climb').speedKt,
        vertical: { mode: 'altitude', ft: s.patternAltitudeFt, fpm: p.climbFpm },
      }
    case 'tighten':
      return { ...before, bankDeg: tightDeg(s), toInitial: 'back' }
    case 'leg':
      return { ...before, bankDeg: bankOf(s, order.leg), toInitial: undefined, lateral: order.leg === 'final' && s.wingmen === 1 ? halfOfRunway(s, 'leader') : order.leg === 'downwind' ? toDownwindLine(s, state) : order.leg === 'final' && s.instruments ? { mode: 'line', axis: s.world.runway, arcM: ilsArcM(s, state) } : legOrder(s, order.leg) }
    case 'interceptHeading':
      return { ...before, bankDeg: undefined, lateral: { mode: 'heading', deg: vectorTrue(s) } }
    case 'followArc':
      return { ...before, bankDeg: undefined, lateral: arcOrder(s) }
    case 'stepDown':
      return { ...before, vertical: { mode: 'altitude', ft: s.exercise.tacan!.value.finalFt, fpm: Math.min(p.climbFpm, STEP_DOWN_FPM) } }
    case 'followEntry': {
      if (order.to === 'final') {
        if (before.lateral.mode === 'path' && before.lateral.toFinal) return before
        return { ...before, lateral: finalRoute(s, state, before) ?? before.lateral }
      }
      if (before.toInitial === 'entry') return before
      const lateral = entryRoute(s, state, before)
      if (!lateral) return before
      return giveOrders(s, state, { ...before, bankDeg: tightDeg(s), toInitial: 'entry', lateral }, [{ do: 'speed', phase: 'arrival' }])
    }
    case 'goTo': {
      if (order.place === 'downwindPoint' && staysOnTheWay(s, state, before)) return before
      // Already on the way of the chart, or about to be.
      const route = order.place === 'initial' ? giveOrder(s, state, before, { do: 'followEntry' }) : before
      if (route.toInitial === 'entry') return route.lateral.mode === 'path' ? { ...route, lateral: { ...route.lateral, descentFpm: order.descentFpm } } : route
      if (order.timed && order.place === 'initial' && s.points) {
        const away = wayAway(s, state)
        return { ...before, bankDeg: tightDeg(s), toInitial: 'away', lateral: { mode: 'path', points: away, arriveT: initialTime(s, state, away, tightDeg(s)) } }
      }
      // Already on the way of the chart.
      const onFinal = order.place === 'final' && before.lateral.mode === 'path' && before.lateral.toFinal ? before.lateral : undefined
      if (order.place === 'downwind') return { ...before, ...toDownwind(s, state, before) }
      const points = onFinal?.points ?? wayTo(s, state, order.place, intent)
      // It may come from a tight circle, out of the zone.
      if (s.gate && order.place !== 'initialAgain') return { ...before, bankDeg: undefined, lateral: { mode: 'path', points } }
      if (order.timed && (order.place === 'base' || order.place === 'final')) {
        const ways = order.place === 'final' && !onFinal ? waysToFinal(s, state) : [points]
        return { ...before, lateral: soonest(s, state, before, ways.map((x): Way => ({ ...onFinal, mode: 'path', points: x })), order.place === 'base' ? 'baseEntry' : 'longFinal') }
      }
      return { ...before, lateral: { mode: 'path', points, ...(order.timed && { arriveT: order.descentFpm ? initialTimeByZone(s, state, points, order.descentFpm) : initialTime(s, state, points), descentFpm: order.descentFpm }) } }
    }
    case 'orbit': {
      const bankDeg = wideTurnBank(s, before.speedKt)
      const banked = bankDeg === undefined ? before : { ...before, bankDeg }
      return { ...banked, lateral: (order.place === 'entry' ? wideTurn : waitingTurn)(s, state, banked) }
    }
    case 'fullTurn':
      return { ...before, bankDeg: undefined, lateral: fullTurn(s, state, before, order.towards) }
    case 'waitOutside':
      return { ...before, bankDeg: circleDeg(state.speedKt), lateral: circleOutside(s, state) }
    case 'straightOn':
      return { ...before, lateral: { mode: 'track', deg: trackOf(state, s.world.wind) } }
    case 'break': {
      const bankDeg = breakBankDeg(s.aircraft)
      return { ...before, bankDeg, toInitial: undefined, lateral: downwindLine(s, s.aircraft.breakTurn!.value.spacingM) }
    }
    case 'lastTurn':
      return lastTurn(s, state, before)
    case 'turn': {
      const to = order.towards === 'approach' ? s.world.runway.deg + 180 : order.towards === 'clear' ? clearDeg(s) : undefined
      const sign = order.towards === 'clear' ? clearSide(s, state) : to !== undefined ? Math.sign(turnTo(state.headingDeg, to)) || 1 : order.towards === 'circuit' ? s.circuitSign : -s.circuitSign
      // Away from the mountains, never past the clear direction.
      const most = order.towards === 'clear' ? Math.min(order.byDeg, norm360(sign * turnTo(state.headingDeg, to!))) : order.byDeg
      const deg = norm360(state.headingDeg + sign * most)
      return { ...before, lateral: { mode: 'track', deg, turn: sign === 1 ? 'right' : 'left' } }
    }
    case 'configure':
      return configured(before, state, p, phaseOf(s, order.phase))
    case 'flaps':
      return { ...before, whenSlow: undefined, flapsDeg: phaseOf(s, order.phase).flapsDeg }
    case 'gear':
      return { ...before, whenSlow: undefined, gearDown: phaseOf(s, order.phase).gearDown }
    case 'speedBrakes':
      return { ...before, speedBrake: phaseOf(s, order.phase).speedBrake }
    case 'speed':
      return { ...before, speedKt: phaseOf(s, order.phase).speedKt }
    case 'speedFactorOfStall':
      return { ...before, speedKt: stallSpeed(p, state.flapsDeg) * order.factor }
    case 'climb':
      return {
        ...before,
        vertical: { mode: 'altitude', ft: aboveCircuitFt(s, order.abovePatternFt), fpm },
      }
    case 'stayAbove':
      return { ...before, vertical: { mode: 'altitude', ft: wideTurnFt(s, state), fpm } }
    case 'descendLate': {
      const ft = wideTurnFt(s, state, false)
      const joinT = (before.lateral.mode === 'path' ? before.lateral.arriveT : undefined) ?? state.t
      return { ...before, vertical: { mode: 'altitude', ft, fpm, later: { t: lateDescentT(s, state, ft, joinT, fpm), ft: s.patternAltitudeFt } } }
    }
    case 'keepAltitude':
      return before
    case 'climbToTransit':
      if (s.transitMaxFt === undefined) throw new Error(`${s.airfield.id} has no highest altitude for departures`)
      return { ...before, vertical: { mode: 'altitude', ft: s.transitMaxFt, fpm } }
    case 'descendToZone': {
      const ft = s.transitMaxFt
      if (ft === undefined) throw new Error(`${s.airfield.id} has no highest altitude for arrivals`)
      const now = before.vertical
      // Already on its way down, or about to be. Or above the airfield: the look from there is another altitude.
      if ((now.mode === 'altitude' && (now.later?.ft ?? now.ft) === ft) || inside(s.zone!.corners, state)) return before
      return { ...before, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: s.exercise.arrival!.value.descentFpm, later: { t: zoneDescentT(s, state, before, ft), ft } } }
    }
    case 'climbToArrival':
      if (s.arrivalFt === undefined) throw new Error('No altitude to begin an arrival')
      return { ...before, vertical: { mode: 'altitude', ft: s.arrivalFt, fpm: p.climbFpm } }
    case 'climbToInitial':
      return { ...before, vertical: { mode: 'altitude', ft: initialFt(s), fpm } }
    case 'climbToOverhead':
      if (s.overheadFt === undefined) throw new Error('No altitude to look at the airfield')
      return { ...before, vertical: { mode: 'altitude', ft: s.overheadFt, fpm } }
    case 'descendToInitial':
      return { ...before, vertical: { mode: 'altitude', ft: initialFt(s), fpm: initialFpm(s, before) } }
    case 'level':
      return { ...before, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: 500 } }
    case 'descend':
      return { ...before, vertical: { mode: 'altitude', ft: s.world.elevationFt, fpm: order.fpm } }
    case 'land':
      return { ...before, power: 'rollout', vertical: { mode: 'land' } }
    case 'brake':
      return { ...before, ...braking(s), power: 'brake' }
    case 'rollOn':
      return { ...before, power: 'rollout', rollKt: state.speedKt }
    case 'slowToTaxi':
      return { ...before, ...braking(s), power: 'brake', rollKt: s.exercise.ground?.value.taxiKt }
    case 'touchAndGo': {
      const takeoff = giveOrder(s, state, before, { do: 'takeoff' })
      return { ...takeoff, flapsDeg: phaseOf(s, 'takeoff').flapsDeg, rotateKt: Math.max(p.rotateKt, state.speedKt + TOUCH_KT) }
    }
    case 'vacate': {
      if (s.exercise.ground) {
        const { at, exits, otherEnd } = places(s)
        const { along } = onAxis(s.world.runway, state)
        const exit = (order.last ? undefined : exits.find((x) => x >= along + EXIT_M)) ?? onAxis(s.world.runway, otherEnd).along
        const points = [{ x: state.x, y: state.y }, at(exit, 0), at(exit, CLEAR_M)]
        return { ...before, power: 'speed', speedKt: s.exercise.ground.value.taxiKt, rollKt: undefined, speedBrake: 0, lateral: { mode: 'path', points } }
      }
      return {
        ...before,
        power: 'rollout',
        lateral: { mode: 'track', deg: norm360(s.world.runway.deg + 90 * s.apronSign) },
      }
    }
  }
}

export const giveOrders = (s: Scenario, state: FlightState, before: Orders, orders: OrderData[], intent?: string): Orders =>
  orders.reduce((all, order) => giveOrder(s, state, all, order, intent), before)
