/** The engine of the lessons for the interface: the same one, with what the pilot does written in the journal. */
import * as engine from '../exercise/lesson'
import type { Lesson } from '../data/schema'
import type { Scenario } from '../exercise/scenario'
import { STEP_S } from '../sim/flight'
import { act, isFilm } from './record'

export * from '../exercise/lesson'

export function lessonFilm(lesson: Lesson, s: Scenario) {
  const film = engine.lessonFilm(lesson, s)
  isFilm(film.map((x) => x.session))
  return film
}
/** One step at a time, to count them: it is the same flight. */
export function flyLessonFor(...[lesson, s, session, owed, voices]: Parameters<typeof engine.flyLessonFor>): { session: engine.LessonSession; owed: number } {
  let left = owed
  const last = act(session, { do: 'fly', n: 0, ...(!voices && { silent: true }) }, (seen) => {
    let now = session
    while (left >= STEP_S && now.phase === 'flying' && !now.explaining) {
      const { session: next } = engine.flyLessonFor(lesson, s, now, STEP_S, voices)
      if (next.flight !== now.flight) left -= STEP_S
      const begins = voices && engine.saidNow(next) && !engine.saidNow(now)
      seen((now = next))
      if (begins || now.explaining || now.phase !== 'flying') left = 0
    }
    return now
  })
  return { session: last, owed: left }
}
/** The interface only calls it at the end of a sentence. */
export const flyLesson: typeof engine.flyLesson = (lesson, s, session, heard) =>
  act(session, { do: 'heard' }, () => engine.flyLesson(lesson, s, session, heard))
export const goOn: typeof engine.goOn = (session) => act(session, { do: 'goOn' }, () => engine.goOn(session))
