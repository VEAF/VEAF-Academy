/**
 * The lessons: the app flies and talks in place of the pilot, who only looks. The flight stops at each pause of the
 * lesson, for its explanation. It is a real-time flight like any other, flown by `live.ts`: nothing here decides where
 * the aircraft goes. Pure functions, like the rest of the engine.
 */
import { lessons } from '../data'
import type { Lesson, LessonPause, RadioLine } from '../data/schema'
import { STEP_S, type Orders } from '../sim/flight'
import { fromAxis, onAxis, type Point } from '../sim/geo'
import { entryPlace, pointAhead, usualEntry, usualExit } from './arrival'
import { asUnseen } from './direction'
import { filmOf, sameLiveEvent, type Moment } from './history'
import { isOthers, lineNow, lineOver, lookedFor, nextWords, PATIENCE_S, readyToTalk, script, SENTENCE_S, speak, startLive, tickLive, timeRate, wholeRouteOf, type FastSpeed, type LiveSession, type Transmission } from './live'
import { wingSide } from './orders'
import type { NamedRef } from './refs'
import { stepAt, type Route } from './route'
import { loadScenario, places, type ChosenCallsign, type Flight, type Scenario, type Wingmen } from './scenario'
import { happened } from './wingmen'

/** Every lesson, in the order of the list. */
export const everyLesson: readonly Lesson[] = Object.values(lessons).toSorted((a, b) => a.order - b.order)

export const lessonsOf = (exercise: string): Lesson[] =>
  everyLesson.filter((x) => x.exercise === exercise)

/**
 * The flight of a lesson. `slips`: the pilot may answer the others, as they asked in the settings. Nobody is there to make
 * a mistake. `like`: a flight of the pilot. The lesson keeps its shape, and takes the weather, the runway, the aircraft,
 * the callsign and the direction from it. `wingmen` and `together`: of the pilot, for a lesson that suits any size. `exercise`: elsewhere, with the same steps.
 */
export function lessonScenario({ exercise: usual, flight, anySize }: Lesson, own: { exercise?: string; callsign?: ChosenCallsign; aircraft?: string; slips?: boolean; wingmen?: Wingmen; together?: boolean } = {}, like?: Scenario): Scenario {
  const exercise = own.exercise ?? usual
  const { conditions, ...rest } = flight
  const size = anySize && own.wingmen !== undefined && { wingmen: own.wingmen, together: own.together }
  const shape: Flight = { weatherKnown: true, ...rest, ...size, others: [], callsign: own.callsign, ...(own.aircraft && { aircraft: own.aircraft }), ...(own.slips && { slips: { calls: [] } }) }
  if (!like) return withoutBase(loadScenario(exercise, conditions, shape))
  return withoutBase(loadScenario(exercise, like.conditions, {
    ...shape, callsign: { name: like.callsign.short }, aircraft: like.aircraft.id, wind: like.wind, qnhHpa: like.qnhHpa,
    from: like.start === 'arrival' ? like.from : rest.from,
    gate: like.start === 'parking' ? (like.gate?.name ?? rest.gate) : rest.gate,
  }))
}

/**
 * A lesson has the same messages whatever the time its sentences take. Whether the tower has the time to speak of an aircraft on its base
 * depends on that time: a lesson only has the final, that is always there.
 */
export function withoutBase(s: Scenario): Scenario {
  const ofBase = (radio: readonly RadioLine[], i: number) => [radio[i], radio[i - 1]].some((x) => x?.who === 'tower' && x.inBase)
  const steps = Object.entries(s.texts.steps).map(([id, x]) => [id, x.radio?.some((_, i) => ofBase(x.radio!, i)) ? { ...x, radio: x.radio.filter((_, i) => !ofBase(x.radio!, i)) } : x])
  return { ...s, texts: { ...s.texts, steps: Object.fromEntries(steps) as Scenario['texts']['steps'] } }
}

export interface LessonSession extends LiveSession {
  /** How many pauses have begun. */
  reached: number
  /** At the last one of them: nothing moves until the pilot goes on. */
  explaining: boolean
  /** The messages on the frequency of the flight that are not heard to their end yet: they are never on air. */
  between: readonly Transmission[]
}

/** The pause that is being explained, or the last one. */
export const pauseOf = ({ pauses }: Lesson, { reached }: LessonSession): LessonPause => pauses[Math.max(reached - 1, 0)]!

