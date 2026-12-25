import { describe, expect, it } from 'vitest'
import { decisionOf, grouped, marksOf, momentAt, places, record, resumeFrom, skippedSteps, toTheEnd, type Moment } from '../src/exercise/history'
import { loadScenario } from '../src/exercise/scenario'
import {
  backToDecision, chooseAction, leaveRadio, messageMissed, messagePassed, skipAhead, startSession, type Session,
} from '../src/exercise/session'

const s = loadScenario('tour-de-piste')

/** Flies the whole circuit. One wrong action at this step, and one wrong message at the first one. */
function flyFilm(wrongStep?: number, film: Moment[] = []): Moment[] {
  let session: Session = film.at(-1)?.session ?? startSession(s)
  let wrong = wrongStep !== undefined
  let missed = !wrong
  const add = (next: Session) => {
    session = next
    film = record(film, next)
  }
  add(session)
  while (session.phase !== 'finished') {
    const { options } = s.exercise.steps[session.stepIndex]!
    if (session.phase === 'decision') {
      const mistake = wrong && session.stepIndex === wrongStep
      if (mistake) wrong = false
      add(chooseAction(s, session, options.find((o) => o.correct !== mistake)!.id))
    } else if (session.phase === 'correction') add(backToDecision(session))
    else if (session.phase === 'radio' && !missed) {
      missed = true
      add(messageMissed(session, 'Kobuleti, erreur.'))
    } else if (session.phase === 'radio') add(messagePassed(s, session))
    else if (session.phase === 'radioDone') add(leaveRadio(s, session))
    else skipAhead(s, session, add)
  }
  return film
}

describe('the film of an exercise', () => {
  const film = flyFilm(4)
  const where = places(film)

  it('keeps every second of the flight, even when the pilot skips ahead', () => {
    const gaps = film.slice(1).map((m, i) => m.at - film[i]!.at)
    expect(Math.min(...gaps)).toBeGreaterThan(0)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(3)
  })

  it('never goes back on the bar, and ends at its end', () => {
    expect(where[0]).toBe(0)
    expect(where.at(-1)).toBe(film.at(-1)!.session.route.length)
    where.slice(1).forEach((place, i) => expect(place).toBeGreaterThan(where[i]!))
  })

  it('marks each mistake once, where it was made', () => {
    const errors = film.filter((m) => m.error).map((m) => `${m.session.stepIndex} ${m.session.phase}`)
    expect(errors).toEqual(['0 radio', '4 consequence'])
  })

  it('finds a moment from its place, and the decision of each step', () => {
    where.forEach((place, i) => expect(momentAt(where, place)).toBe(i))
    film.at(-1)!.session.route.forEach((_, i) => {
      const { session } = film[decisionOf(film, i)!]!
      expect([session.stepIndex, session.phase]).toEqual([i, 'decision'])
    })
  })

  it('begins each step at its decision: the take-off is not yet the crosswind leg', () => {
    film.at(-1)!.session.route.forEach((_, i) => expect(where[decisionOf(film, i)!]).toBe(i))
  })
})

describe('the marks of the time bar', () => {
  const film = flyFilm(4)
  const marks = marksOf(film, (x) => Boolean(x.refused))

  it('gives a message in error its red mark only, and every other message one mark', () => {
    const errors = marks.filter((x) => x.kind === 'error')
    expect(errors.map((x) => x.said?.text)).toEqual(['Kobuleti, erreur.', undefined])
    expect(marks.filter((x) => x.said?.text === 'Kobuleti, erreur.')).toHaveLength(1)
    const said = film.at(-1)!.session.log
    expect(marks.filter((x) => x.said).map((x) => x.said!.text)).toEqual(said.map((x) => x.text))
    for (const x of marks) if (x.kind !== 'error') expect(x.kind).toBe(x.said!.who === 'pilot' ? 'sent' : 'received')
  })
  it('does not say that the pilot sent what the app said for them', () => {
    const jumped = marksOf(toTheEnd(s, film.slice(0, 1)), (x) => Boolean(x.refused))
    expect(jumped.filter((x) => x.kind === 'sent')).toEqual([])
  })
  it('puts together the marks that are too close to be told apart', () => {
    const at = [0.5, 0.1, 0.11, 0.13, 0.52].map((x) => ({ at: x }))
    expect(grouped(at, 0.025).map((group) => group.map((x) => x.at))).toEqual([[0.1, 0.11], [0.13], [0.5, 0.52]])
  })
})

