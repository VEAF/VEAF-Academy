/**
 * The lessons: the app flies and talks in place of the pilot, who only looks. The flight stops at each pause of the
 * lesson, for its explanation. It is a real-time flight like any other, flown by `live.ts`: nothing here decides where
 * the aircraft goes. Pure functions, like the rest of the engine.
 */
import { lessons } from '../data'
import type { Lesson, LessonPause } from '../data/schema'
import { STEP_S, type Orders } from '../sim/flight'
import { fromAxis, onAxis, type Point } from '../sim/geo'
import { entryPlace } from './arrival'
import { filmOf, sameLiveEvent, type Moment } from './history'
import { lineOver, nextWords, PATIENCE_S, readyToTalk, script, SENTENCE_S, speak, startLive, tickLive, timeRate, type FastSpeed, type LiveSession, type Transmission } from './live'
import type { NamedRef } from './refs'
import { stepAt, type Route } from './route'
import { loadScenario, places, type ChosenCallsign, type Flight, type Scenario } from './scenario'
import { happened } from './wingmen'

export const lessonsOf = (exercise: string): Lesson[] =>
  Object.values(lessons).filter((x) => x.exercise === exercise).toSorted((a, b) => a.order - b.order)

/**
 * The flight of a lesson. `slips`: the pilot may answer the others, as they asked in the settings. Nobody is there to make
 * a mistake. `like`: a flight of the pilot. The lesson keeps its shape, and takes the weather, the runway,
 * the callsign and the direction from it. Not the aircraft: its words and its values are those of its own.
 */
export function lessonScenario({ exercise, flight }: Lesson, own: { callsign?: ChosenCallsign; slips?: boolean } = {}, like?: Scenario): Scenario {
  const { conditions, ...rest } = flight
  const shape: Flight = { weatherKnown: true, ...rest, others: [], callsign: own.callsign, ...(own.slips && { slips: { calls: [] } }) }
  if (!like) return loadScenario(exercise, conditions, shape)
  return loadScenario(exercise, like.conditions, { ...shape, callsign: { name: like.callsign.short }, from: like.start === 'arrival' ? like.from : rest.from })
}

export interface LessonSession extends LiveSession {
  /** How many pauses have begun. */
  reached: number
  /** At the last one of them: nothing moves until the pilot goes on. */
  explaining: boolean
}

/** The pause that is being explained, or the last one. */
export const pauseOf = ({ pauses }: Lesson, { reached }: LessonSession): LessonPause => pauses[Math.max(reached - 1, 0)]!

export const startLesson = (lesson: Lesson, s: Scenario): LessonSession => atPause(lesson, s, { ...startLive(s), reached: 0, explaining: false })

export const goOn = (session: LessonSession): LessonSession => ({ ...session, explaining: false })

const stepId = (s: Scenario, { route }: LiveSession, stepIndex: number) => stepAt(s, route, stepIndex).id

/** Is it time for the next message? A pilot may call a little ahead; a lesson waits for the place itself. */
const talks = (s: Scenario, session: LiveSession) => session.dueSinceT !== undefined && readyToTalk(s, session)

/** Is the flight at this pause, or already past it? */
function isDue(s: Scenario, session: LiveSession, { step, at }: LessonPause): boolean {
  const index = session.route.findIndex((_, i) => stepId(s, session, i) === step)
  if (index < 0) return false
  if (at !== 'call' && at !== 'said') return session.stepIndex > index || happened(s, session, at)
  const lines = script(s, session.route)
  if (session.log.some((x) => x.who === 'pilot' && lines[x.line]?.stepIndex === index)) return true
  return at === 'call' && lines[session.lineIndex]?.stepIndex === index && talks(s, session)
}

/** The pilot has just talked, and listens for an answer. */
const listens = ({ pauses }: Lesson, { reached, onAir, quietSinceT, flight }: LessonSession): boolean =>
  !onAir && quietSinceT !== undefined && flight.t - quietSinceT < (pauses[reached - 1]?.quietS ?? 0)

