import { computed, ref, shallowRef, type Ref } from 'vue'
import { airfields, lessons } from '../data'
import type { Direction, Lesson } from '../data/schema'
import { everyLesson, lessonScenario } from '../exercise/lesson'
import type { ChosenCallsign, Role } from '../exercise/scenario'
import type { Exercise } from '../library/useLibrary'
import { checkScenario, drawScenario, kindNames, kindsLeft, namesThatCount, newNumber, valuesFor, type Drawn } from '../scenario/draw'
import { fixed, freeTraining, isNumber, newScenario, RANDOM, Refused, type Choices as Wanted, type FlightKind, type Name, type ScenarioFile } from '../scenario/format'
import { listeningFields, type ListeningChoice } from '../scenario/listening'
import { tracingFields, type TracingChoice } from '../scenario/tracing'
import { savedAs, useStored } from './useStored'

export interface Pilot {
  callsign: ChosenCallsign
  aircraft: string
  role: Role
}
export const aids = ['discover', 'training', 'confirmed', 'exam'] as const
/** How much the app helps. It changes nothing to the situation. */
export type Aid = (typeof aids)[number]
export type Plan = 'lesson' | 'own' | 'free' | 'listen' | 'trace' | 'library'

/** The start and the airfield were chosen otherwise before the scenarios: everybody finds their choices again. */
const before = {
  flight: (): FlightKind | undefined => {
    const start = savedAs('start')
    if (start === 'arrival') return savedAs('field') === 'ils' ? 'ils' : 'arrival'
    // A choice was only saved once changed: the start may be missing. Nobody flew a circuit at Batumi then: the app only left from there.
    return ['1', '3'].includes(savedAs('wingmen') ?? '') || savedAs('field') === 'batumi' ? 'departure' : undefined
  },
  airfield: () => {
    const field = savedAs('field')
    // There was no approach by the ILS from the ground: the app went to the first airfield.
    if (field === 'ils' && savedAs('start') !== 'arrival') return 'kobuleti'
    return field && { free: 'kobuleti', controlled: 'kutaisi', ils: 'kutaisi', batumi: 'batumi' }[field]
  },
  control: (): 'no' | 'yes' | 'any' => {
    const last = savedAs('control')
    if (last === 'any') return last
    // These airfields had no flight without a controller: this choice counted for nothing there.
    if (['kutaisi', 'krasnodar'].includes(savedAs('airfield') ?? '') || last === 'yes') return 'yes'
    if (last) return 'no'
    const field = savedAs('field')
    // Nobody left Kobuleti with a controller: the app took these two to the flight without one.
    if (savedAs('start') !== 'arrival' && (field === 'ils' || !field || field === 'free')) return 'no'
    return (field && field !== 'free') || savedAs('manned') === 'on' ? 'yes' : 'no'
  },
}