describe('going back', () => {
  const film = flyFilm(4)

  it('can fly again from any kind of moment, up to the end', () => {
    const phases = new Set<string>()
    film.forEach((m, i) => {
      if (phases.has(m.session.phase)) return
      phases.add(m.session.phase)
      expect(flyFilm(undefined, resumeFrom(film, i)).at(-1)!.session.phase).toBe('finished')
    })
    expect([...phases].sort()).toEqual(['consequence', 'correction', 'decision', 'finished', 'flying', 'radio', 'radioDone'])
  })

  it('keeps the mistakes in the score, without marking a new one', () => {
    const again = resumeFrom(film, decisionOf(film, 1)!)
    expect(again.at(-1)!.session.scores).toEqual(film.at(-1)!.session.scores)
    expect(again).toHaveLength(decisionOf(film, 1)! + 1)
    const end = flyFilm(undefined, again)
    expect(end.filter((m) => m.error)).toHaveLength(1)
    expect(end.at(-1)!.session.scores).toEqual(film.at(-1)!.session.scores)
  })

  it('flies the same path again with the same choices', () => {
    const clean = flyFilm()
    const again = flyFilm(undefined, resumeFrom(clean, decisionOf(clean, 3)!))
    expect(again.at(-1)!.session.flight).toEqual(clean.at(-1)!.session.flight)
  })
})

describe('jumping ahead', () => {
  const flown = flyFilm(1)
  const film = flown.slice(0, decisionOf(flown, 2)! + 1)
  const whole = toTheEnd(s, film)

  it('shows the rest of the exercise, without a mistake, after what the pilot did', () => {
    expect(whole.slice(0, film.length)).toEqual(film)
    expect(whole.at(-1)!.session.phase).toBe('finished')
    expect(whole.slice(film.length).every((m) => m.skipped && !m.error)).toBe(true)
  })

  it('goes on from there: the steps in between are skipped, the mistakes stay', () => {
    const jumped = resumeFrom(whole, decisionOf(whole, 5)!)
    expect(skippedSteps(jumped)).toEqual([2, 3, 4])
    const end = flyFilm(undefined, jumped)
    expect(skippedSteps(end)).toEqual([2, 3, 4])
    expect(end.at(-1)!.session.scores).toEqual(film.at(-1)!.session.scores)
  })

  it('counts the step being done when the jump leaves from its decision or its last message', () => {
    const jump = (from: number, to: number) => {
      const all = toTheEnd(s, flown.slice(0, from + 1))
      return skippedSteps(resumeFrom(all, decisionOf(all, to)!))
    }
    const lastOf = (step: number, phase: string) =>
      flown.reduce((found, { session }, i) => (session.stepIndex === step && session.phase === phase ? i : found), -1)
    // « abeam » has no message: only its decision tells that it was skipped.
    expect(jump(decisionOf(flown, 4)!, 5)).toEqual([4])
    expect(jump(lastOf(6, 'radio'), 7)).toEqual([6])
    // Nothing was left to do in this step: it is not skipped.
    expect(jump(lastOf(6, 'radioDone'), 7)).toEqual([])
  })

  it('forgets the jump when the pilot goes back to do these steps', () => {
    const jumped = resumeFrom(whole, decisionOf(whole, 5)!)
    expect(skippedSteps(flyFilm(undefined, resumeFrom(jumped, decisionOf(jumped, 2)!)))).toEqual([])
  })

  it('can leave from any kind of moment, even in the middle of a mistake', () => {
    const seen = new Set<string>()
    flown.forEach((m, i) => {
      if (seen.has(m.session.phase)) return
      seen.add(m.session.phase)
      expect(toTheEnd(s, flown.slice(0, i + 1)).at(-1)!.session.phase).toBe('finished')
    })
    expect(seen.size).toBe(7)
  })
})