/** Stops the flight if the next pause is due. Never in the middle of a sentence. */
function atPause(lesson: Lesson, s: Scenario, session: LessonSession): LessonSession {
  const next = lesson.pauses[session.reached]
  if (!next || session.onAir || listens(lesson, session) || session.explaining || !isDue(s, session, next)) return session
  return { ...session, reached: session.reached + 1, explaining: true }
}

/** What the app is about to say in place of the pilot, at a pause before a message. */
export function wordsAt(lesson: Lesson, s: Scenario, session: LessonSession): string | undefined {
  return session.explaining && pauseOf(lesson, session).at === 'call' ? ownWords(lesson, s, session).text : undefined
}

function ownWords({ announces }: Lesson, s: Scenario, session: LessonSession) {
  const line = script(s, session.route)[session.lineIndex]!
  return nextWords(s, session, announces[stepId(s, session, line.stepIndex)])
}

/** The next instant: the app talks if it is time to, and the aircraft flies. `heard`: the sentence on air is over. */
export function flyLesson(lesson: Lesson, s: Scenario, session: LessonSession, heard = false): LessonSession {
  if (session.explaining || session.phase !== 'flying') return session
  const { reached, explaining } = session
  const next = heard
    ? lineOver(s, session)
    : !session.onAir && !listens(lesson, session) && talks(s, session)
      ? speak(s, session, session.lineIndex, ownWords(lesson, s, session))
      : tickLive(s, session)
  return atPause(lesson, s, { ...next, reached, explaining })
}

/** Seconds of flight in one real second. Only a voice that is heard needs its own time. */
export const lessonRate = ({ onAir }: LessonSession, { fast, voices }: { fast?: FastSpeed; voices: boolean }): number =>
  timeRate({ fast, talking: voices && onAir !== undefined })

/**
 * Flies for that many seconds. `owed`: what is left of them. Without the voices, a message goes to the radio log at
 * once and the flight goes on. With them, it stops where somebody begins to talk: the interface says when they are heard.
 */
export function flyLessonFor(lesson: Lesson, s: Scenario, session: LessonSession, owed: number, voices: boolean): { session: LessonSession; owed: number } {
  while (owed >= STEP_S && session.phase === 'flying' && !session.explaining) {
    if (session.onAir && !voices) {
      session = flyLesson(lesson, s, session, true)
      continue
    }
    const { onAir: before, flight } = session
    session = flyLesson(lesson, s, session)
    // To begin a message takes no time.
    if (session.flight !== flight) owed -= STEP_S
    // What is left of a fast image must not go by under the first words.
    if (voices && session.onAir && !before) return { session, owed: 0 }
  }
  // Nor under an explanation.
  return { session, owed: session.explaining || session.phase !== 'flying' ? 0 : owed }
}

// --- The film, for the time bar --------------------------------------------------------------------

export const sameLessonEvent = (a: LessonSession, b: LessonSession) => sameLiveEvent(a, b) && a.reached === b.reached && a.explaining === b.explaining

/** The whole lesson from its beginning. Each pause begins a part of the bar. A sentence lasts the same time there, whatever its sound. */
export function lessonFilm(lesson: Lesson, s: Scenario): Moment<LessonSession>[] {
  const { record } = filmOf<LessonSession>({
    step: ({ reached }) => Math.max(reached - 1, 0),
    sameEvent: sameLessonEvent,
    errors: ({ faults }) => faults.length,
    eventS: 0.01,
    flyOn: () => undefined,
    withMistakesOf: (session) => session,
  })
  let session = startLesson(lesson, s)
  let film = record([], session)
  while (session.phase === 'flying') {
    if (session.flight.t > PATIENCE_S) throw new Error(`The lesson ${lesson.id} never ends`)
    const { onAir, flight } = session
    session = session.explaining ? goOn(session) : flyLesson(lesson, s, session, onAir && flight.t - onAir.t >= SENTENCE_S)
    film = record(film, session)
  }
  return film
}

