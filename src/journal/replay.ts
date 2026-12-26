/** Flies a journal again. A pure function: the same journal always gives the same flight, in the same version of the app. */
import { lessons } from '../data'
import * as history from '../exercise/history'
import * as lesson from '../exercise/lesson'
import * as live from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import * as steps from '../exercise/session'
import { STEP_S } from '../sim/flight'
import { FORMAT, lastOf, scenarioOf, type Entry, type Journal, type Last, type Place } from './format'

type Flown = live.LiveSession | steps.Session

export interface Replay {
  s: Scenario
  start: Flown
  /** The flight after each entry. */
  after: Flown[]
  end: Flown
  /** Does it end where the pilot was? Another version of the app may fly otherwise. */
  same: boolean
}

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
    else if (journal.mode === 'live') runLive(entries[index]!, now as live.LiveSession, see)
    else runSteps(entries[index]!, now as steps.Session, see)
    return now
  }
  function runLive(entry: Entry, session: live.LiveSession, see: (now: live.LiveSession) => void) {
    switch (entry.do) {
      case 'fly':
        for (let i = 0; i < entry.n; i++) {
          live.flyFor(s, session, STEP_S, (now) => see((session = now)), Boolean(entry.fast), !entry.silent)
        }
        return
      case 'heard': return see(live.lineOver(s, session, Boolean(entry.fast)))
      case 'cut': return see(live.cutShort(s, session, see))
      case 'say': return see(live.speak(s, session, entry.line, entry.message))
      case 'answer': return see(live.reply(s, session, entry.message))
      case 'comeBack': return see(live.comeBack(s, session))
      case 'toReport': return see(live.finishNow(s, session))
      case 'go': return 'to' in entry ? see({ ...(at(entry.to) as live.LiveSession), faults: session.faults }) : undefined
    }
  }
  function runSteps(entry: Entry, session: steps.Session, see: (now: steps.Session) => void) {
    switch (entry.do) {
      case 'fly':
        for (let i = 0; i < entry.n; i++) see((session = steps.tick(s, session, Boolean(entry.heard))))
        return
      case 'skip': return see(steps.skipAhead(s, session, see))
      case 'choose': return see(steps.chooseAction(s, session, entry.option))
      case 'retry': return see(steps.backToDecision(session))
      case 'missed': return see(steps.messageMissed(session, entry.text, entry.flight, entry.nth))
      case 'passed': return see(steps.messagePassed(s, session, entry.intent, entry.text))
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

  entries.forEach((_, i) => after.push(run(i)))
  const end = after.at(-1) ?? start
  return { s, start, after, end, same: isSame(lastOf(end), journal.last) }
}

/** A browser may count the last decimals otherwise. */
const NEAR = 2
const isSame = (a: Last, b: Last) =>
  a.phase === b.phase && a.step === b.step && a.messages === b.messages && a.mistakes === b.mistakes && Math.abs(a.t - b.t) < NEAR && Math.hypot(a.x - b.x, a.y - b.y) < NEAR
