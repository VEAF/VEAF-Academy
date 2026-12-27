/** Whom the pilot flies in a lesson. The exercise of the lesson says it, so nobody has to pass it along. */
import { exercises } from '../data'
import { everyLesson } from '../exercise/lesson'
import { ROLE } from './progress'

export const roleOf = (lesson: string): string => {
  const exercise = everyLesson.find((x) => x.id === lesson)?.exercise
  return exercise && exercises[exercise]!.follows ? 'wingman' : ROLE
}
