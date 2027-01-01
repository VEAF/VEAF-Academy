/**
 * Listening only: the pilot is on the parking, with the radio on, and nothing to say. They hear a part of what the others say, then tell the
 * runway in use, how many are flying, and where each one is. The answers come from the words that were heard, never from the chart: a part is
 * only kept if its words are enough, and if each aircraft really is where it has said. Pure functions: no clock, no randomness.
 */
import type { FlightState } from '../sim/flight'
import type { Exchange } from './corrections'
import { talksToTower } from './lander'
import { silentS } from './live'
import { startOrders } from './orders'
import { whoIs } from './participants'
import { firstStep } from './route'
import { runwayDirections, runwayNumber, startState, type Scenario } from './scenario'
import type { Said } from './session'
import { makeWay, othersStart } from './slips'
import { isOffRunway, nextCall, othersAt, outOfSight, type Detour, type OtherNow } from './traffic'
import { legNow } from './turn'

/** Where an aircraft may be, in the order of the list that the pilot chooses from. */
export const placeNames = ['ground', 'climb', 'downwind', 'base', 'final', 'arrival', 'initial', 'left'] as const
export type Place = (typeof placeNames)[number]
/** In flight, and still on the frequency. */
export const isFlying = (place: Place): boolean => place !== 'ground' && place !== 'left'

/** What one pilot says, and the answer of the tower if there is one. */
type Talk = Said[]

/** All that is said on the frequency, when the pilot has nothing to do with it. */
interface Frequency {
  talks: readonly Talk[]
  detours: readonly Detour[]
}

/** As in the real-time mode: two messages do not touch each other. */
const BETWEEN_S = 0.5
/** A call that could not be made is dropped after that long. */
const STALE_S = 8
/** Precise enough to hear them, and five times faster than the steps of the simulation. */
const LOOKS_EVERY_S = 0.5
/** A part of this is enough. Chosen for the exercise. */
export const LASTS_S = 900

/** Everything said from the first second. */
export function frequencyOf(s: Scenario, untilT = LASTS_S): Frequency {
  const ground = startState(s)
  let state: Parameters<typeof makeWay>[1] = { slips: [], owed: [], detours: othersStart(s, true), orders: startOrders(s), wing: [], route: [firstStep(s)] }
  const talks: Talk[] = []
  let freeT = 0
  let heardT = 0
  const say = (exchange: readonly (Exchange[number] & { callsign?: string })[], t: number, goesOn = false) => {
    const said: Said[] = []
    for (const { who, text, callsign } of exchange) {
      said.push({ who, text, t, ...(who === 'other' && { callsign }) })
      t += silentS({ text }) + BETWEEN_S
    }
    if (goesOn && talks.length) talks.at(-1)!.push(...said)
    else talks.push(said)
    freeT = t
  }
  for (let n = 0; n * LOOKS_EVERY_S < untilT; n++) {
    const t = n * LOOKS_EVERY_S
    // Nobody waits for the pilot, who does not move.
    const flight = outOfSight({ ...ground, t })
    state = makeWay(s, state, flight) ?? state
    if (t < freeT) continue
    const [owed, ...later] = state.owed
    if (owed) {
      state = { ...state, owed: later }
      say([{ who: 'other', text: owed.text, callsign: owed.callsign }], t)
      continue
    }
    const call = nextCall(s, Math.max(heardT, t - STALE_S), { flight, orders: state.orders }, state.detours)
    if (call) {
      heardT = call.t
      // « Bengal 2. »: the members of a flight answer their leader.
      say([{ who: 'other', text: call.text, callsign: call.callsign }], t, !call.step && talks.at(-1)?.[0]?.callsign === call.callsign)
      continue
    }
    const exchange = talksToTower(s, t, state.detours, talks.flat())
    if (exchange) say(exchange.exchange.map((x) => ({ ...x, callsign: exchange.callsign })), t)
  }
  return { talks, detours: state.detours }
}

// --- What the words tell -----------------------------------------------------------------------------

