/** The step by step engine for the interface: the same one, with what the pilot does written in the journal. */
import * as engine from '../exercise/session'
import { act } from './record'

export * from '../exercise/session'

export const tick: typeof engine.tick = (s, session, heard) =>
  act(session, { do: 'fly', n: 0, ...(heard && { heard }) }, () => engine.tick(s, session, heard))
export const skipAhead: typeof engine.skipAhead = (s, session, visit) =>
  act(session, { do: 'skip' }, (seen) => engine.skipAhead(s, session, (now) => {
    seen(now)
    visit?.(now)
  }))
export function chooseAction(...[s, session, option]: Parameters<typeof engine.chooseAction>): engine.Session {
  const next = engine.chooseAction(s, session, option)
  return act(session, { do: 'choose', option, ...(next.phase === 'consequence' && { wrong: true }) }, () => next)
}
export const backToDecision: typeof engine.backToDecision = (session) => act(session, { do: 'retry' }, () => engine.backToDecision(session))
export const messageMissed: typeof engine.messageMissed = (session, text, flight, nth) =>
  act(session, { do: 'missed', text, flight, nth }, () => engine.messageMissed(session, text, flight, nth))
export const messageAsked: typeof engine.messageAsked = (s, session, message, nth) =>
  act(session, { do: 'missed', text: message.text, nth, asked: true }, () => engine.messageAsked(s, session, message, nth))
export const messagePassed: typeof engine.messagePassed = (s, session, intent, text) =>
  act(session, { do: 'passed', intent, text }, () => engine.messagePassed(s, session, intent, text))
export const answerOther: typeof engine.answerOther = (s, session, message) =>
  act(session, { do: 'answer', message }, () => engine.answerOther(s, session, message))
export function keepQuiet(...[s, session]: Parameters<typeof engine.keepQuiet>): engine.Session {
  const next = engine.keepQuiet(s, session)
  return act(session, { do: 'quiet', ...(next.heard?.told === 'silent' && { wrong: true }) }, () => next)
}
export const leaveRadio: typeof engine.leaveRadio = (s, session) => act(session, { do: 'next' }, () => engine.leaveRadio(s, session))
export const comeBack: typeof engine.comeBack = (s, session) => act(session, { do: 'comeBack' }, () => engine.comeBack(s, session))
