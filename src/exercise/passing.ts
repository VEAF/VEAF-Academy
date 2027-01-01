/**
 * With a tower, those who come and go around the flight of the pilot. Each one flies a whole exercise, as a pilot without a mistake, and
 * talks with the tower: see `flown.ts`. Nobody there makes the pilot wait without a word from the tower: who comes before them has left
 * the runway before they can need it, however fast they are, and who comes after them begins once they have left it for good.
 */
import type { Direction } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { flownBy, leavesRunway, type Flown } from './flown'
import { landerStarts } from './lander'
import { allWho, whoDoes } from './participants'
import { flyOn } from './reference'
import { inCircuit, type Callsign, type Movement, type Scenario } from './scenario'
import { startSession } from './session'
import { isOffRunway, othersAt, untilFar } from './traffic'
import { legNow } from './turn'

export interface PassingShares {
  before: number
  after: readonly number[]
  patrol: number
}

interface Drawn {
  start: 'parking' | 'arrival'
  /** The tower already has several aircraft for the pilot: nobody else comes before them. */
  busy: boolean
  /** The pilot has wingmen: no patrol comes near them. */
  flight: boolean
  /** Where they may come from, or nothing to take off. */
  ways: readonly (Direction | undefined)[]
  free: readonly { callsign: Callsign; aircraft: string }[]
}

/** The runway is free that long before the pilot may need it, and between two of the others. */
const SPARE_S = 60
/** The pilot still sees or hears that much of who was there before them. */
const SEEN_S = 20
/** The first one after the pilot begins at most that long after. */
const SOON_S = 40
/** Nobody flies closer than that to somebody else at the same height, give or take. */
const CLOSEST = { m: 2500, ft: 600 }
/** Nobody who goes out of the zone and comes back is on their base leg sooner than that, with a margin. */
const BACK_S = 400
/** Tried again that much later, so many times. */
const LATER = { s: 15, times: 40 }
/** The places nearest to the pilot stay free: for wingmen. */
const FIRST_STAND = -4

interface Alone { film: readonly FlightState[]; /** Second of the flight when the pilot may need the runway, at the soonest. */ needsS: number; /** When they have left it for good. */ leavesS: number; /** They may come back that long after. */ backS: number }
/** The flight of the pilot without anybody: nobody is faster. */
function aloneOf(s: Scenario): Alone {
  const film: FlightState[] = []
  let [needsS, leavesS] = [Infinity, Infinity]
  const end = flyOn(s, startSession(s), (now) => {
    const { t } = now.flight
    if (t >= film.length) film.push(now.flight)
    const near = s.exercise.steps[now.route[now.stepIndex]!]!.options.some((x) => x.correct && x.orders.some((o) => (o.do === 'leg' && o.leg === 'base') || o.do === 'break' || o.do === 'takeoff'))
    if (near || !isOffRunway(s, now.flight)) needsS = Math.min(needsS, t)
    if (leavesRunway(s, now)) leavesS = Math.min(leavesS, t)
  })
  return { film, needsS: Math.min(needsS, end.flight.t), leavesS, backS: end.route.some((i) => s.exercise.steps[i]!.comeBack) ? BACK_S : Infinity }
}

/** Who lands before the pilot, from the first second, and when it may need the runway. Nobody: nothing. */
function landerOf(s: Scenario): { film: readonly FlightState[]; needsS: number } | undefined {
  const callsign = whoDoes(s, 'lands')?.callsign.short
  if (!callsign) return undefined
  const starts = landerStarts(s)
  const film: FlightState[] = []
  let needsS = Infinity
  for (let t = 0; t < LANDER_S; t++) {
    const flight = othersAt(s, t, starts).find((x) => x.callsign === callsign)?.flight
    if (!flight) break
    film.push(flight)
    const leg = legNow(s, flight)
    if (flight.onGround ? !isOffRunway(s, flight) : leg === 'base' || leg === 'final' || inCircuit(s, flight).along > 0) needsS = Math.min(needsS, t)
  }
  return { film, needsS }
}
const LANDER_S = 400

type Film = Flown['film']
/** Seconds of its own flight when it is on the runway, or about to be. */
function runwayOf(s: Scenario, callsign: string): { film: Film; from: number; to: number } {
  const { film, baseS } = flownBy(s, callsign)
  const flies = allWho(s, 'passes').find((x) => x.callsign.short === callsign)!.flies!
  const on = film.states.flatMap((x, t) => ([x, ...film.wing[t]!.map((w) => w.flight)].some((y) => (y.onGround ? !isOffRunway(flies, y) : flies.start === 'parking' && y.altitudeFt < flies.patternAltitudeFt)) ? [t] : []))
  untilFar(flies, film)
  return { film, from: flies.start === 'arrival' ? Math.min(baseS ?? Infinity, on[0]! - SPARE_S) : on[0]!, to: on.at(-1)! }
}

