/**
 * The pilot flies the last wingman. The flight of the leader is an ordinary flight in real time, as if somebody else had
 * chosen that exercise: the app flies it, and talks in place of the leader. It is the `world` of the pilot. Their own
 * aircraft is the last wingman of that flight, and the only thing that changes there is this: its messages are not said,
 * they are cues for the pilot (see `Cue`), and the leader waits for their words. Pure functions, like the rest of the engine.
 */
import { STEP_S, type FlightState, type Orders } from '../sim/flight'
import { briefingValues, type Side } from './briefing'
import { choicesOf } from './route'
import { dueIntent, isTime, lineNow, lineOver, nextWords, reply, silentS, speak, startLive, tickLive, type LiveSession, type Transmission } from './live'
import { isDeparting, type Scenario } from './scenario'
import { rightReply } from './slips'
import type { Detour } from './traffic'
import { endCue, giveCue, isLastsTurn, takeTurn, wingCallsign, type Cue, type Wingman } from './wingmen'

export interface Led {
  world: LiveSession
  /** How much of its radio log is in the log of the pilot. */
  heard: number
  /** How many sentences of the briefing are said, and the second when the last one ends. */
  briefed: number
  quietT: number
}

export const startLed = (s: Scenario): Led => ({ world: startLive(s.leads!), heard: 0, briefed: 0, quietT: 0 })

/** The leader has finished: nothing moves any more. */
export const isAway = ({ world }: Led): boolean => world.phase !== 'flying'

// --- The leader ------------------------------------------------------------------------------------

/** What the leader says now. They announce what this exercise needs, a break for instance. */
function leaderSays(s: Scenario, world: LiveSession): LiveSession {
  const leads = s.leads!
  const choices = choicesOf(lineNow(leads, world)).map((x) => x.intent)
  const intent = s.exercise.announces?.find((x) => choices.includes(x)) ?? world.intent
  return speak(leads, world, world.lineIndex, nextWords(leads, world, dueIntent(leads, { ...world, intent })), true)
}

/** The next instant of that flight: whoever has something to say says it. */
export function nextLed(s: Scenario, led: Led, fast = false): Led {
  const leads = s.leads!
  let world = tickLive(leads, led.world, fast)
  if (world.phase === 'flying' && !world.onAir && !leaveRoom(leads, world)) {
    if (world.slip && !world.slip.lenient) world = reply(leads, world, rightReply(leads, world.slip, world.flight), true)
    else if (world.flight.t >= led.quietT && isTime(leads, world)) world = leaderSays(s, world)
  }
  return brief(s, { ...led, world })
}

/** On the way to the runway: the briefing of the leader, then those who answer before the pilot. */
export function briefingSaid(s: Scenario, odd?: Side): { callsign: string; text: string }[] {
  const { leader, first, next } = s.texts.briefing!
  const answers = Array.from({ length: s.wingmen - 1 }, (_, i) => i + 2)
  return [
    { callsign: wingCallsign(s, 1), text: s.fill(leader.value, briefingValues(s, odd)) },
    ...answers.map((n) => ({ callsign: wingCallsign(s, n), text: s.fill((n === 2 ? first : next).value, { ...briefingValues(s, odd), number: String(n) }) })),
  ]
}

/** The same, whatever the wind, and however two aircraft take off. */
export const everyBriefingSaid = (s: Scenario): ReturnType<typeof briefingSaid> =>
  (s.wingmen === 1 ? [false, true] : [false]).flatMap((together) => (['gauche', 'droite'] as const).flatMap((odd) => briefingSaid({ ...s, together }, odd)))

function brief(s: Scenario, led: Led): Led {
  const { world } = led
  const seat = world.wing.at(-1)!
  const { t } = world.flight
  if (!isDeparting(s) || seat.phase === 'parked' || seat.cues?.briefing !== undefined || world.onAir || t < led.quietT) return led
  const next = briefingSaid(s)[led.briefed]
  if (!next) return { ...led, world: { ...world, wing: giveCue(world.wing, seat.n, 'briefing', t) } }
  const said: Transmission = { who: 'other', ...next, line: -1, passed: false, t, flight: true }
  return { ...led, briefed: led.briefed + 1, quietT: t + silentS(said), world: { ...world, log: [...world.log, said] } }
}

// --- The pilot -------------------------------------------------------------------------------------

