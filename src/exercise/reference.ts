import { chooseAction, leaveRadio, messagePassed, skipAhead, startSession, type Session } from './session'
import type { Scenario } from './scenario'

/** Flies the whole exercise without a mistake. `atDecision` sees the session before each choice. */
export function flyPerfectly(s: Scenario, atDecision?: (session: Session) => void): Session {
  let session = skipAhead(s, startSession(s))
  while (session.phase !== 'finished') {
    if (session.phase === 'decision') {
      atDecision?.(session)
      const right = s.exercise.steps[session.stepIndex]?.options.find((o) => o.correct)
      if (!right) throw new Error(`Step ${session.stepIndex} has no right answer`)
      session = chooseAction(s, session, right.id)
    } else if (session.phase === 'radio') session = messagePassed(s, session)
    else session = leaveRadio(s, session)
    session = skipAhead(s, session)
  }
  return session
}
