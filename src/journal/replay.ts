/**
 * Flies a journal again. A pure function: the same journal always gives the same flight, in the same version of the app.
 * The browser of the pilot may count the last decimals otherwise (`Math.sin`, `Math.hypot`). That is enough for something to
 * happen one step sooner or later: the flight is then a little late, and waits for what the pilot did next.
 */
import { lessons } from '../data'
import * as history from '../exercise/history'
import * as lesson from '../exercise/lesson'
import * as live from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import { stepAt } from '../exercise/route'
import * as steps from '../exercise/session'
import { STEP_S } from '../sim/flight'
import { FORMAT, lastOf, scenarioOf, type Entry, type Journal, type Last, type Place } from './format'

type Flown = live.LiveSession | steps.Session

export interface Replay {
  s: Scenario
  start: Flown
  /** The flight after each entry. */
  after: Flown[]
  /** The entry that could not be done, and why: nothing is flown from there. */
  broken?: { entry: number; why: string }
  end: Flown
  /** Does it end where the pilot was? Another version of the app may fly otherwise. */
  same: boolean
}

/** Where the pilot has to be, step by step, for what they did. */
const NEEDS: { [Do in Entry['do']]?: steps.Phase } = { choose: 'decision', passed: 'radio', missed: 'radio', next: 'radioDone', retry: 'correction', comeBack: 'finished', answer: 'heard', quiet: 'heard' }
/** Longest time to wait for it. */
const LATE_S = 2
const isMove = ({ do: what }: Entry) => what in NEEDS || what === 'fly' || what === 'skip' || what === 'go'

