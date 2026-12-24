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

/**
 * The circuit as pilots draw it, for the map: a rectangle around the runway line and the downwind leg. Its
 * four corners, in the order of the flight, from the end of the climb. The crosswind and base legs are where
 * this aircraft flies them. It is a picture: no aircraft follows it.
 */
export function circuitCorners(s: Scenario): [Point, Point, Point, Point] {
  // A lap from the parking, alone: an arrival comes from much further.
  const along = flyPerfectly({ ...s, start: 'parking', others: [], wingmen: 0 }).trail.map((p) => inCircuit(s, p).along)
  const [far, near] = [Math.max(...along), Math.min(...along)]
  const corner = (a: number, out: number) => fromAxis(s.world.runway, a, out * s.circuitSign)
  return [corner(far, 0), corner(far, s.spacingM), corner(near, s.spacingM), corner(near, 0)]
}
