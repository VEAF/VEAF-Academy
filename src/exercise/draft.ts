/** The message that the pilot prepares in real time, and how it comes back when they try it again. */
import type { FlightState } from '../sim/flight'
import { liveFilm, retryIndex, type Moment } from './history'
import { nextMessage, stillToSay, type Fault, type LiveSession, type Message } from './live'
import type { Scenario } from './scenario'

/**
 * `index` stays the same if the exchange moves on meanwhile: the pilot says what they have prepared, on time or not.
 * `at`: where the aircraft was, for a list that does not change. With `message`, the sentence is ready and waits to be sent.
 */
export interface Draft {
  /** Nothing: the pilot has passed every message, and can only answer somebody. */
  index?: number
  at: FlightState
  /** An answer to another aircraft, not the pilot's own message. */
  toOther: boolean
  /** To the wingmen, on the frequency of the flight. Otherwise, on the common one. */
  toFlight?: true
  /** Second of flight when the pilot began this answer: their own message may have been ready for long. */
  replyT?: number
  /** The labels placed, for each of the two. */
  chosen: string[]
  reply: string[]
  /** Their own sentence, ready before they answered somebody else. */
  own?: Message
  message?: Message
}

/** What the pilot was preparing for the message of this mistake, when it is one of silence. Their own one may wait behind an answer. */
export function draftFor(now: Draft, { line, slip }: Fault): Draft | undefined {
  if (slip) return now.toOther ? now : undefined
  return line === now.index ? { ...now, toOther: false } : undefined
}

/**
 * Where to try a message again: when the pilot began to prepare it, with the same labels in place. One that nobody
 * prepared has nothing to bring back: a little before it was due. Nor has one that is no longer in the flight, once the
 * pilot has gone another way.
 */
export function tryAgain(s: Scenario, film: Moment<LiveSession>[], { id, backToT, message }: Fault, draft?: Draft): { index: number; draft?: Draft } {
  if (!draft) return { index: retryIndex(film, backToT) }
  const began = draft.toOther ? (draft.replyT ?? draft.at.t) : draft.at.t
  // Never sent: the time that is left must be enough.
  const index = retryIndex(film, message ? began : Math.min(began, backToT))
  const { session } = liveFilm.resumeFrom(film, index).at(-1)!
  if (draft.toOther) {
    const next = nextMessage(s, session)
    const same = next === draft.index
    return { index, draft: { ...draft, index: next, message: undefined, ...(!same && { chosen: [], own: undefined }) } }
  }
  const line = id && stillToSay(s, session, id)
  return line === undefined ? { index: retryIndex(film, backToT) } : { index, draft: { ...draft, index: line, message: undefined } }
}