interface Flying { film: readonly FlightState[]; t: number }
function crosses(a: Flying, b: Flying): boolean {
  for (let t = Math.ceil(Math.max(a.t, b.t)); t < Math.min(a.t + a.film.length, b.t + b.film.length); t++) {
    const [p, q] = [a.film[t - a.t]!, b.film[t - b.t]!]
    if (!p.onGround && !q.onGround && Math.abs(p.altitudeFt - q.altitudeFt) < CLOSEST.ft && Math.hypot(p.x - q.x, p.y - q.y) < CLOSEST.m) return true
  }
  return false
}

/** `load`: the flight of the pilot with these ones. */
export function drawPassing(load: (movements: Movement[]) => Scenario, shares: PassingShares, { start, busy, flight, ways, free }: Drawn, random: () => number): Movement[] {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  // Drawn even when nobody can come, so that the rest does not depend on it.
  const [before, count] = [random() < shares.before, pick(shares.after)]
  const names = [...free]
  let stand = FIRST_STAND
  const someone = (way: Direction | undefined): Omit<Movement, 't'> | undefined => {
    const [name] = names.splice(Math.floor(random() * names.length), 1)
    if (!name) return undefined
    const wingmen = !flight && random() < shares.patrol ? pick([1, 3] as const) : undefined
    const it = { ...name, ...(way && { from: way }), laps: 0, then: way ? 'lands' as const : 'leaves' as const, ...(wingmen && { wingmen }), stand: stand - (wingmen ?? 0) }
    stand -= (wingmen ?? 0) + 1
    return it
  }
  const comes = before && !busy && ways.length > 0
  // After a landing, the flight of the pilot is soon over: only who is on the parking has the time to go.
  const waysAfter = start === 'arrival' ? ways.filter((x) => x === undefined) : ways
  if (!comes && !(count && waysAfter.length)) return []
  const alone = aloneOf(load([]))
  const all: Movement[] = []
  const first = comes ? someone(pick(ways)) : undefined
  if (first) {
    const { film, to } = runwayOf(load([{ ...first, t: 0 }]), first.callsign.short)
    const least = SEEN_S - to
    const lander = landerOf(load([]))
    const most = Math.min(Math.min(alone.needsS, lander?.needsS ?? Infinity) - SPARE_S - to, first.from ? -1 : Infinity)
    const t = Math.round(least + random() * (most - least))
    if (most >= least && !crosses({ film: film.states, t }, { film: alone.film, t: 0 }) && !(lander && crosses({ film: film.states, t }, { film: lander.film, t: 0 }))) all.push({ ...first, t })
  }
  const after: (Flying & { from: number; to: number })[] = []
  for (let n = 0; n < count && waysAfter.length && alone.leavesS < Infinity; n++) {
    const it = someone(pick(waysAfter))
    if (!it) break
    const { film, from, to } = runwayOf(load([{ ...it, t: 0 }]), it.callsign.short)
    const begins = Math.round(random() * SOON_S)
    const t = Array.from({ length: LATER.times }, (_, k) => begins + k * LATER.s).find((t) =>
      to + t <= alone.backS &&
      !crosses({ film: film.states, t: t + Math.ceil(alone.leavesS) }, { film: alone.film, t: 0 })
      && after.every((x) => (from + t > x.to + x.t + SPARE_S || to + t + SPARE_S < x.from + x.t) && !crosses(x, { film: film.states, t })))
    if (t === undefined) continue
    after.push({ film: film.states, t, from, to })
    all.push({ ...it, t, after: true })
  }
  return all
}

/** When somebody who is heard by a pilot on the parking may begin to move, in seconds: some are there before the first one. Chosen for the exercise. */
const AROUND = { from: -400, to: 700 }

/** For a pilot who only listens: the tower has somebody to talk to, one after the other on the runway. `load`: see `drawPassing`. */
export function drawTowerTraffic(load: (movements: Movement[]) => Scenario, { count, patrol }: { count: readonly number[]; patrol: number }, { ways, free }: Pick<Drawn, 'ways' | 'free'>, random: () => number): Movement[] {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const names = [...free]
  const all: (Flying & { from: number; to: number; movement: Movement })[] = []
  let stand = FIRST_STAND
  for (let n = pick(count); n > 0 && names.length; n--) {
    const [name] = names.splice(Math.floor(random() * names.length), 1)
    const way = pick(ways)
    const wingmen = random() < patrol ? pick([1, 3] as const) : 0
    const movement: Movement = { ...name!, t: 0, ...(way && { from: way }), laps: 0, then: way ? 'lands' : 'leaves', ...(wingmen && { wingmen }), stand: stand - wingmen }
    const { film, from, to } = runwayOf(load([movement]), movement.callsign.short)
    const begins = Math.round(AROUND.from + random() * (AROUND.to - AROUND.from))
    const t = Array.from({ length: LATER.times }, (_, k) => begins + k * LATER.s).find((t) =>
      all.every((x) => (from + t > x.to + x.t + SPARE_S || to + t + SPARE_S < x.from + x.t) && !crosses(x, { film: film.states, t })))
    if (t === undefined) continue
    all.push({ film: film.states, t, from, to, movement: { ...movement, t } })
    stand -= wingmen + 1
  }
  return all.map((x) => x.movement).toSorted((a, b) => a.t - b.t)
}
