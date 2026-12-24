import { backToDecision, chooseAction, leaveRadio, messagePassed, skipAhead, startSession, type Session } from './session'
import { stepAt } from './route'
import { inCircuit, type Scenario } from './scenario'
import { fromAxis, type Point } from '../sim/geo'

/** Flies the rest of the exercise without a mistake. `visit` sees everything that happens. */
export function flyOn(s: Scenario, session: Session, visit?: (session: Session) => void): Session {
  const now = (next: Session) => {
    session = next
    visit?.(next)
  }
  while (session.phase !== 'finished') {
    if (session.phase === 'decision') {
      const right = stepAt(s, session.route, session.stepIndex).options.find((o) => o.correct)
      if (!right) throw new Error(`Step ${session.stepIndex} has no right answer`)
      now(chooseAction(s, session, right.id))
    } else if (session.phase === 'correction') now(backToDecision(session))
    else if (session.phase === 'radio') now(messagePassed(s, session))
    else if (session.phase === 'radioDone') now(leaveRadio(s, session))
    else session = skipAhead(s, session, visit)
  }
  return session
}

/** Flies the whole exercise without a mistake. `atDecision` sees the session before each choice. */
export function flyPerfectly(s: Scenario, atDecision?: (session: Session) => void): Session {
  const start = startSession(s)
  if (start.phase === 'decision') atDecision?.(start)
  return flyOn(s, start, (session) => session.phase === 'decision' && atDecision?.(session))
}

const flights = new WeakMap<Scenario, Point[]>()

/** The last lap of the exercise from the parking, alone and without wind, as the model flies it: from the runway line and back to it. */
function lapOf(s: Scenario): Point[] {
  const known = flights.get(s)
  if (known) return known
  const calm: Scenario = { ...s, start: 'parking', others: [], wingmen: 0, world: { ...s.world, wind: { ...s.world.wind, kt: 0 } } }
  const { trail } = flyPerfectly(calm)
  const out = trail.map((p) => inCircuit(s, p).out)
  const downwind = out.findLastIndex((x) => x > s.spacingM / 2)
  const from = out.findLastIndex((x, i) => i < downwind && x < ON_LINE_M)
  const to = out.findIndex((x, i) => i > downwind && x < ON_LINE_M)
  const lap = trail.slice(from, to + 1).map(({ x, y }) => ({ x, y }))
  flights.set(s, lap)
  return lap
}
const ON_LINE_M = 5

/**
 * The circuit, for the map: the way of the aircraft itself, with its round turns, closed by the runway line. It is a
 * picture: no aircraft follows it, and the wind moves them away from it.
 */
export const circuitOutline = (s: Scenario): Point[] => lapOf(s)

/** The four corners around it, in the order of the flight, from the end of the climb: where its legs are. */
export function circuitCorners(s: Scenario): [Point, Point, Point, Point] {
  const along = lapOf(s).map((p) => inCircuit(s, p).along)
  const [far, near] = [Math.max(...along), Math.min(...along)]
  const corner = (a: number, out: number) => fromAxis(s.world.runway, a, out * s.circuitSign)
  return [corner(far, 0), corner(far, s.spacingM), corner(near, s.spacingM), corner(near, 0)]
}