export const startLesson = (lesson: Lesson, s: Scenario): LessonSession => atPause(lesson, s, { ...startLive(s), reached: 0, explaining: false, between: [] })

export const goOn = (session: LessonSession): LessonSession => ({ ...session, explaining: false })

const stepId = (s: Scenario, { route }: LiveSession, stepIndex: number) => stepAt(s, route, stepIndex).id

/**
 * How many times the pilot has had to talk in this step, up to this line. An answer to the tower is another time.
 * Messages in a row are only one: they replace or complete each other. Except the one that waits for the pilot to see something.
 * And « je maintiens » is one message, whether the pilot says it once or on each leg of the other aircraft.
 */
const timeOf = (radio: readonly RadioLine[], nth: number): number =>
  radio.slice(0, nth + 1).filter((x, i) => x.who === 'pilot' && (radio[i - 1]?.who !== 'pilot' || x.unlessSaid) && !isFinalAgain(radio, i)).length
const isFinalAgain = (radio: readonly RadioLine[], i: number) => {
  const before = radio[i - 1]
  return before?.who === 'tower' && before.comes === true && radio.slice(0, i).some((x) => x.who === 'tower' && x.inBase)
}

/** Is it time for the next message? A pilot may call a little ahead; a lesson waits for the place itself, or until the pilot sees what they say. */
function talks(s: Scenario, session: LiveSession): boolean {
  if (session.dueSinceT === undefined || !readyToTalk(s, session)) return false
  return !lineNow(s, session).unlessSaid || lookedFor(s, session)?.seen !== false
}

/** Is the flight at this pause, or already past it? */
function isDue(s: Scenario, session: LiveSession, { step, at, message = 1 }: LessonPause): boolean {
  if (at !== 'call' && at !== 'said') {
    const index = session.route.findIndex((_, i) => stepId(s, session, i) === step)
    return index >= 0 && (session.stepIndex > index || happened(s, session, at))
  }
  // The answer to a clearance belongs to the next step: the pilot gives it before the aircraft gets there.
  const route = wholeRouteOf(s, session)
  const index = route.findIndex((_, i) => stepAt(s, route, i).id === step)
  if (index < 0) return false
  const lines = script(s, route)
  const isAbout = (line: number) => lines[line]?.stepIndex === index && timeOf(lines.filter((x) => x.stepIndex === index).map((x) => x.line), lines[line].id.nth) >= message
  if (session.log.some((x) => x.who === 'pilot' && isAbout(x.line))) return true
  return at === 'call' && isAbout(session.lineIndex) && talks(s, session)
}

/** Who talks now, on either frequency. The other messages wait for their turn: only one is heard at a time. */
export const saidNow = ({ onAir, between: [first] }: LessonSession): Transmission | undefined =>
  onAir && first && first.t < onAir.t ? first : (onAir ?? first)

/** The pilot has just talked, and listens for an answer. */
const listens = ({ pauses }: Lesson, { reached, onAir, quietSinceT, flight }: LessonSession): boolean =>
  !onAir && quietSinceT !== undefined && flight.t - quietSinceT < (pauses[reached - 1]?.quietS ?? 0)

/** Stops the flight if the next pause is due. Never in the middle of a sentence. */
function atPause(lesson: Lesson, s: Scenario, session: LessonSession): LessonSession {
  const next = lesson.pauses[session.reached]
  if (!next || saidNow(session) || listens(lesson, session) || session.explaining || !isDue(s, session, next)) return session
  return { ...session, reached: session.reached + 1, explaining: true }
}

/** What the app is about to say in place of the pilot, at a pause before a message. */
export function wordsAt(lesson: Lesson, s: Scenario, session: LessonSession): string | undefined {
  if (!session.explaining) return undefined
  const { at } = pauseOf(lesson, session)
  return at === 'call' ? ownWords(lesson, s, session).text : undefined
}

function ownWords({ announces }: Lesson, s: Scenario, session: LessonSession) {
  const route = wholeRouteOf(s, session)
  const line = script(s, route)[session.lineIndex]!
  // A lesson has the same messages whatever the time its sentences take: there, the pilot never sees the other aircraft at once.
  return nextWords(s, session, announces[stepAt(s, route, line.stepIndex).id], asUnseen(lineNow(s, session)))
}