/** What the pilot chooses on the home page, and the flight it gives. `keep`: where the choices go. The tutorial has its own, that nobody keeps. `library`: what the instructors have published. */
export function useChoices(pilot: Pilot, keep: typeof useStored = useStored, slipsBefore?: () => 'on' | 'off' | undefined, library: Ref<readonly Exercise[]> = shallowRef([])) {
  // --- The help: how the flight goes, whatever its situation ---
  const mode = keep('mode', ['lesson', 'steps', 'live'])
  const goal = keep('goal', ['practice', 'exam'])
  const level = keep('level', ['choose', 'compose'])
  /** The last way to fly that is not a lesson. */
  const flies = keep('flies', ['steps', 'live'], () => (mode.value === 'lesson' ? undefined : mode.value))
  const aid = computed<Aid>({
    get: () => (flies.value === 'steps' ? 'discover' : goal.value === 'exam' ? 'exam' : level.value === 'compose' ? 'confirmed' : 'training'),
    set: (x) => {
      flies.value = x === 'discover' ? 'steps' : 'live'
      if (mode.value !== 'lesson') mode.value = flies.value
      if (x === 'discover') return
      goal.value = x === 'exam' ? 'exam' : 'practice'
      // A mock exam keeps the way to talk of the pilot.
      if (x !== 'exam') level.value = x === 'confirmed' ? 'compose' : 'choose'
    },
  })
  const flown = keep('plan', ['own', 'free', 'listen', 'trace', 'library'])
  /** Without any exercise, the page has nothing to show for the library. */
  const way = computed(() => (flown.value === 'library' && !library.value.length ? 'own' : flown.value))
  const plan = computed<Plan>({
    get: () => (mode.value === 'lesson' ? 'lesson' : way.value),
    set: (x) => {
      if (x !== 'lesson') flown.value = x
      mode.value = x === 'lesson' ? 'lesson' : flies.value
    },
  })

  // --- The lessons ---
  const lessonId = keep('lesson', everyLesson.map((x) => x.id) as [string, ...string[]])
  const lesson = computed(() => lessons[lessonId.value]!)

  // --- The situation ---
  const flight = keep('flight', ['circuit', 'departure', 'arrival', 'ils', 'tacan', 'any'], before.flight)
  const airfield = keep('airfield', ['kobuleti', ...Object.keys(airfields).filter((x) => x !== 'kobuleti'), 'any'], before.airfield)
  // Saved at once under this name, even when it is the default one: what it was before is read only once.
  const control = keep('controller', ['no', 'yes', 'any'], before.control)
  const wingmen = keep('wingmen', ['0', '1', '3', 'any'])
  // Only to listen: the same two choices, apart from those of a flight. At random until the pilot chooses.
  const heardField = keep('listen-airfield', ['any', ...listeningFields])
  const heardControl = keep('listen-controller', ['any', 'no', 'yes'])
  const placeOf = (field: string, control: 'any' | 'no' | 'yes') => ({ ...(field !== 'any' && { airfield: field }), ...(control !== 'any' && { controlled: control === 'yes' }) })
  const toHear = computed<ListeningChoice>(() => placeOf(heardField.value, heardControl.value))
  // The same, to draw an arrival on the chart.
  const tracedField = keep('trace-airfield', ['any', ...tracingFields])
  const tracedControl = keep('trace-controller', ['any', 'no', 'yes'])
  const toTrace = computed<TracingChoice>(() => placeOf(tracedField.value, tracedControl.value))
  const anyRole = keep('role', ['chosen', 'any'])
  /** Kept with the pilot, but for « any »: the older versions of the app would not read it. */
  const role = computed<Role | 'any'>({
    get: () => (anyRole.value === 'any' ? 'any' : pilot.role),
    set: (x) => {
      anyRole.value = x === 'any' ? 'any' : 'chosen'
      if (x !== 'any') pilot.role = x
    },
  })
  const direction = keep('from', ['any', 'north', 'east', 'south', 'west'])
  const mission = keep('mission', ['off', 'on', 'any'])
  const radio = keep('radio', ['off', 'on', 'any'])
  const handover = keep('handover', ['off', 'on', 'any'])
  const traffic = keep('traffic', ['any', 'some', 'none'])
  const slips = keep('slips', ['on', 'off', 'any'], slipsBefore)
  const points = keep('points', ['off', 'on', 'any'])
  const takeoff = keep('takeoff', ['apart', 'together', 'any'])

  /** What the pilot wants, as far as the app has it. A choice without a flight is kept: it comes back with the other ones. */
  const own = computed<ScenarioFile>(() => {
    const wanted: Wanted = { aircraft: pilot.aircraft, callsign: pilot.callsign.name }
    const settle = <N extends (typeof kindNames)[number]>(name: N, wish: unknown) => {
      const values = valuesFor(newScenario(wanted), name)
      const value = wish === 'any' ? RANDOM : (values.find((x) => x === wish) ?? values[0]!)
      Object.assign(wanted, { [name]: value })
    }
    settle('flight', flight.value)
    settle('airfield', airfield.value)
    settle('controlled', control.value === 'any' ? 'any' : control.value === 'yes')
    settle('wingmen', wingmen.value === 'any' ? 'any' : Number(wingmen.value))
    settle('role', role.value)
    const kinds = kindsLeft(newScenario(wanted))
    const counts = namesThatCount(kinds)
    const yes = (x: string, value: string) => (x === 'any' ? RANDOM : x === value)
    const more: Wanted = {
      // Back from a mission, not over the mountains.
      from: direction.value === 'any' || (mission.value === 'on' && counts.includes('mission') && !kinds.some((x) => x.mission.includes(direction.value as Direction))) ? RANDOM : direction.value,
      mission: yes(mission.value, 'on'),
      handover: yes(handover.value, 'on'),
      // Both at once mean nothing: see the scenario.
      radio: handover.value === 'on' && counts.includes('handover') ? false : yes(radio.value, 'on'),
      others: traffic.value === 'any' ? RANDOM : traffic.value,
      mistakes: yes(slips.value, 'on'),
      points: yes(points.value, 'on'),
      together: yes(takeoff.value, 'together'),
    }
    return newScenario({ ...wanted, ...Object.fromEntries(Object.entries(more).filter(([name]) => counts.includes(name as Name))) })
  })
  /** A scenario from a file. It takes the place of the choices, until the pilot closes it. */
  const loaded = shallowRef<ScenarioFile>()
  /** The exercise chosen in the library, by its number: the list may be read again. */
  const pickedId = ref<number>()
  const picked = computed(() => library.value.find((x) => x.id === pickedId.value))
  /** Why this pilot cannot fly it. Empty: they can. */
  const whyNot = ({ file, refused }: Exercise): string => {
    if (!file) return refused
    try {
      checkScenario(file, { aircraft: pilot.aircraft, callsign: pilot.callsign.name })
      return ''
    } catch (error) {
      if (error instanceof Refused) return error.message
      throw error
    }
  }
  const file = computed(() => (way.value === 'library' ? picked.value?.file : undefined) ?? loaded.value ?? (way.value === 'free' ? freeTraining({ aircraft: pilot.aircraft, callsign: pilot.callsign.name, role: role.value === 'any' ? RANDOM : role.value }) : own.value))
  /** The number that the pilot asks for, as they write it. Empty: a new one for each flight. */
  const number = ref('')
  const numberIsWrong = computed(() => Boolean(number.value.trim()) && !isNumber(Number(number.value)))
  const canStart = computed(() => {
    if (plan.value === 'library') return picked.value !== undefined && !whyNot(picked.value)
    return plan.value === 'lesson' || plan.value === 'listen' || plan.value === 'trace' || !numberIsWrong.value
  })

  /** Of this situation again: the same number. */
  const draw = (again?: { file: ScenarioFile; number?: number }): Drawn => {
    const from = again?.file ?? file.value
    // Only for the choices of the home page.
    const asked = !again && way.value !== 'library' && number.value.trim() ? Number(number.value) : undefined
    return drawScenario(from, again?.number ?? from.number ?? asked ?? newNumber(Math.random), { aircraft: pilot.aircraft, callsign: pilot.callsign.name }, { steps: flies.value === 'steps' })
  }
  /** Is there something to tell the pilot before the flight: what kind of flight it is, and from where? */
  const isOpen = (of: ScenarioFile) => {
    const left = kindsLeft({ ...of, aircraft: of.aircraft ?? pilot.aircraft })
    return kindNames.some((name) => new Set(left.map((x) => x[name])).size > 1) || (namesThatCount(left).includes('together') && fixed(of.together) === undefined)
  }
  const isToDraw = computed(() => way.value === 'library' || loaded.value !== undefined || isOpen(file.value))

  /** What the choices give, before the draw: for the home page. */
  const example = computed(() => drawScenario(own.value, 1, { aircraft: pilot.aircraft, callsign: pilot.callsign.name }, { steps: flies.value === 'steps', alone: true }).scenario)
  /** The flight of the pilot, once it has begun. */
  const scenario = shallowRef(example.value)
  const drawLesson = (x: Lesson) => lessonScenario(x, { callsign: { ...pilot.callsign }, aircraft: pilot.aircraft, slips: slips.value !== 'off' })
  return {
    pilot, mode, goal, level, flies, aid, plan, lessonId, lesson, drawLesson,
    flight, airfield, control, wingmen, role, direction, mission, radio, handover, traffic, slips, points, takeoff,
    heardField, heardControl, toHear, tracedField, tracedControl, toTrace, own, loaded, file, number, numberIsWrong, canStart, library, pickedId, picked, whyNot, draw, isToDraw, example, scenario,
  }
}
export type Choices = ReturnType<typeof useChoices>
