import { backToDecision, chooseAction, currentLine, leaveRadio, messagePassed, skipAhead, startSession, type Session } from './session'
import { choicesOf, stepAt } from './route'
import { inCircuit, type Scenario } from './scenario'
import { fromAxis, type Point } from '../sim/geo'

/** Flies the rest of the exercise without a mistake. `visit` sees everything that happens. `says`: what the pilot announces, where a message lets them choose. */
export function flyOn(s: Scenario, session: Session, visit?: (session: Session) => void, says?: string): Session {
  const now = (next: Session) => {
    session = next
    visit?.(next)
  }
  while (session.phase !== 'finished') {
    if (session.phase === 'decision') {
      const right = stepAt(s, session.route, session.stepIndex).options.find((o) => o.correct)
      if (!right) throw new Error(`Step ${session.stepIndex} has no right answer`)
      now(chooseAction(s, session, right.id))
    } else if (session.phase === 'correction') now(backToDecision(session))
    else if (session.phase === 'radio') {
      const line = currentLine(s, session)
      const intent = line?.who === 'pilot' ? choicesOf(line).find((x) => x.intent === says)?.intent : undefined
      now(messagePassed(s, session, intent))
    }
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

/** The last lap of the exercise from the parking, alone and without wind, as the model flies it: from the runway line and back to it. */
function lapOf(s: Scenario): Point[] {
  const known = flights.get(s)
  if (known) return known
  const calm: Scenario = { ...s, start: 'parking', others: [], wingmen: 0, world: { ...s.world, wind: { ...s.world.wind, kt: 0 } } }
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
 * little round. It is a picture: no aircraft follows it, and the wind moves them away from it.
 */
export function circuitOutline(s: Scenario): Point[] {
  const corners = circuitCorners(s)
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

/** The four corners around it, in the order of the flight, from the end of the climb: where its legs are. */
export function circuitCorners(s: Scenario): [Point, Point, Point, Point] {
  // Halfway between the runway line and the downwind leg, the aircraft flies straight.
  const middle = s.spacingM / 2
  const lap = lapOf(s).map((p) => inCircuit(s, p))
  const far = lap.find((p) => p.out >= middle)!.along
  const near = lap.findLast((p) => p.out >= middle)!.along
  const corner = (a: number, out: number) => fromAxis(s.world.runway, a, out * s.circuitSign)
  return [corner(far, 0), corner(far, s.spacingM), corner(near, s.spacingM), corner(near, 0)]
}