/** On the common frequency, the others leave the pilot this time to begin, in seconds. */
const ROOM_S = 4
const common: readonly Cue[] = ['checkIn', 'break', 'lastTurn']
/** The pilot has something to say there, and somebody has just finished: nobody else begins. */
export function leaveRoom({ seat }: Scenario, { wing, freeSinceT, flight }: LiveSession): boolean {
  const cue = seat && wing.at(-1)!.cue
  return Boolean(cue && common.includes(cue)) && flight.t - (freeSinceT ?? -Infinity) < ROOM_S
}

/**
 * The pilot talks before their cue. The app leaves a pause between two answers, and time slows down while a message is
 * composed: they have heard everybody before them, and it is their turn all the same. Nothing: somebody else comes before.
 */
export function comeForward(s: Scenario, led: Led, cue: Cue): Led | undefined {
  const { world } = led
  const { t } = world.flight
  const seat = world.wing.at(-1)!
  if (seat.cues?.[cue] !== undefined || !isDeparting(s)) return undefined
  const cued = (wing: Wingman[]): Led => ({ ...led, world: { ...world, wing } })
  if (cue === 'briefing') return seat.phase !== 'parked' && led.briefed === briefingSaid(s).length ? cued(giveCue(world.wing, seat.n, cue, t)) : undefined
  return (cue === 'checkIn' || cue === 'runUp') && isLastsTurn(s.leads!, world, cue) ? cued(takeTurn(world.wing, cue, t)) : undefined
}

/** The pilot has said what the leader waits for, or never will. */
export const answered = (led: Led): Led => ({ ...led, world: { ...led.world, wing: endCue(led.world.wing) } })

/** The pilot talks on the common frequency: for the world, it is one more aircraft. Their own log already has it. */
export function sayInWorld(s: Scenario, led: Led, text: string): Led {
  const { world } = led
  const onAir: Transmission = { who: 'other', callsign: wingCallsign(s, s.wingmen + 1), text, line: -1, passed: false, t: world.flight.t }
  return { ...led, heard: world.log.length + 1, world: { ...world, onAir, log: [...world.log, onAir] } }
}

/** On the frequency of the flight, nobody is on air: the leader only waits for the end of the sentence before the next one. */
export const listens = (led: Led, text: string): Led => ({ ...led, quietT: led.world.flight.t + silentS({ text }) })

/** The sentence on the common frequency is heard to its end. */
export const stopTalk = (s: Scenario, led: Led, fast = false): Led => ({ ...led, world: lineOver(s.leads!, led.world, fast) })

/** The leader's own messages are those of another aircraft, and the tower does not talk to the pilot. */
const asHeard = (s: Scenario, { who, text, callsign, t, flight }: Transmission): Transmission => ({
  who: who === 'tower' ? 'tower' : 'other', text, line: -1, passed: false, t, ...(flight && { flight }),
  ...(who !== 'tower' && { callsign: who === 'pilot' ? wingCallsign(s, 1) : callsign }),
})

/** What the pilot has not heard yet. */
export const freshSaid = (s: Scenario, { world, heard }: Led): Transmission[] => world.log.slice(heard).map((x) => asHeard(s, x))

/** The rest of the flight, around the pilot: the leader, then the other wingmen. */
const around = ({ world: { flight, orders, wing } }: Led): Wingman[] => [{ n: 1, phase: 'formation', flight, orders }, ...wing.slice(0, -1)]

interface Follower { flight: FlightState; orders: Orders; wing: readonly Wingman[]; detours: readonly Detour[]; led?: Led }
/** Where the pilot is, in that flight. `led.heard` is up to date: the caller has taken what is new. */
export function placed(led: Led): Follower {
  const { flight, orders } = led.world.wing.at(-1)!
  return { flight, orders, wing: around(led), detours: led.world.detours, led: { ...led, heard: led.world.log.length } }
}

/** In real time: the pilot in that flight, and what they hear of it. */
export function follow(s: Scenario, session: LiveSession, led: Led): LiveSession {
  const fresh = freshSaid(s, led)
  const { onAir } = led.world
  // The same object as in the log: who listens must not hear it twice.
  const now = onAir && (fresh.find((x) => !x.flight && x.t === onAir.t && x.text === onAir.text) ?? session.onAir)
  return { ...session, ...placed(led), onAir: now, log: fresh.length ? [...session.log, ...fresh] : session.log } as LiveSession
}

/** Step by step, nobody says when a sentence is over: it lasts the time to read it. */
export function untilRead(s: Scenario, led: Led): Led {
  const { onAir, flight } = led.world
  return onAir && flight.t - onAir.t >= silentS(onAir) - STEP_S / 2 ? stopTalk(s, led) : led
}
