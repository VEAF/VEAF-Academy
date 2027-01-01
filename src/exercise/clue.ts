/** Without the weather, the runway in use comes from the others on the frequency: which message gave it. */
import { runwayNumber, type Scenario } from './scenario'

type Heard = readonly { who: string; callsign?: string; text: string; unheard?: true }[]

/** The last message of another aircraft that named the runway in use. Nothing: the pilot has the weather, or nobody has said it yet. */
export function runwayClue(s: Scenario, log: Heard): { who: string; what: string } | undefined {
  if (s.weatherKnown) return undefined
  // Beside each other, two runways are in use together: the number is what the pilot has to know.
  const named = new RegExp(`\\b${s.parallel ? runwayNumber(s.runway) : s.runway}\\b`)
  const { callsign, text } = log.findLast((x) => x.who === 'other' && !x.unheard && x.callsign?.split(' ')[0] !== s.callsign.short && named.test(x.text)) ?? {}
  const what = text?.replace(/\.$/, '').split(', ').find((x) => named.test(x))
  return callsign && what ? { who: callsign, what } : undefined
}

/** An explanation about the runway in use quotes the message that gave it. The others stay as they are, and all of them without such a message. */
export function withClue<T extends string | undefined>(s: Scenario, why: T, log: Heard = []): T | string {
  const clue = why && s.texts.runwayClue && runwayClue(s, log)
  if (!why || !clue) return why
  const { value, instead } = s.texts.runwayClue!
  const says = s.fill(value, clue)
  return instead.map(s.interpolate).reduce<string>((all, x) => all.replace(x, () => says), s.interpolate(why))
}
