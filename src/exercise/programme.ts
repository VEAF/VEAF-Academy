/**
 * Who comes and goes during a flight: aircraft alone and patrols, in any number, from the parking or from any direction. They are drawn
 * before the flight, and flown in advance: one that would be in the way of another, or that would keep the runway taken for too long, begins
 * later, or does not come. During the flight, they wait for each other and for the pilot: see `movingWay`.
 */
import type { Direction } from '../data/schema'
import { directions } from './arrival'
import type { MovingFilm } from './moving'
import { allWho } from './participants'
import { scenarioAt } from './route'
import { inCircuit, type Callsign, type Movement, type Scenario, type Wingmen } from './scenario'
import { hasPassed, isOffRunway, untilFar, wholeFilm } from './traffic'

/** Seconds, from and to. */
type Span = readonly [number, number]

/** The places that this one uses, in seconds of its film, for each runway. */
interface Uses {
  /** The runway: from the turn to the base leg, or from the holding point, until the next one may use it. */
  runway: Span[]
  downwind: Span[]
}

/** Long enough for everything that somebody does. */
const LONGEST_S = 3600
const uses = new WeakMap<MovingFilm, Map<string, Uses>>()

/** How this flight uses this runway, if it never waits. */
function usesOf(s: Scenario, film: MovingFilm, runway: string): Uses {
  const known = uses.get(film)?.get(runway)
  if (known) return known
  for (let t = 30; t <= LONGEST_S && film.sessions.at(-1)!.phase !== 'finished'; t += 30) film.upTo(t)
  const mine: { runway: Span[]; downwind: Span[] } = { runway: [], downwind: [] }
  let [lands, flies]: (number | undefined)[] = []
  film.sessions.forEach((session, t) => {
    const own = scenarioAt(s, session.route)
    const crew = [session.flight, ...session.wing.map((x) => x.flight)]
    const begun = film.gates.findLast((x) => x.t <= t)
    if (own.runway !== runway) return
    if (begun && (begun.zone === 'base' || begun.zone === 'break' || begun.zone === 'runway') && lands === undefined && !mine.runway.some(([from]) => from === begun.t)) lands = begun.t
    if (lands !== undefined && crew.every((x) => isOffRunway(own, x) || (!x.onGround && hasPassed(own, x) && x.verticalFpm >= 0)) && t > lands + 5) {
      mine.runway.push([lands, t])
      lands = undefined
    }
    const { out } = inCircuit(own, session.flight)
    const along = !session.flight.onGround && out > own.spacingM / 2 && out < own.spacingM * 1.6 && (begun?.zone === 'downwind' || begun?.zone === 'entry' || begun?.zone === 'break')
    if (along) flies ??= t
    else if (flies !== undefined) {
      mine.downwind.push([flies, t])
      flies = undefined
    }
  })
  uses.set(film, (uses.get(film) ?? new Map<string, Uses>()).set(runway, mine))
  return mine
}

/** Nobody keeps the runway taken longer than that, one behind the other. Chosen for the exercise. */
export const MOST_TAKEN_S = 240
/** The pilot who waits at the holding point has to see a gap as long as that to line up. */
export const GAP_S = 45
/** Between two of them in the same place. */
const ROOM_S = 20

const shifted = (spans: readonly Span[], by: number): Span[] => spans.map(([from, to]) => [from + by, to + by])
const meet = (a: readonly Span[], b: readonly Span[]) => a.some(([from, to]) => b.some(([x, y]) => from < y + ROOM_S && x < to + ROOM_S))

/** Nobody flies closer than that to somebody else at the same height, give or take. */
const CLOSEST = { m: 2500, ft: 600 }
/** Two arrivals look at the downwind leg at least that long one after the other: a 360 of the first one would be in the way of the second. */
const APART_S = 90
/** Do these two fly too close to each other? `by`: when the second one begins, after the first one. */
function crosses(a: Flying, b: Flying): boolean {
  const [p, q] = [a, b].map(({ film, t }) => film.gates.filter((x) => x.zone === 'entry').map((x) => x.t + t))
  if (p!.some((x) => q!.some((y) => Math.abs(x - y) < APART_S))) return true
  const from = Math.max(a.t, b.t)
  const to = Math.min(a.t + a.film.states.length, b.t + b.film.states.length, a.until ?? Infinity, b.until ?? Infinity)
  for (let t = Math.ceil(from); t < to - 1; t++) {
    const [p, q] = [a.film.states[t - a.t]!, b.film.states[t - b.t]!]
    if (!p.onGround && !q.onGround && Math.abs(p.altitudeFt - q.altitudeFt) < CLOSEST.ft && Math.hypot(p.x - q.x, p.y - q.y) < CLOSEST.m) return true
  }
  return false
}
/** `t`: second of the exercise when its film begins. `until`: what it does after that is not known. */
interface Flying {
  film: MovingFilm
  t: number
  until?: number
}

/** How long the runway is taken in a row, at the most. */
export function longestTaken(spans: readonly Span[]): number {
  let [most, from, until] = [0, 0, -Infinity]
  for (const [a, b] of spans.toSorted((x, y) => x[0] - y[0])) {
    if (a > until + GAP_S) from = a
    until = Math.max(until, b)
    most = Math.max(most, until - from)
  }
  return most
}

export interface Shares {
  /** How many of them there may be, one as likely as the other. */
  count: readonly number[]
  patrol: number
  fromParking: number
}

/** When a movement may begin, by where the pilot begins. In seconds of the exercise. */
const LATEST_S = { parking: 1500, arrival: 1100 } as const
const EARLIEST_S = -600
/** The pilot goes from the parking to the holding point: nobody else leaves the parking meanwhile, nor just before. */
const PILOT_TAXIES: Span = [-60, 300]
/** Nor does anybody come back to it, face to face with them. */
const PILOT_ON_TAXIWAY: Span = [-10, 200]
/** Tried again that much later. */
const LATER_S = 15
/** The places nearest to the pilot stay free: for wingmen. */
const FIRST_STAND = -4