/**
 * Where this session is in the film. Its second of flight does not tell: the sentences do not last the same time
 * there. What has been done does.
 */
export function placeInFilm(film: readonly Moment<LessonSession>[], now: LessonSession): number {
  const same = film.findIndex((x) => x.session === now)
  if (same >= 0) return same
  if (now.phase === 'finished') return film.length - 1
  const flown = ({ trail }: LiveSession) => trail.at(-1)!.distance
  const index = film.findLastIndex(({ session: x }) => {
    if (x.reached !== now.reached) return x.reached < now.reached
    // The pause comes first in its part. Both flights got there, give or take a few metres.
    if (x.explaining || now.explaining) return x.explaining
    if (x.stepIndex !== now.stepIndex) return x.stepIndex < now.stepIndex
    return x.lineIndex <= now.lineIndex && flown(x) <= flown(now)
  })
  return Math.max(index, 0)
}

// --- The cards -------------------------------------------------------------------------------------

/** What a card shows of the flight: the moment of its pause. */
export interface LessonCard {
  pause: LessonPause
  session: LessonSession
  /** The message of this pause, to read and to hear. */
  said?: Transmission
  /** What the pilot does next, and the pause explains: the instruments show it while the flight stands still. */
  orders: Orders
}

/** One card for each pause, in order. They come from the film: the flight does not change them. */
export function cardsOf({ pauses }: Lesson, s: Scenario, film: readonly Moment<LessonSession>[]): LessonCard[] {
  return pauses.map((pause, i) => {
    const index = film.findIndex(({ session }) => session.reached === i + 1)
    const { session } = film[index]!
    const after = pause.at === 'call' ? film.slice(index).find((x) => x.session.log.length > session.log.length) : undefined
    const next = film.slice(index).find(({ session: x }) => x.ordered && stepId(s, x, x.stepIndex) === pause.step)?.session.orders
    // At an event of the flight, what it changes is already ordered.
    const nowOn = pause.at === 'call' || pause.at === 'said' || pause.at === 'now'
    // On the ground, the aircraft first stops for the message. Only the take-off has a speed to look at.
    const orders = nowOn && next && (!session.flight.onGround || next.power === 'takeoff') ? next : session.orders
    return { pause, session, said: after?.session.log.at(-1), orders }
  })
}

// --- From an exercise ------------------------------------------------------------------------------

/** A lesson as the pilot sees it from an exercise. */
export interface LessonSeen {
  scenario: Scenario
  /** It is not their flight, but the example of the lesson: it differs by its runway, by its airfield without a tower, or by its aircraft. */
  example?: 'runway' | 'field' | 'aircraft'
}

/**
 * The lesson in the flight of the pilot. `knows`: they know the runway in use. Until then the lesson would give it away, so
 * it stays the example. An exercise elsewhere has only the example too.
 */
export function lessonSeen(lesson: Lesson, s: Scenario, knows: boolean, slips = false): LessonSeen {
  const own = { callsign: { name: s.callsign.short }, slips }
  if (lesson.exercise !== s.exercise.id) return { scenario: lessonScenario(lesson, own), example: 'field' }
  if (!knows) return { scenario: lessonScenario(lesson, own), example: 'runway' }
  const scenario = lessonScenario(lesson, own, s)
  return { scenario, ...(scenario.aircraft.id !== s.aircraft.id && { example: 'aircraft' }) }
}

/** A lesson to see again, from its beginning or from one of its cards. */
export interface LessonPlace {
  lesson: Lesson
  /** From 0. */
  card?: number
}

/** The lessons that explain something of this exercise, in the order of the list. */
const reviewing = (exercise: string): Lesson[] =>
  Object.values(lessons).filter((x) => x.reviews[exercise]).toSorted((a, b) => a.order - b.order)