export function replay(journal: Journal): Replay {
  if (journal.format !== FORMAT) throw new Error(`Journal of another format: ${journal.format}`)
  const s = scenarioOf(journal)
  const course = journal.lesson === undefined ? undefined : lessons[journal.lesson]
  if (journal.mode === 'lesson' && !course) throw new Error(`Unknown lesson: ${journal.lesson}`)
  const film = course && lesson.lessonFilm(course, s)
  const start: Flown = film ? film[0]!.session : journal.mode === 'live' ? live.startLive(s) : steps.startSession(s)
  const { entries } = journal
  const after: Flown[] = []
  const before = (entry: number) => after[entry - 1] ?? start

  /** The moment that the pilot chose, on the film. */
  function at({ entry, k, next }: Place): Flown {
    let now = before(entry)
    let seen = 0
    if (k) run(entry, (x) => {
      if (++seen === k) now = x
    })
    if (next === undefined) return now
    const [, ...later] = history.toTheEnd(s, history.record([], now as steps.Session))
    return later[next]!.session
  }
  function run(index: number, seen: (now: Flown) => void = () => undefined): Flown {
    let now = before(index)
    const see = (next: Flown) => {
      if (next !== now) seen((now = next))
    }
    if (course) runLesson(entries[index]!, now as lesson.LessonSession, see)
    else if (journal.mode === 'live') runLive(entries[index]!, index, now as live.LiveSession, see)
    else {
      runSteps(entries[index]!, now as steps.Session, see)
      const next = entries.slice(index + 1).find(isMove)
      const { last } = journal
      if (entries[index]!.do === 'fly') catchUp(next ? NEEDS[next.do] : last.phase === 'flying' ? undefined : (last.phase as steps.Phase), now as steps.Session, see)
    }
    return now
  }
  /** A message may be judged one step too soon: it waits until it has as many faults as the pilot had. */
  function sayLive(index: number, session: live.LiveSession, say: (now: live.LiveSession) => live.LiveSession): live.LiveSession {
    const rest = entries.slice(index + 1)
    const other = rest.findIndex((x) => x.do !== 'fault')
    const faults = session.faults.length + (other < 0 ? rest : rest.slice(0, other)).filter((x) => !('again' in x)).length
    const flown = entries.slice(0, index).findLast((x) => x.do === 'fly')
    const first = say(session)
    let said = first
    for (let i = 0; said.faults.length !== faults && i < LATE_S / STEP_S && session.phase === 'flying'; i++) {
      live.flyFor(s, session, STEP_S, (now) => (session = now), Boolean(flown?.fast), !flown?.silent)
      said = say(session)
    }
    return said.faults.length === faults ? said : first
  }
  function runLive(entry: Entry, index: number, session: live.LiveSession, see: (now: live.LiveSession) => void) {
    switch (entry.do) {
      case 'fly':
        for (let i = 0; i < entry.n; i++) {
          live.flyFor(s, session, STEP_S, (now) => see((session = now)), Boolean(entry.fast), !entry.silent)
        }
        return
      case 'heard': return see(live.lineOver(s, session, Boolean(entry.fast)))
      case 'cut': return see(live.cutShort(s, session, see))
      case 'say': return see(sayLive(index, session, (now) => live.speak(s, now, entry.line, entry.message)))
      case 'answer': return see(sayLive(index, session, (now) => live.reply(s, now, entry.message!)))
      case 'tune': return see(live.tune(s, session, entry.to))
      case 'change': return see(live.change(s, session, entry.radio, entry.preset))
      case 'comeBack': return see(live.comeBack(s, session))
      case 'toReport': return see(live.finishNow(s, session))
      case 'go': return 'to' in entry ? see({ ...(at(entry.to) as live.LiveSession), faults: session.faults }) : undefined
    }
  }
  function catchUp(phase: steps.Phase | undefined, session: steps.Session, see: (now: steps.Session) => void) {
    for (let i = 0; phase && i < LATE_S / STEP_S && session.phase !== phase; i++) see((session = steps.tick(s, session)))
  }
  function runSteps(entry: Entry, session: steps.Session, see: (now: steps.Session) => void) {
    const needed = NEEDS[entry.do]
    if (needed && session.phase !== needed) throw new Error(`The flight is not there: ${session.phase} instead of ${needed}, at step ${stepAt(s, session.route, session.stepIndex).id}`)
    switch (entry.do) {
      case 'fly':
        for (let i = 0; i < entry.n; i++) see((session = steps.tick(s, session, Boolean(entry.heard))))
        return
      case 'skip': return see(steps.skipAhead(s, session, see))
      case 'choose': return see(steps.chooseAction(s, session, entry.option))
      case 'retry': return see(steps.backToDecision(session))
      case 'missed': return see(entry.asked ? steps.messageAsked(s, session, { text: entry.text!, problems: { whys: [], missing: [], order: false } }, entry.nth) : steps.messageMissed(session, entry.text, entry.flight, entry.nth))
      case 'passed': return see(steps.messagePassed(s, session, entry.intent, entry.text))
      case 'answer': return see(steps.answerOther(s, session, entry.message))
      case 'quiet': return see(steps.keepQuiet(s, session))
      case 'next': return see(steps.leaveRadio(s, session))
      case 'comeBack': return see(steps.comeBack(s, session))
      case 'go': return 'to' in entry ? see({ ...(at(entry.to) as steps.Session), scores: session.scores }) : undefined
    }
  }
  function runLesson(entry: Entry, session: lesson.LessonSession, see: (now: lesson.LessonSession) => void) {
    switch (entry.do) {
      case 'fly':
        for (let i = 0; i < entry.n; i++) see((session = lesson.flyLessonFor(course!, s, session, STEP_S, !entry.silent).session))
        return
      case 'heard': return see(lesson.flyLesson(course!, s, session, true))
      case 'goOn': return see(lesson.goOn(session))
      case 'go': return 'film' in entry ? see(film![entry.film]!.session) : undefined
    }
  }

  let broken: Replay['broken']
  for (let entry = 0; entry < entries.length && !broken; entry++) {
    try {
      after.push(run(entry))
    } catch (error) {
      broken = { entry, why: error instanceof Error ? error.message : String(error) }
    }
  }
  const end = after.at(-1) ?? start
  return { s, start, after, end, ...(broken && { broken }), same: !broken && isSame(lastOf(end), journal.last) }
}

/** A browser may count the last decimals otherwise: a few metres in a whole flight, and what the aircraft flies in the time between the two. */
const NEAR_M = 10
const FASTEST_MS = 200
const isSame = (a: Last, b: Last) =>
  a.phase === b.phase && a.step === b.step && a.messages === b.messages && a.mistakes === b.mistakes && Math.abs(a.t - b.t) <= LATE_S && Math.hypot(a.x - b.x, a.y - b.y) < NEAR_M + FASTEST_MS * Math.abs(a.t - b.t)
