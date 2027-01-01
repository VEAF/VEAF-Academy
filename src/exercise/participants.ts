/**
 * Everybody else who is there: one list, `Scenario.others`, whatever they come for. Each one has a callsign, an aircraft, and a plan
 * with the place where it begins. What was drawn, `Flight`, keeps its own shape: the journals of before still have it.
 * See « Le terrain vivant » in `docs/CONCEPTION.md`.
 */
import type { Direction } from '../data/schema'
import type { Callsign, Flight, Helicopter, Movement, Other, Scenario, Slips, TowerSlips } from './scenario'

type Visitor = NonNullable<Slips['visitor']>

/** What somebody comes for, and where they begin. */
export type Plan =
  /** Touch-and-goes in the circuit, without an end. */
  | { does: 'laps'; before: Other['before'] }
  /** Lands before the pilot, then goes to the parking. With a tower. Where it begins makes the meeting likely: see `lander.ts`. */
  | { does: 'lands'; slips?: TowerSlips; /** It comes from there, from out of the zone. Absent: it has taken off from the runway of the pilot. */ from?: Direction }
  /** Lands on the runway beside the one of the pilot, or takes off from it. `t`: second when its own flight begins, before the first one. See `flown.ts`. */
  | { does: 'beside'; t: number; /** Where it comes from. Absent: it takes off. */ from?: Direction }
  /** Lands before the one that lands before the pilot, who is then number 3. It comes from there, from out of the zone. */
  | { does: 'leads'; from: Direction }
  /** Takes off from the runway of the pilot, before they use it: see `departing.ts`. */
  | { does: 'departs' }
  /** Comes only to make a mistake, once: see `slips.ts`. */
  | { does: 'visits'; when: Visitor['when']; far?: true; deaf?: true }
  /** With a tower, comes or goes: all its flight is known. See `Movement`, `flown.ts` and `passing.ts`. */
  | ({ does: 'passes' } & Omit<Movement, 'callsign' | 'aircraft'>)
  /** Comes and goes: see `Movement`, and `moving.ts`. */
  | ({ does: 'moves' } & Omit<Movement, 'callsign' | 'aircraft'>)
  /** A helicopter, straight to the parking: see `helicopter.ts`. */
  | ({ does: 'toParking' } & Pick<Helicopter, 't' | 'offDeg'>)

export interface Participant<P extends Plan = Plan> {
  callsign: Callsign
  plan: P
  /** What was drawn for this one only. Absent: the type of the others. */
  aircraft?: string
  /** The same flight in its aircraft, when it is not the one of the others: see `theirsOf`. For who flies a whole exercise, its own one: see `flown.ts`. */
  flies?: Scenario
}
export type PlanFor<Does extends Plan['does']> = Extract<Plan, { does: Does }>

/** The participants of this flight. Their order is the same in every list of them. */
export function participantsOf({ others, slips, helicopter, firstSlips, firstFrom, beside, queue, movements = [], controlled }: Pick<Flight, 'others' | 'slips' | 'helicopter' | 'firstSlips' | 'firstFrom' | 'beside' | 'queue' | 'movements'> & { controlled?: boolean }, first?: Callsign): Participant[] {
  const visitor = slips?.visitor
  return [
    ...others.map(({ callsign, before }): Participant => ({ callsign, plan: { does: 'laps', before } })),
    ...(first ? [{ callsign: first, plan: { does: 'lands', ...(firstSlips && { slips: firstSlips }), ...(firstFrom && { from: firstFrom }) } } satisfies Participant] : []),
    ...(beside ? [{ callsign: beside.callsign, aircraft: beside.aircraft, plan: { does: 'beside', t: beside.t, ...(beside.from && { from: beside.from }) } } satisfies Participant] : []),
    ...(queue?.leads && first ? [{ callsign: queue.leads.callsign, aircraft: queue.leads.aircraft, plan: { does: 'leads', from: queue.leads.from } } satisfies Participant] : []),
    ...(queue?.departs ? [{ callsign: queue.departs.callsign, aircraft: queue.departs.aircraft, plan: { does: 'departs' } } satisfies Participant] : []),
    ...movements.map(({ callsign, aircraft, ...plan }): Participant => ({ callsign, aircraft, plan: { does: controlled ? 'passes' : 'moves', ...plan } })),
    ...(visitor ? [{ callsign: visitor.callsign, aircraft: visitor.aircraft, plan: { does: 'visits', when: visitor.when, ...(visitor.far && { far: true }), ...(visitor.deaf && { deaf: true }) } } satisfies Participant] : []),
    ...(helicopter ? [{ callsign: helicopter.callsign, plan: { does: 'toParking', t: helicopter.t, offDeg: helicopter.offDeg } } satisfies Participant] : []),
  ]
}