/** What a pilot says of their place, at the beginning of a call. `undefined`: they are about to be somewhere else, so nobody asks for it. */
const says: readonly [RegExp, Place | undefined][] = [
  [/^(bonjour, )?(un|deux|quatre) .*au parking|^au parking|^(je|on) roule|^point d'attente|^piste dégagée/, 'ground'],
  [/^aligné|^360|^circuit blanc|^dernier virage|^break|^prêt/, undefined],
  [/^airborne|^(je|on) reste dans le circuit|^(je|on) rappelle (en sortie de zone|au point de sortie)/, 'climb'],
  [/^(début de )?vent arrière/, 'downwind'],
  [/^base/, 'base'],
  [/^finale/, 'final'],
  [/^initial/, 'initial'],
  [/^(je|on) quitte la zone|^au point de sortie/, 'left'],
  [/à \d+ minutes? de vos installations|^(un|deux|quatre) .*au point d'entrée/, 'arrival'],
]
/** An answer to the tower that moves the aircraft. The others repeat where it will call back: it is not there yet. */
const MOVES = /(je|on) décolle|on s'aligne|je m'aligne/i
const LEAVES = /(je|on) quitte la fréquence/i

export interface Known {
  callsign: string
  /** Nothing: between two places. */
  place?: Place
  /** The message that tells it. */
  by?: Said
}

/** What the pilot knows of each one who has talked, in the order of their first message. */
export function placesHeard(s: Scenario, heard: readonly Said[]): Known[] {
  const all = new Map<string, Known>()
  for (const said of heard) {
    if (said.who !== 'other' || !said.callsign) continue
    const [callsign] = said.callsign.split(' ') as [string]
    const now: Known = all.get(callsign) ?? { callsign }
    all.set(callsign, now)
    const words = said.text.replace(`${s.airfield.station}, `, '')
    const body = words.startsWith(`${callsign}, `) ? words.slice(callsign.length + 2).replace(/\.$/, '') : undefined
    const known = body === undefined ? undefined : says.find(([x]) => x.test(body))
    if (known) all.set(callsign, { callsign, place: known[1], by: said })
    else if (LEAVES.test(words) && now.place !== 'ground') all.set(callsign, { callsign, place: 'left', by: said })
    // The members of a flight have their own words in a break, and who takes off is soon elsewhere.
    else if (MOVES.test(words) || words.startsWith(`${callsign} `)) all.set(callsign, { callsign, by: said })
  }
  return [...all.values()]
}

/** The numbers of the runways, one for each way. Of two runways side by side, the number is the same. */
export const runwayNumbers = (s: Scenario): string[] => [...new Set(runwayDirections(s.airfield).map((x) => runwayNumber(x.name)))].toSorted()
/** The first message that names the runway in use. */
export const runwayHeard = (s: Scenario, heard: readonly Said[]): Said | undefined => heard.find((x) => new RegExp(`\\b${runwayNumber(s.runway)}\\b(?! (degrés|nœuds|pieds|ft))`).test(x.text))

/** Is this aircraft really where it has said? */
function isThere(s: Scenario, { callsign, place }: Known, others: readonly OtherNow[]): boolean {
  const crew = others.filter((x) => x.callsign === callsign)
  const it = crew.find((x) => !x.member)
  if (place === 'left') return crew.every((x) => !x.flight.onGround)
  if (!it || !place) return false
  const flies = whoIs(s, callsign)!.flies!
  const own = [flies, flies.across].find((x) => x?.runway === it.on) ?? flies
  const is = ({ onGround }: FlightState) => onGround && isOffRunway(own, it.flight)
  if (place === 'ground') return crew.every((x) => is(x.flight))
  if (crew.some((x) => x.flight.onGround)) return false
  const leg = legNow(own, it.flight)
  return place === 'downwind' || place === 'base' || place === 'final' ? leg === place : leg === undefined
}

// --- The part that the pilot hears --------------------------------------------------------------------

/** What the pilot hears, and what there is to answer. */
export interface Excerpt {
  heard: readonly Said[]
  runway: string
  runwayBy: Said
  flying: number
  places: readonly Required<Known>[]
  /** When the questions come, in seconds of the simulation. */
  endT: number
  /** Where everybody is then. */
  others: readonly OtherNow[]
}

/** How many calls, with their answers, and how many callsigns. Chosen for the exercise. */
const CALLS = { min: 4, max: 9 }
const CALLSIGNS = { min: 2, max: 4 }
/** The questions come that long after the last word. */
const AFTER_S = 1
const LONGEST_S = 480
/** The first place of an aircraft that comes from far away, in metres: nobody has to know of it before it talks. */
const NEAR_M = 20_000

/** Every part of these minutes that is enough to answer all the questions. */
export function excerptsOf(s: Scenario, { talks, detours }: Frequency = frequencyOf(s)): Excerpt[] {
  const numbered = runwayNumber(s.runway)
  return talks.flatMap((last, end) => {
    const said = last.at(-1)!
    const endT = said.t + silentS(said) + AFTER_S
    const before = placesHeard(s, talks.slice(0, end + 1).flat())
    const hasLeft = new Set(before.filter((x) => x.place === 'left').map((x) => x.callsign))
    // What comes later is not known yet.
    const others = othersAt(s, endT, detours.filter((x) => x.t <= endT))
    return Array.from({ length: CALLS.max - CALLS.min + 1 }, (_, i) => end - CALLS.min - i + 1).flatMap((begin): Excerpt[] => {
      const first = talks[begin]
      if (begin < 0 || !first || endT - first[0]!.t > LONGEST_S) return []
      const heard = talks.slice(begin, end + 1).flat()
      const places = placesHeard(s, heard)
      const runwayBy = runwayHeard(s, heard)
      if (!runwayBy || places.length < CALLSIGNS.min || places.length > CALLSIGNS.max || !places.every((x) => isThere(s, x, others))) return []
      // Nobody near the airfield that the pilot has not heard, but for who was already on their way out.
      const silent = others.some(({ callsign, flight }) => !flight.onGround && !hasLeft.has(callsign) && Math.hypot(flight.x, flight.y) < NEAR_M && !places.some((x) => x.callsign === callsign))
      const flying = places.filter((x) => isFlying(x.place!)).length
      return silent || !flying ? [] : [{ heard, runway: numbered, runwayBy, flying, places: places as Required<Known>[], endT, others }]
    })
  })
}

// --- The playback -------------------------------------------------------------------------------------

/** Somebody flies a whole leg without a word: the pilot does not wait for that long. In seconds, in the same exchange and between two calls. */
const PAUSE_S = { answer: 0.6, call: 4, longest: 8 }
/** The silence before this message, in seconds: the real one, but never long. */
export function silenceBefore(heard: readonly Said[], index: number): number {
  const [before, now] = [heard[index - 1], heard[index]!]
  if (!before) return 2
  const real = now.t - before.t - silentS(before)
  return real < 1 ? PAUSE_S.answer : Math.min(Math.max(real, PAUSE_S.call), PAUSE_S.longest)
}

// --- The answers --------------------------------------------------------------------------------------

export interface Answers {
  runway?: string
  flying?: number
  places: Readonly<Record<string, Place | undefined>>
}
export const rightOnes = ({ runway, flying, places }: Excerpt, given: Answers): { runway: boolean; flying: boolean; places: boolean[] } => ({
  runway: given.runway === runway, flying: given.flying === flying, places: places.map((x) => given.places[x.callsign] === x.place),
})
