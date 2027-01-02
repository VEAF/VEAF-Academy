/** The real-time engine for the interface: the same one, with what the pilot does written in the journal. */
import * as engine from '../exercise/live'
import { act } from './record'

export * from '../exercise/live'

export function flyFor(...[s, session, seconds, visit, fast = false, voices = true]: Parameters<typeof engine.flyFor>): number {
  let left = seconds
  act(session, { do: 'fly', n: 0, ...(fast && { fast }), ...(!voices && { silent: true }) }, (seen) => {
    let last = session
    left = engine.flyFor(s, session, seconds, (now) => {
      seen((last = now))
      visit(now)
    }, fast, voices)
    return last
  })
  return left
}
export const cutShort: typeof engine.cutShort = (s, session, visit) =>
  act(session, { do: 'cut' }, (seen) => engine.cutShort(s, session, (now) => {
    seen(now)
    visit?.(now)
  }))
export const lineOver: typeof engine.lineOver = (s, session, fast) =>
  act(session, { do: 'heard', ...(fast && { fast }) }, () => engine.lineOver(s, session, fast))
export const speak: typeof engine.speak = (s, session, line, message) =>
  act(session, { do: 'say', line, message }, () => engine.speak(s, session, line, message))
export const reply: typeof engine.reply = (s, session, message) =>
  act(session, { do: 'answer', message }, () => engine.reply(s, session, message))
export const tune: typeof engine.tune = (s, session, to) =>
  act(session, { do: 'tune', ...(to !== undefined && { to }) }, () => engine.tune(s, session, to))
export const change: typeof engine.change = (s, session, radio, preset) =>
  act(session, { do: 'change', radio, preset }, () => engine.change(s, session, radio, preset))
export const comeBack: typeof engine.comeBack = (s, session) => act(session, { do: 'comeBack' }, () => engine.comeBack(s, session))
export const finishNow: typeof engine.finishNow = (s, session) => act(session, { do: 'toReport' }, () => engine.finishNow(s, session))