/** The next instant: the app talks if it is time to, and the aircraft flies. `heard`: the sentence of `saidNow` is over. */
export function flyLesson(lesson: Lesson, s: Scenario, session: LessonSession, heard = false): LessonSession {
  if (session.explaining || session.phase !== 'flying') return session
  // Two explanations may follow each other at the same moment.
  const stopped = atPause(lesson, s, session)
  if (stopped !== session) return stopped
  const { reached, explaining, between } = session
  if (heard && between.length && saidNow(session) === between[0]) return atPause(lesson, s, { ...session, between: between.slice(1) })
  if (heard && lesson.stopsEarly && reached === lesson.pauses.length && session.onAir?.who === 'pilot') return { ...session, onAir: undefined, phase: 'finished' }
  const next = heard
    ? lineOver(s, session)
    : !saidNow(session) && !listens(lesson, session) && talks(s, session)
      ? speak(s, session, session.lineIndex, ownWords(lesson, s, session))
      : tickLive(s, session)
  const fresh = next.log.slice(session.log.length).filter((x) => x.flight)
  return atPause(lesson, s, { ...next, reached, explaining, between: fresh.length ? [...between, ...fresh] : between })
}

/** Seconds of flight in one real second. Only a voice that is heard needs its own time. */
export const lessonRate = (session: LessonSession, { fast, voices }: { fast?: FastSpeed; voices: boolean }): number =>
  timeRate({ fast, talking: voices && saidNow(session) !== undefined })

/**
 * Flies for that many seconds. `owed`: what is left of them. Without the voices, a message goes to the radio log at
 * once and the flight goes on. With them, it stops where somebody begins to talk: the interface says when they are heard.
 */
export function flyLessonFor(lesson: Lesson, s: Scenario, session: LessonSession, owed: number, voices: boolean): { session: LessonSession; owed: number } {
  while (owed >= STEP_S && session.phase === 'flying' && !session.explaining) {
    const before = saidNow(session)
    if (before && !voices) {
      session = flyLesson(lesson, s, session, true)
      continue
    }
    const { flight } = session
    session = flyLesson(lesson, s, session)
    // To begin a message takes no time.
    if (session.flight !== flight) owed -= STEP_S
    // What is left of a fast image must not go by under the first words.
    if (voices && saidNow(session) && !before) return { session, owed: 0 }
  }
  // Nor under an explanation.
  return { session, owed: session.explaining || session.phase !== 'flying' ? 0 : owed }
}

// --- The film, for the time bar --------------------------------------------------------------------

export const sameLessonEvent = (a: LessonSession, b: LessonSession) => sameLiveEvent(a, b) && a.reached === b.reached && a.explaining === b.explaining && a.between === b.between

/** How long a message of the flight lasts there, in seconds: « 4, airborne » is short. */
const BETWEEN_S = 2
/** Has the sentence of `saidNow` lasted its time in the film? */
export function isOver(session: LessonSession, sentenceS = SENTENCE_S): boolean {
  const said = saidNow(session)
  return said !== undefined && session.flight.t - said.t >= (said.flight ? BETWEEN_S : sentenceS)
}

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
    session = session.explaining ? goOn(session) : flyLesson(lesson, s, session, isOver(session))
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
  /** That message among the others of the same exchange with the tower: what it answers, and what follows up to the next card. */
  exchange: Transmission[]
  /** What the pilot does next, and the pause explains: the instruments show it while the flight stands still. */
  orders: Orders
}

/** What another aircraft says, or what the tower tells the one that lands first: no card explains it. */
export const notForPilot = (s: Scenario, said: Transmission): boolean => (s.first !== undefined && said.who === 'tower' && said.text.startsWith(`${s.first.short}, `)) || isOthers(said)