function omit<T extends object, K extends keyof T>(from: T, key: K): Omit<T, K> {
  const { [key]: gone, ...rest } = from
  void gone
  return rest
}

/** The other way round: what was drawn for them. */
export function drawnOthers(s: Scenario): Pick<Flight, 'others' | 'slips' | 'helicopter' | 'first' | 'firstSlips' | 'firstFrom' | 'beside' | 'queue' | 'movements'> {
  const visitor = whoDoes(s, 'visits')
  const helicopter = whoDoes(s, 'toParking')
  const lander = whoDoes(s, 'lands')
  const beside = whoDoes(s, 'beside')
  const movements = [...allWho(s, 'moves'), ...allWho(s, 'passes')].map(({ callsign, aircraft, plan }) => ({ callsign, aircraft: aircraft!, ...omit(plan, 'does') }))
  const [leads, departs] = [whoDoes(s, 'leads'), whoDoes(s, 'departs')]
  return {
    others: allWho(s, 'laps').map(({ callsign, plan: { before } }) => ({ callsign, before })),
    slips: s.slips && { calls: s.slips.calls, ...(visitor && { visitor: { callsign: visitor.callsign, when: visitor.plan.when, aircraft: visitor.aircraft, ...(visitor.plan.far && { far: true }), ...(visitor.plan.deaf && { deaf: true }) } }) },
    helicopter: helicopter && { callsign: helicopter.callsign, t: helicopter.plan.t, offDeg: helicopter.plan.offDeg },
    first: lander?.callsign.short,
    ...(lander?.plan.slips && { firstSlips: lander.plan.slips }),
    ...(lander?.plan.from && { firstFrom: lander.plan.from }),
    ...(beside && { beside: { callsign: beside.callsign, aircraft: beside.aircraft, t: beside.plan.t, ...(beside.plan.from && { from: beside.plan.from }) } }),
    ...(movements.length && { movements }),
    ...(s.queued && { queue: {
      ...(s.queued === 'close' && { close: true as const }),
      ...(leads && { leads: { callsign: leads.callsign, aircraft: leads.aircraft!, from: leads.plan.from } }),
      ...(departs && { departs: { callsign: departs.callsign, aircraft: departs.aircraft! } }),
    } }),
  }
}

const comesFor = <Does extends Plan['does']>(does: Does) => (x: Participant): x is Participant<PlanFor<Does>> => x.plan.does === does
/** Those who come for that. */
export const allWho = <Does extends Plan['does']>({ others }: Pick<Scenario, 'others'>, does: Does): Participant<PlanFor<Does>>[] => others.filter(comesFor(does))
/** The one who does: there is one at most, but for those who fly laps. */
export const whoDoes = <Does extends Plan['does']>({ others }: Pick<Scenario, 'others'>, does: Does): Participant<PlanFor<Does>> | undefined => others.find(comesFor(does))
/** The one who comes only to make a mistake. Nobody, when the others make none: the pilot could not answer. */
export const visitorOf = (s: Pick<Scenario, 'others' | 'slips'>): Participant<PlanFor<'visits'>> | undefined => s.slips && whoDoes(s, 'visits')
export const whoIs = ({ others }: Pick<Scenario, 'others'>, callsign: string): Participant | undefined => others.find((x) => x.callsign.short === callsign)