/** An arrival is in the circuit sooner than that, in seconds. */
const ARRIVES_S = 600
/** It looks that long before it is on the downwind leg, give or take. */
const ENTERS_S = 90

function filmOf(load: Load, movement: Movement): { film: MovingFilm; flies: Scenario } {
  const [who] = allWho(load([movement]), 'moves')
  return { film: wholeFilm(who!), flies: who!.flies! }
}

/** What the films need to know: the flight with these movements. */
type Load = (movements: Movement[]) => Scenario

/**
 * `says`: when one of them has to name the runway in use, if it must: in seconds. `free`: the names nobody has, with what they fly.
 * `some`: at least one that the pilot hears.
 */
export function drawMovements(load: Load, shares: Shares, { start, pilot, flight, some, says, free }: { start: 'parking' | 'arrival'; /** The one of the pilot, as if they came and went. */ pilot?: Movement; /** The pilot has wingmen: no other patrol comes near them. */ flight: boolean; some: boolean; says?: Span; free: readonly { callsign: Callsign; aircraft: string }[] }, random: () => number): { movements: Movement[]; /** One of them is heard then. */ heard: boolean } {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const names = [...free]
  const count = pick(shares.count)
  /** One of them has to be heard. */
  const wanted = some || says !== undefined
  let found = false
  const all: Movement[] = []
  const taken: { runway: string; uses: Uses }[] = []
  let stand = FIRST_STAND
  const flying: Flying[] = []
  const patrols: Span[] = []
  if (pilot) {
    const film = filmOf(load, pilot).film
    for (let t = 60; t <= ARRIVES_S && !film.gates.length; t += 60) film.upTo(t)
    flying.push({ film, t: 0, until: film.gates[0] && film.gates[0].t + ENTERS_S })
  }
  for (let i = 0; (i < count || (wanted && !found)) && names.length; i++) {
    const [{ callsign, aircraft }] = names.splice(Math.floor(random() * names.length), 1) as [(typeof names)[number]]
    const heard: boolean = wanted && !found
    const wingmen: Wingmen = !heard && !flight && random() < shares.patrol ? pick([1, 3] as const) : 0
    const from: Direction | undefined = random() < shares.fromParking ? undefined : pick(directions)
    const laps = wingmen ? 0 : pick(from ? [0, 0, 1, 2] : [0, 1, 2, 3])
    const then = wingmen ? (from ? 'lands' : 'leaves') : laps === 0 ? (from ? 'lands' : 'leaves') : pick(['lands', 'leaves'] as const)
    const movement: Movement = { callsign, aircraft, t: 0, ...(from && { from }), laps, then, ...(wingmen && { wingmen }), stand: stand - wingmen }
    const { film, flies } = filmOf(load, movement)
    film.upTo(LATER_S)
    const runways = [...new Set([flies.runway, ...(flies.across ? [flies.across.runway] : [])])].map((runway) => ({ runway, uses: usesOf(flies, film, runway) }))
    untilFar(flies, film)
    const named = film.calls.filter((x) => x.text.includes(` ${scenarioAt(flies, film.sessions[Math.floor(x.t)]!.route).runway}`))
    /** The one that the pilot hears names the runway at that second. */
    const at = heard ? (says ?? [10, 120]) : undefined
    const taxiesIn = (t: number) => {
      for (let at = PILOT_ON_TAXIWAY[0]; at < PILOT_ON_TAXIWAY[1]; at += 5) {
        const flight = at >= t ? film.states[at - t] : undefined
        if (flight?.onGround && flight.speedKt > 1 && isOffRunway(flies, flight)) return true
      }
      return false
    }
    /** Near the field, a patrol is the only one. */
    const near: Span | undefined = wingmen ? [film.gates[0]?.t ?? 0, film.states.length] : undefined
    const fits = (t: number) => {
      if (near && patrols.some(([from, to]) => near[0] + t < to + ROOM_S && from < near[1] + t + ROOM_S)) return false
      if (!from && start === 'parking' && t > PILOT_TAXIES[0] && t < PILOT_TAXIES[1]) return false
      if (start === 'parking' && taxiesIn(t)) return false
      if (flying.some((x) => crosses(x, { film, t }))) return false
      return runways.every(({ runway, uses: mine }) => {
        const others = taken.filter((x) => x.runway === runway).map((x) => x.uses)
        const runs = shifted(mine.runway, t)
        return !others.some((x) => meet(x.runway, runs) || meet(x.downwind, shifted(mine.downwind, t))) && longestTaken([...others.flatMap((x) => x.runway), ...runs]) <= MOST_TAKEN_S
      })
    }
    const times: number[] = at
      ? named.map((x) => Math.round(at[0] + random() * (at[1] - at[0]) - x.t)).toSorted(() => random() - 0.5)
      : Array.from({ length: 40 }, (_, k) => k * LATER_S).map(((first) => (k: number) => first + k)(Math.round(EARLIEST_S + random() * (LATEST_S[start] - EARLIEST_S))))
    const t = times.find(fits)
    if (t === undefined) continue
    all.push({ ...movement, t })
    found ||= heard
    if (near) patrols.push([near[0] + t, near[1] + t])
    flying.push({ film, t })
    taken.push(...runways.map(({ runway, uses: mine }) => ({ runway, uses: { runway: shifted(mine.runway, t), downwind: shifted(mine.downwind, t) } })))
    stand -= wingmen + 1
  }
  return { movements: all.toSorted((a, b) => a.t - b.t), heard: found }
}