/** One card for each pause, in order. They come from the film: the flight does not change them. */
export function cardsOf({ pauses }: Lesson, s: Scenario, film: readonly Moment<LessonSession>[]): LessonCard[] {
  const all = film.at(-1)!.session.log
  const first = pauses.map((_, i) => film.findIndex(({ session }) => session.reached === i + 1))
  /** Where the messages of this card begin. What the tower has just said goes with its answer. */
  const begins = (i: number) => {
    const { log } = film[first[i]!]!.session
    return log.length - (pauses[i]!.at === 'call' && log.at(-1)?.who === 'tower' ? 1 : 0)
  }
  return pauses.map((usual, i) => {
    const mine = { ...(s.wingmen && usual.withWingmen?.[s.wingmen]), ...usual.inExercise?.[s.exercise.id] }
    const pause = Object.keys(mine).length ? { ...usual, ...mine } : usual
    const index = first[i]!
    const { session } = film[index]!
    const after = pause.at === 'call' ? film.slice(index).find((x) => x.session.log.length > session.log.length) : undefined
    const next = film.slice(index).find(({ session: x }) => x.ordered && stepId(s, x, x.stepIndex) === pause.step)?.session.orders
    // At an event of the flight, what it changes is already ordered.
    const nowOn = pause.at === 'call' || pause.at === 'said' || pause.at === 'now'
    // On the ground, the aircraft first stops for the message. Only the take-off has a speed to look at.
    const orders = nowOn && next && (!session.flight.onGround || next.power === 'takeoff') ? next : session.orders
    const briefing = pause.briefing && ({ who: 'pilot', text: briefingText(s, pause.briefing.value), line: -1, passed: true, t: session.flight.t, flight: true } as const)
    const said = briefing ?? after?.session.log.at(-1)
    const exchange = pause.at === 'call' ? all.slice(begins(i), i + 1 < pauses.length ? begins(i + 1) : undefined).filter((x) => !notForPilot(s, x)) : said ? [said] : []
    return { pause, session, said, exchange, orders }
  })
}

/** `odd`: the side of the runway of the leader and of the third aircraft. The wind decides. `rhythm`: together, or one by one. */
const briefingWords = (s: Scenario, text: string, odd: 'gauche' | 'droite') =>
  s.fill(text, { odd, even: odd === 'gauche' ? 'droite' : 'gauche', last: String(s.wingmen + 1), rhythm: s.together ? 'ensemble' : `à ${s.exercise.formationTakeoff!.value.everyS} secondes` })
export const briefingText = (s: Scenario, text: string): string => briefingWords(s, text, wingSide(s) > 0 ? 'gauche' : 'droite')

/** Every briefing that the lessons give before such a flight, whatever the wind, and however two aircraft take off. */
export const everyBriefing = (s: Scenario): string[] =>
  lessonsOf(s.exercise.id).filter(({ flight, anySize }) => flight.start === s.start && s.wingmen && (anySize || flight.wingmen === s.wingmen)).flatMap((x) => x.pauses).flatMap(({ briefing }) =>
    briefing ? (s.wingmen === 1 ? [false, true] : [false]).flatMap((together) => (['gauche', 'droite'] as const).map((odd) => briefingWords({ ...s, together }, briefing.value, odd))) : [])

// --- From an exercise ------------------------------------------------------------------------------

/** A lesson as the pilot sees it from an exercise. */
export interface LessonSeen {
  scenario: Scenario
  /** It is not their flight, but the example of the lesson: it differs by its runway, or by its airfield, without a tower or with one. */
  example?: 'runway' | 'field' | 'tower'
  /** Nor is it their number of aircraft: how many the lesson shows. */
  planes?: Wingmen
}

/**
 * The lesson in the flight of the pilot. `knows`: they know the runway in use. Until then the lesson would give it away, so
 * it stays the example. An exercise elsewhere has only the example too, unless the lesson can fly there.
 */
export function lessonSeen(lesson: Lesson, s: Scenario, knows: boolean, slips = false): LessonSeen {
  const here = lesson.reviews[s.exercise.id]?.here && s.exercise.id
  const own = { ...(here && { exercise: here }), callsign: { name: s.callsign.short }, aircraft: s.aircraft.id, slips, wingmen: s.wingmen, together: s.together }
  const elsewhere = !here && lesson.exercise !== s.exercise.id
  const scenario = lessonScenario(lesson, own, knows && !elsewhere ? s : undefined)
  const example = elsewhere ? (scenario.exercise.controlled ? 'tower' : 'field') : knows ? undefined : 'runway'
  return { scenario, ...(example && { example }), ...(scenario.wingmen !== s.wingmen && { planes: scenario.wingmen }) }
}

/** A lesson to see again, from its beginning or from one of its cards. */
export interface LessonPlace {
  lesson: Lesson
  /** From 0. */
  card?: number
}

/** The lessons that explain something of this exercise, in the order of the list. */
const reviewing = (exercise: string): Lesson[] =>
  everyLesson.filter((x) => x.reviews[exercise])

