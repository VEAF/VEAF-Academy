/**
 * A pilot at the holding point may tell the others that they wait: « j'ai visuel sur un appareil en base, je maintiens
 * point d'attente 07 ». Never due, and never asked for. Real time only: step by step, the app waits in place of the pilot.
 */
import type { Detour } from './traffic'
import type { PilotLine } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { compose, type LiveSession, type Message } from './live'
import { hasWords, HOLDING_POINT_M, inCircuit, othersOf, type Scenario } from './scenario'
import { visitorOf, whoDoes } from './participants'
import { legsTaken, runwayTaken, waitsOnGroundFor, type Blocker, type Where } from './spacing'

/** The legs that a pilot may name. Once on the runway, an aircraft has already passed. */
export const waitLegs = ['downwind', 'base', 'final'] as const satisfies readonly Where[]
type Leg = (typeof waitLegs)[number]
type Waiting = NonNullable<PilotLine['waiting']>

/** With nobody else around, there is nobody to wait for. */
export const mayWait = (s: Scenario, line: PilotLine): line is PilotLine & { waiting: Waiting } => line.waiting !== undefined && (whoDoes(s, 'laps') ?? whoDoes(s, 'moves') ?? visitorOf(s)) !== undefined

const onLeg = (s: Scenario, text: string, leg: Where) => text.replaceAll('{where}', s.texts.where?.[leg] ?? '')
const elementsOn = (s: Scenario, { waiting }: { waiting: Waiting }, leg: Where) => waiting.elements.map((x) => ({ ...x, text: onLeg(s, x.text, leg) }))

/** The labels for these legs, in order. */
export const waitLabels = (s: Scenario, line: PilotLine & { waiting: Waiting }, legs: readonly Where[] = waitLegs): string[] =>
  [...new Set(legs.flatMap((leg) => elementsOn(s, line, leg).map((x) => s.interpolate(x.text))))]

/** This message, as a line of its own. The labels of the other one do not belong in it. */
function asLine(s: Scenario, { waiting, ...line }: PilotLine & { waiting: Waiting }, leg: Where): PilotLine {
  const known = line.elements.filter((x) => x.block === 'station' || x.block === 'self')
  return { ...line, elements: [...known, ...elementsOn(s, { waiting }, leg)], traps: [...waiting.traps, ...line.traps], ...(waiting.extra && { extra: [...waiting.extra, ...(line.extra ?? [])] }) }
}

/** The message made of these labels, if it is this one. */
export function composeWait(s: Scenario, line: PilotLine, parts: string[]): Message | undefined {
  if (!line.waiting) return undefined
  const mine = { ...line, waiting: line.waiting }
  if (!waitLabels(s, mine).some((x) => parts.includes(x))) return undefined
  // What they say about the leg is what differs from one leg to the other.
  const said = waitLegs.filter((leg) => elementsOn(s, mine, leg).some((x) => x.block === 'situation' && parts.includes(s.interpolate(x.text))))
  const message = compose(s, asLine(s, mine, said[0] ?? 'base'), parts)
  const waits = { waits: said[0] ?? 'base' }
  if (said.length < 2) return { ...message, ...waits }
  return { ...message, ...waits, problems: { missing: [], order: false, ...message.problems, whys: [...(message.problems?.whys ?? []), line.waiting.oneLeg] } }
}

export function waitSentence(s: Scenario, line: PilotLine & { waiting: Waiting }, leg: Where): Message {
  const { elements } = asLine(s, line, leg)
  return { text: `${elements.map((x) => ('text' in x ? s.interpolate(x.text) : '')).join(', ')}.`, waits: leg }
}

/** What the list adds: the leg of the aircraft that has the runway, and another one. Always there, or it would tell the pilot that somebody comes. */
export function waitOffer(s: Scenario, line: PilotLine, session: LiveSession, at: FlightState): { sentences: Message[]; labels: string[] } | undefined {
  if (!mayWait(s, line)) return undefined
  const here = waitsOnGroundFor(s, at, session.detours)[0]?.where
  const leg: Leg = waitLegs.find((x) => x === here) ?? 'base'
  const legs = [leg, leg === 'base' ? 'final' : 'base'] as const
  return { sentences: legs.map((x) => waitSentence(s, line, x)), labels: waitLabels(s, line, legs) }
}

/** Is it true, now or when the pilot began to prepare it? `blocker`: who has the runway. `why`: the leg is wrong, or the aircraft has left the holding point. `advice`: useless, but not wrong. */
export function judgeWait(s: Scenario, session: LiveSession, { waiting }: PilotLine, { waits, begun, problems }: Message): { blocker?: Blocker; why?: string; advice?: string } {
  if (!waiting || !waits) return {}
  const { flight, detours, log } = session
  const moments = [flight, ...(begun ? [begun] : [])]
  if (!moments.some((x) => x.onGround && Math.abs(inCircuit(s, x).out) >= HOLDING_POINT_M)) return { why: waiting.gone }
  const blocker = moments.flatMap((x) => waitsOnGroundFor(s, x, detours))[0]
  if (!blocker) return { advice: waiting.free }
  if (!moments.some((x) => legsTaken(s, x, detours).includes(waits))) return { blocker, why: s.fill(waiting.wrongLeg, { other: blocker.callsign, where: s.texts.where![blocker.where]! }) }
  return { blocker, ...(!problems && log.some((x) => x.waitsFor === blocker.callsign) && { advice: s.fill(waiting.again, { other: blocker.callsign }) }) }
}

/** « Je m'aligne et j'attends », when nobody is on the runway, now or when the pilot began to prepare it: right, but useless. Why. */
export function waitsForNobody(s: Scenario, line: PilotLine, said: string | undefined, detours: readonly Detour[], ...moments: FlightState[]): string | undefined {
  const words = said === undefined ? undefined : line.elements.flatMap(othersOf).find((x) => x.whenFree && hasWords(s, said, x.text))
  return words?.whenFree && !moments.some((x) => runwayTaken(s, x, detours)) ? s.interpolate(words.whenFree) : undefined
}
