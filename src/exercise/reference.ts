import { backToDecision, chooseAction, leaveRadio, messagePassed, skipAhead, startSession, type Session } from './session'
import { stepAt } from './route'
import type { Scenario } from './scenario'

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