/** The lesson that shows such a flight. None, for what no lesson explains yet. */
export function lessonOfFlight({ exercise }: Scenario, route: Route): Lesson | undefined {
  const gone = new Set(route.map((x) => exercise.steps[x]!.id))
  return reviewing(exercise.id).findLast((x) => x.reviews[exercise.id]!.through.some((id) => gone.has(id)))
}

/**
 * The card about this step of the exercise. In the lesson of the flight if it has one, or else in another lesson. `nth`:
 * about this line of the step. Absent: about its first message.
 */
export function cardOfStep(s: Scenario, route: Route, step: number, nth?: number): LessonPlace | undefined {
  const { id: exercise, steps } = s.exercise
  const { id } = steps[step]!
  const time = nth === undefined ? 1 : timeOf(s.texts.steps[id]?.radio ?? [], nth)
  const own = lessonOfFlight(s, route)
  for (const lesson of [...(own ? [own] : []), ...reviewing(exercise)]) {
    const { cards, onlyBefore } = lesson.reviews[exercise]!
    const wanted = onlyBefore?.[id]
    if (wanted && !route.some((x, i) => x === step && route[i + 1] !== undefined && wanted.includes(steps[route[i + 1]!]!.id))) continue
    const [there, message] = (cards[`${id}:${time}`] ?? cards[id] ?? (lesson.exercise === exercise ? id : '')).split(':')
    // Several cards for one step: the last one that comes before this message, or with it.
    const call = lesson.pauses.findLastIndex((x) => x.step === there && x.at === 'call' && (x.message ?? 1) <= Number(message ?? time))
    const card = call >= 0 ? call : lesson.pauses.findIndex((x) => x.step === there)
    if (card >= 0) return { lesson, card }
  }
  return undefined
}

/**
 * The card to read now, in the lesson that shows the flight: the one of this step, or the closest one before it. `route`: to
 * the end of the exercise, as it will be if the pilot announces nothing new. `nth`: the next line, in this step. None, for a
 * flight that no lesson explains.
 */
export function cardNow(s: Scenario, route: Route, stepIndex: number, nth?: number): LessonPlace | undefined {
  const own = lessonOfFlight(s, route)
  if (!own) return undefined
  for (let i = stepIndex; i >= 0; i--) {
    const place = cardOfStep(s, route, route[i]!, i === stepIndex ? nth : undefined)
    if (place) return place
  }
  return own.exercise === s.exercise.id ? { lesson: own, card: 0 } : undefined
}

/**
 * The card to read at this moment of the real time: the one about the message that is due, or else the one of now. With a tower, that is
 * the last message the pilot passed: what is allowed changes with each answer, and a card must not go back on it.
 */
export function cardAt(s: Scenario, session: LiveSession): LessonPlace | undefined {
  const route = session.phase === 'flying' ? wholeRouteOf(s, session) : session.route
  const lines = script(s, route)
  const about = (index: number) => {
    const id = lines[index]?.id
    return id && cardOfStep(s, route, id.step, id.nth)
  }
  // Somebody else on the frequency does not change what the pilot has to say.
  const due = talks(s, { ...session, onAir: undefined }) && !(session.onAir?.passed && session.onAir.who === 'pilot')
  const said = session.log.findLast((x) => x.who === 'pilot' && x.passed && x.line >= 0)
  const { stepIndex, lineIndex } = session
  const next = lines[lineIndex]
  return (due ? about(lineIndex) : s.exercise.controlled && said ? about(said.line) : undefined)
    ?? cardNow(s, route, stepIndex, next?.stepIndex === stepIndex ? next.id.nth : undefined)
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
    // The windsock has its own circle on the chart, which draws it beside the runway at any scale.
    case 'windsock':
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
    case 'point':
      return [(s.wingmen ? s.gate : (s.downwindGate ?? s.gate)) ?? pointAhead(s, flight, orders)?.point ?? (s.start === 'arrival' ? usualEntry(s, flight) : usualExit(s)) ?? flight]
  }
}

/** Where each text of the lessons of this exercise comes from. */
export const lessonRefs = (exercise: string): NamedRef[] =>
  lessonsOf(exercise).flatMap(({ title, pauses }) => pauses.flatMap((x) => [x.ref, ...(x.landmark ? [x.landmark.ref] : []), ...(x.briefing ? [x.briefing.ref] : [])].map((ref) => ({ about: `Leçon « ${title} » : ${x.title}`, ref }))))
