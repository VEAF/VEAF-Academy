import { describe, expect, it } from 'vitest'
import { shuffled } from '../src/exercise/session'
import { offeredAt } from '../src/exercise/direction'
import { isAbout, tryAgain, type Draft } from '../src/exercise/draft'
import { liveFilm, type Moment } from '../src/exercise/history'
import { compose, labels, lineOver, nextMessage, pilotLine, reply, rightMessage, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { callsignOf, loadScenario } from '../src/exercise/scenario'
import { composeReply, replyLabels } from '../src/exercise/slips'

const s = loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [], slips: { calls: {} } as never })

/** Flies to this second, and keeps the film. */
function flyTo(film: Moment<LiveSession>[], t: number): LiveSession {
  let x = film.at(-1)!.session
  while (x.flight.t < t && x.phase === 'flying') {
    x = x.onAir && x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    keep(film, x)
  }
  return x
}
const keep = (film: Moment<LiveSession>[], x: LiveSession) => void film.splice(0, film.length, ...liveFilm.record(film, x))
const offered = (x: LiveSession, { index, at }: Draft) => shuffled(labels(s, offeredAt(s, pilotLine(s, index!, wholeRouteOf(s, x)), at)), 7)
const back = (film: Moment<LiveSession>[], index: number) => liveFilm.resumeFrom(film, index).at(-1)!.session

/** The contact has passed, and the pilot prepares their next message from the second 12 on. */
function preparing() {
  const film = liveFilm.record([], startLive(s))
  const first = film[0]!.session
  keep(film, speak(s, first, nextMessage(s, first)!, rightMessage(s, pilotLine(s, 0))))
  const x = flyTo(film, 12)
  const draft: Draft = { index: nextMessage(s, x), at: x.flight, toOther: false, chosen: [], reply: [] }
  return { film, x, draft }
}

describe('a message to try again', () => {
  it('comes back where the pilot began it, with its labels in their order, even from a sentence that was ready', () => {
    const { film, x, draft } = preparing()
    const chosen = offered(x, draft).slice(0, 3)
    const message = compose(s, pilotLine(s, draft.index!), chosen)
    // Kept ready for a while, then sent.
    const sent = speak(s, flyTo(film, 25), draft.index!, message)
    keep(film, sent)
    const fault = sent.faults.at(-1)!
    expect(fault.kind).toBe('wrong')
    flyTo(film, 40)

    const again = tryAgain(film, fault, { ...draft, chosen, message })
    const now = back(film, again.index)
    expect(now.flight.t).toBeGreaterThan(10.9)
    expect(now.flight.t).toBeLessThanOrEqual(12)
    expect(again.draft).toMatchObject({ chosen, toOther: false, index: draft.index })
    expect(again.draft!.message).toBeUndefined()
    // The same labels under the same digits, and the mistake still counts.
    expect(offered(now, again.draft!)).toEqual(offered(x, draft))
    expect(nextMessage(s, now)).toBe(draft.index)
    expect(now.faults).toEqual([fault])
  })
  it('has nothing to bring back when nobody prepared it', () => {
    const { film } = preparing()
    const late = flyTo(film, 200).faults[0]!
    expect(late.kind).toBe('late')
    const again = tryAgain(film, late)
    expect(again.draft).toBeUndefined()
    expect(back(film, again.index).flight.t).toBeLessThanOrEqual(late.backToT)
  })
  it('is kept too when its time ends before it is sent, with enough time left', () => {
    const { film, draft } = preparing()
    const late = flyTo(film, 200).faults[0]!
    expect(isAbout(draft, late)).toBe(true)
    expect(isAbout({ ...draft, index: draft.index! + 1 }, late)).toBe(false)
    expect(isAbout({ ...draft, toOther: true }, late)).toBe(false)
    const slow = { ...draft, at: { ...draft.at, t: late.flight.t - 1 }, chosen: ['Archer'] }
    const again = tryAgain(film, late, slow)
    expect(again.draft!.chosen).toEqual(['Archer'])
    expect(back(film, again.index).flight.t).toBeLessThanOrEqual(late.backToT)
  })
  it('works for an answer to another aircraft: its own beginning counts, not the one of the message that waits', () => {
    const { film, draft } = preparing()
    const x = flyTo(film, 20)
    const parts = replyLabels(s, callsignOf({ name: 'Ninja' }).short).slice(0, 2)
    const sent = reply(s, flyTo(film, 26), composeReply(s, parts, 'Ninja'))
    keep(film, sent)
    const own = rightMessage(s, pilotLine(s, draft.index!))
    const again = tryAgain(film, sent.faults.at(-1)!, { ...draft, toOther: true, replyT: x.flight.t, reply: parts, own })
    expect(again.draft).toMatchObject({ toOther: true, reply: parts, own })
    expect(Math.abs(back(film, again.index).flight.t - 20)).toBeLessThan(1.1)
  })
})
