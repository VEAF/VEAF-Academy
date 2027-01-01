import { answerOther, backToDecision, chooseAction, currentLine, keepQuiet, leaveRadio, messagePassed, mustAnswer, rightAnswer, skipAhead, startSession, type Session } from './session'
import { intentsOf, isEarly, stepAt } from './route'
import { buildScenario, inCircuit, type Scenario } from './scenario'
import { fromAxis, NM_TO_M, type Point } from '../sim/geo'
import { arcEnd } from './tacan'

/** Flies the rest of the exercise without a mistake, or until this is true. `visit` sees everything that happens. `says`: what the pilot announces, where a message lets them choose. What they may say before its time is left out: a leader would only announce a departure there. */
export function flyOn(s: Scenario, session: Session, visit?: (session: Session) => void, says?: string, until?: (session: Session) => boolean): Session {
  const now = (next: Session) => {
    session = next
    visit?.(next)
  }
  while (session.phase !== 'finished' && !until?.(session)) {
    if (session.phase === 'decision') {
      const right = stepAt(s, session.route, session.stepIndex).options.find((o) => o.correct)
      if (!right) throw new Error(`Step ${session.stepIndex} has no right answer`)
      now(chooseAction(s, session, right.id))
    } else if (session.phase === 'correction') now(backToDecision(session))
    else if (session.phase === 'radio') {
      const line = currentLine(s, session)
      const intent = line?.who === 'pilot' ? intentsOf(line).find((x) => x && x === says) ?? (isEarly(line) && null) : undefined
      now(messagePassed(s, session, intent))
    }
    else if (session.phase === 'heard') now(mustAnswer(session) ? answerOther(s, session, rightAnswer(s, session)!) : keepQuiet(s, session))
    else if (session.phase === 'radioDone') now(leaveRadio(s, session))
    else session = skipAhead(s, session, visit)
  }
  return session
}

/** Flies the whole exercise without a mistake. `atDecision` sees the session before each choice. */
export function flyPerfectly(s: Scenario, atDecision?: (session: Session) => void, says?: string): Session {
  const start = startSession(s)
  if (start.phase === 'decision') atDecision?.(start)
  return flyOn(s, start, (session) => session.phase === 'decision' && atDecision?.(session), says)
}

const flights = new WeakMap<Scenario, Point[]>()

/** Where aircraft land the other way, nobody flies a whole circuit on one runway. Its picture is the one of a circuit there all the same. */
const asOneWay = (s: Scenario): Scenario =>
  s.exercise.runwayUse ? buildScenario({ ...s.exercise, runway: s.runway, runwayUse: undefined }, s.rawTexts, s.aircraft, s.airfield, s.map, s.conditions) : s

/** The last lap of the exercise from the parking, alone and without wind, as the model flies it: from the runway line and back to it. */
function lapOf(s: Scenario): Point[] {
  if (s.leads) return lapOf(s.leads)
  const known = flights.get(s)
  if (known) return known
  const whole = asOneWay(s)
  const calm: Scenario = { ...whole, start: 'parking', others: [], across: undefined, apart: undefined, heardRunway: undefined, wingmen: 0, world: { ...whole.world, wind: { ...whole.world.wind, kt: 0 } } }
  const { trail } = flyPerfectly(calm)
  const out = trail.map((p) => inCircuit(s, p).out)
  const downwind = out.findLastIndex((x) => x > s.spacingM / 2)
  const from = out.findLastIndex((x, i) => i < downwind && x < ON_LINE_M)
  const to = out.findIndex((x, i) => i > downwind && x < ON_LINE_M)
  const lap = trail.slice(from, to + 1).map(({ x, y }) => ({ x, y }))
  flights.set(s, lap)
  return lap
}
const ON_LINE_M = 5

/**
 * The circuit, for the map, as on a chart: the straight legs that the aircraft flies, extended until they meet, with corners a
 * little round. It is a picture: only the way back to the initial point is made
 * from its corners. The other aircraft fly their own circuit, and the wind moves them away from it.
 */
export function circuitOutline(corners: Point[]): Point[] {
  // The line of an ILS: see `circuitCorners`.
  if (corners[0] === corners[1]) return [corners[1]!, corners[2]!]
  return corners.flatMap((corner, i) => {
    const towards = (to: Point) => {
      const m = Math.hypot(to.x - corner.x, to.y - corner.y)
      return { x: (to.x - corner.x) / m, y: (to.y - corner.y) / m }
    }
    const [back, on] = [towards(corners.at(i - 1)!), towards(corners[(i + 1) % corners.length]!)]
    // From the leg before to the leg after, around the centre of the corner.
    return Array.from({ length: CORNER_STEPS + 1 }, (_, n) => {
      const a = (n / CORNER_STEPS) * (Math.PI / 2)
      const [b, o] = [CORNER_M * (1 - Math.sin(a)), CORNER_M * (1 - Math.cos(a))]
      return { x: corner.x + back.x * b + on.x * o, y: corner.y + back.y * b + on.y * o }
    })
  })
}
/** The corners of the drawing are this round: tighter than the turn of the aircraft, which cuts them a little. */
const CORNER_M = 500
const CORNER_STEPS = 10

/**
 * The four corners around it, in the order of the flight, from the end of the climb: where its legs are. For an approach by the
 * ILS or the TACAN, nobody flies a circuit: the line of the runway takes its place, up to where the aircraft joins it.
 */
export function circuitCorners(s: Scenario): [Point, Point, Point, Point] {
  if (s.instruments) {
    const [near, far] = [s.world.runway, s.tacan ? arcEnd(s) : fromAxis(s.world.runway, -s.exercise.ils!.value.meetsNm * NM_TO_M, 0)]
    return [near, near, far, far]
  }
  // Halfway between the runway line and the downwind leg, the aircraft flies straight.
  const middle = s.spacingM / 2
  const lap = lapOf(s).map((p) => inCircuit(s, p))
  const far = lap.find((p) => p.out >= middle)!.along
  const near = lap.findLast((p) => p.out >= middle)!.along
  const corner = (a: number, out: number) => fromAxis(s.world.runway, a, out * s.circuitSign)
  return [corner(far, 0), corner(far, s.spacingM), corner(near, s.spacingM), corner(near, 0)]
}

/**
 * The circuit for a pilot who does not know the runway in use: as long on both sides of the runway, so the same picture for
 * both of them, corner by corner. Nothing: each runway has its own side, or the tower gives it. Any picture would tell it.
 */
export function neutralCorners(s: Scenario): Point[] | undefined {
  const { circuits } = s.airfield
  if (s.gate || s.instruments || circuits[s.runway]!.value.side === circuits[s.otherRunway]!.value.side) return undefined
  const middle = s.runwayLengthM / 2
  const longest = Math.max(...circuitCorners(s).map((p) => Math.abs(inCircuit(s, p).along - middle)))
  // The flights of the two runways are not the same to the metre.
  const half = Math.ceil(longest / NEUTRAL_STEP_M) * NEUTRAL_STEP_M * (s.runway < s.otherRunway ? 1 : -1)
  const corner = (a: number, out: number) => fromAxis(s.world.runway, middle + a, out * s.circuitSign)
  return [corner(half, 0), corner(half, s.spacingM), corner(-half, s.spacingM), corner(-half, 0)]
}
const NEUTRAL_STEP_M = 200
