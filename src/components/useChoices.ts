import { computed, shallowRef, watch } from 'vue'
import type { Lesson } from '../data/schema'
import { aircraft, exercises, lessons } from '../data'
import { everyLesson, lessonScenario } from '../exercise/lesson'
import { aircraftFor, exerciseFor, ilsExercise, loadScenario, newFlight, wingmenCounts, wingmenOf, type ChosenCallsign, type Role } from '../exercise/scenario'
import type { Field } from './PlaceChoice.vue'
import { useStored } from './useStored'

export interface Pilot {
  callsign: ChosenCallsign
  aircraft: string
  role: Role
}

/** What the pilot chooses on the home page, and the flight it gives. `keep`: where the choices go. The tutorial has its own, that nobody keeps. */
export function useChoices(pilot: Pilot, keep: typeof useStored = useStored, slipsBefore?: () => 'on' | 'off' | undefined) {
  const mode = keep('mode', ['lesson', 'steps', 'live'])
  const goal = keep('goal', ['practice', 'exam'])
  const level = keep('level', ['choose', 'compose'])
  /** The others may make mistakes at the radio. Step by step, the flight also stops when they have talked. */
  const slips = keep('slips', ['on', 'off'], slipsBefore)
  const lessonId = keep('lesson', everyLesson.map((x) => x.id) as [string, ...string[]])
  const lesson = computed(() => lessons[lessonId.value]!)
  const drawLesson = (x: Lesson) => lessonScenario(x, { callsign: pilot.callsign, aircraft: pilot.aircraft, slips: slips.value === 'on' })
  const chosen = () => ({ callsign: { ...pilot.callsign }, aircraft: pilot.aircraft })
  /** What the pilot asks for. */
  const from = keep('start', ['parking', 'arrival'])
  /** Two choices were saved once: the airfield, and a box for the controller. They still are, so everybody finds theirs again. */
  const savedField = keep('field', ['free', 'controlled', 'batumi', 'ils'])
  const manned = keep('manned', ['off', 'on'])
  const wantedField = computed<Field>({
    get: () => (savedField.value === 'free' && manned.value === 'on' ? 'manned' : savedField.value),
    set: (x) => {
      savedField.value = x === 'manned' ? 'free' : x
      manned.value = x === 'manned' ? 'on' : 'off'
    },
  })
  const wingmen = keep('wingmen', ['0', '1', '3'])
  const find = (x: Field, role?: Role) => x === 'ils' ? (from.value === 'arrival' ? ilsExercise() : undefined) : exerciseFor(from.value, x === 'controlled' || x === 'batumi', x === 'manned', role, x === 'batumi' ? x : undefined)
  /** The place of the last wingman, in a flight only. */
  const seatOn = (x: Field) => {
    const leads = find(x)
    const flies = leads && wingmen.value !== '0' && wingmenOf(exercises[leads]!, aircraft[aircraftFor(exercises[leads]!, pilot.aircraft)]!).length
    return flies ? find(x, 'wingman') : undefined
  }
  const exerciseOn = (x: Field) => (pilot.role === 'wingman' && seatOn(x)) || find(x)
  /** The choice is kept while it has no exercise: it comes back with the other beginning. */
  const field = computed<Field>({ get: () => (exerciseOn(wantedField.value) ? wantedField.value : 'free'), set: (x) => (wantedField.value = x) })
  const exercise = computed(() => {
    const id = exerciseOn(field.value)
    if (!id) throw new Error(`No exercise: ${from.value}, ${field.value}`)
    return id
  })
  const direction = keep('from', ['any', 'north', 'east', 'south', 'west'])
  const traffic = keep('traffic', ['any', 'some', 'none'])
  const points = keep('points', ['off', 'on'])
  const takeoff = keep('takeoff', ['apart', 'together'])
  /** The last wingman answers nobody: their leader does. */
  const listens = () => mode.value === 'steps' && slips.value === 'on' && !exercises[exercise.value]!.follows
  /** The engine draws nothing by itself: the weather of each flight is drawn here. */
  const draw = () => newFlight(exercise.value, Math.random, { start: from.value, from: direction.value, traffic: traffic.value, slips: slips.value === 'on' && (mode.value === 'live' || listens()), stops: listens(), points: points.value === 'on', wingmen: wingmenCounts.find((x) => String(x) === wingmen.value), together: takeoff.value === 'together', ...chosen() })
  const scenario = shallowRef(draw())
  // The mode too: after a lesson, the scenario is the one of the lesson.
  watch([exercise, mode, () => pilot.callsign, () => pilot.aircraft], () => (scenario.value = draw()), { deep: true })
  const hasWingmen = computed(() => wingmenOf(scenario.value.exercise, scenario.value.aircraft).length > 0)
  const hasSeat = computed(() => Boolean(seatOn(field.value)))
  const summaryOf = (id: string | undefined) => {
    if (!id) return undefined
    const s = loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...chosen() })
    return s.interpolate(s.texts.summary)
  }
  const summaries = computed(() => ({ free: summaryOf(exerciseOn('free')), manned: summaryOf(exerciseOn('manned')), controlled: summaryOf(exerciseOn('controlled')), batumi: summaryOf(exerciseOn('batumi')), ils: summaryOf(exerciseOn('ils')) }))
  return { pilot, mode, goal, level, slips, lessonId, lesson, drawLesson, from, field, direction, traffic, points, wingmen, takeoff, draw, scenario, hasWingmen, hasSeat, summaries }
}
export type Choices = ReturnType<typeof useChoices>