/** The lesson that shows such a flight. None, for what no lesson explains yet. */
export function lessonOfFlight({ exercise }: Scenario, route: Route): Lesson | undefined {
  const gone = new Set(route.map((x) => exercise.steps[x]!.id))
  return reviewing(exercise.id).findLast((x) => x.reviews[exercise.id]!.through.some((id) => gone.has(id)))
}

/** The card about this step of the exercise. In the lesson of the flight if it has one, or else in another lesson. */
export function cardOfStep(s: Scenario, route: Route, step: number): LessonPlace | undefined {
  const { id: exercise, steps } = s.exercise
  const { id } = steps[step]!
  const own = lessonOfFlight(s, route)
  for (const lesson of [...(own ? [own] : []), ...reviewing(exercise)]) {
    const explained = lesson.reviews[exercise]!.cards[id] ?? (lesson.exercise === exercise ? id : undefined)
    // Several cards for one step: the one about its message.
    const call = lesson.pauses.findIndex((x) => x.step === explained && x.at === 'call')
    const card = call >= 0 ? call : lesson.pauses.findIndex((x) => x.step === explained)
    if (card >= 0) return { lesson, card }
  }
  return undefined
}

/**
 * The card to read now, in the lesson that shows the flight: the one of this step, or the closest one before it. `route`: to
 * the end of the exercise, as it will be if the pilot announces nothing new. None, for a flight that no lesson explains.
 */
export function cardNow(s: Scenario, route: Route, stepIndex: number): LessonPlace | undefined {
  const own = lessonOfFlight(s, route)
  if (!own) return undefined
  for (let i = stepIndex; i >= 0; i--) {
    const place = cardOfStep(s, route, route[i]!)
    if (place) return place
  }
  return own.exercise === s.exercise.id ? { lesson: own, card: 0 } : undefined
}

// --- The chart -------------------------------------------------------------------------------------

/**
 * What the pause points at: one point for a place, two for a leg. Three for an angle: the aircraft, what the pilot looks
 * at, and straight behind them. `corners`: of the circuit, see `circuitCorners`.
 */
export function markedAt(s: Scenario, corners: readonly [Point, Point, Point, Point], { mark }: LessonPause, { flight, orders }: LiveSession): Point[] {
  const { runway } = s.world
  const [climbEnd, crosswindEnd, downwindEnd, baseEnd] = corners
  switch (mark) {
    case 'aircraft':
      return [{ x: flight.x, y: flight.y }]
    case 'parking':
      return [places(s).parking]
    case 'holdingPoint':
      return [places(s).holdingPoint]
    case 'lastExit':
      return [places(s).otherEnd]
    case 'runway':
      return [runway, fromAxis(runway, s.runwayLengthM, 0)]
    case 'behind':
      return [{ x: flight.x, y: flight.y }, { x: runway.x, y: runway.y }, fromAxis(runway, 0, onAxis(runway, flight).right)]
    case 'threshold':
      return [runway]
    case 'initial':
      return [fromAxis(runway, -s.initialM, 0)]
    case 'entry':
      return [orders.lateral.mode === 'orbit' ? entryPlace(s, orders.lateral) : crosswindEnd]
    case 'crosswind':
      return [climbEnd, crosswindEnd]
    case 'downwind':
      return [crosswindEnd, downwindEnd]
    case 'base':
      return [downwindEnd, baseEnd]
    case 'final':
      return [baseEnd, runway]
  }
}

/** Where each text of the lessons of this exercise comes from. */
export const lessonRefs = (exercise: string): NamedRef[] =>
  lessonsOf(exercise).flatMap(({ title, pauses }) => pauses.flatMap((x) => [x.ref, ...(x.landmark ? [x.landmark.ref] : [])].map((ref) => ({ about: `Leçon « ${title} » : ${x.title}`, ref }))))
