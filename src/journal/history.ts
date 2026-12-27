/** The film for the interface: the same one, with where the pilot goes back to, or jumps to, written in the journal. */
import * as history from '../exercise/history'
import type { LiveSession } from '../exercise/live'
import type { Session } from '../exercise/session'
import { foreseen, goneTo } from './record'

export * from '../exercise/history'

const goingTo = <S extends Session | LiveSession>(resume: (whole: history.Moment<S>[], index: number) => history.Moment<S>[]) => (whole: history.Moment<S>[], index: number) => {
  const film = resume(whole, index)
  if (whole[index]) goneTo(whole[index].session, film.at(-1)!.session)
  return film
}
export const toTheEnd: typeof history.toTheEnd = (s, film) => {
  const whole = history.toTheEnd(s, film)
  if (film.length) foreseen(film.at(-1)!.session, whole.slice(film.length).map((x) => x.session))
  return whole
}
export const resumeFrom = goingTo(history.resumeFrom)
export const liveFilm = { ...history.liveFilm, resumeFrom: goingTo(history.liveFilm.resumeFrom) }
