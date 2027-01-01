/** The report of a flight: what it counts, and its copy for Discord. */
import type { Mark } from './exam/format'
import { faultTitle, titleOf } from './components/titles'
import { results, type Fault, type LiveSession, type Result } from './exercise/live'
import { scenarioAt, scenarioOfStep, laps, type Route } from './exercise/route'
import type { Scenario } from './exercise/scenario'
import type { Session } from './exercise/session'
import { replyResults } from './exercise/slips'
import { LONGEST_COPY } from './feedback'
import { clock, format, ui } from './ui'

const texts = ui.report.copy

export interface Counts {
  /** What the app said in place of the pilot is not in it. */
  total: number
  right: number
  /** A mistake, then the right message. */
  recovered: number
  toReview: number
  unsaid: number
  skipped: number
}
export function countsOf(all: readonly Pick<Result, 'outcome' | 'recovered'>[]): Counts {
  const count = (like: (x: (typeof all)[number]) => boolean) => all.filter(like).length
  const skipped = count((x) => x.outcome === 'skipped')
  return {
    total: all.length - skipped, skipped,
    right: count((x) => x.outcome === 'right'),
    recovered: count((x) => x.outcome === 'faulty' && Boolean(x.recovered)),
    toReview: count((x) => x.outcome === 'faulty' && !x.recovered),
    unsaid: count((x) => x.outcome === 'unsaid'),
  }
}

/** The mark of a flight in real time: what its report counts. */
export function markOf(s: Scenario, session: LiveSession): Mark {
  const { right, total } = countsOf([...results(s, session), ...replyResults(session, session.faults)])
  return { right, total, stopped: session.phase === 'stopped' }
}

/** Step by step, the app asks again until the answer is right: there is nothing to recover. `skipped`: places in the route. */
export function stepCounts({ route, scores }: Pick<Session, 'route' | 'scores'>, skipped: readonly number[]): { total: number; right: number } {
  const lap = laps(route)
  const right = route.filter((step, i) => !skipped.includes(i) && !scores.some((x) => x.step === step && x.lap === lap[i])).length
  return { right, total: right + scores.length }
}

interface Item {
  title: string
  why: string
  /** What the pilot said. Left out when the message of Discord is too long. */
  said?: string
}
interface Part {
  title: string
  items: Item[]
}

/** One message of Discord. Too long, it loses what the pilot said, then the last mistakes. */
function written(head: string[], parts: Part[]): string {
  const draft = (withWords: boolean, most: number) => {
    let left = most
    return [...head, ...parts.filter((x) => x.items.length).flatMap(({ title, items }) => {
      const shown = items.slice(0, left)
      left -= shown.length
      const lines = shown.map(({ title, why, said }) => format(texts.item, { title, why: withWords && said ? format(texts.said, { why, text: said }) : why }))
      return ['', `**${title}**`, ...lines, ...(shown.length < items.length ? [format(texts.more, { n: items.length - shown.length })] : [])]
    })].join('\n')
  }
  let most = parts.reduce((n, x) => n + x.items.length, 0)
  const whole = draft(true, most)
  if (whole.length <= LONGEST_COPY) return whole
  while (most > 0 && draft(false, most).length > LONGEST_COPY) most--
  return draft(false, most)
}

const headOf = (s: Scenario, route: Route, t: number, mode: string): string[] => [
  `**${texts.title}**`,
  [mode, s.texts.title].join(' · '),
  [s.aircraft.name, s.airfield.name, format(texts.runway, { runway: scenarioAt(s, route).runway }), clock(t)].join(' · '),
  '',
]

/** A flight in real time. */
export function liveText(s: Scenario, session: LiveSession, exam: boolean): string {
  const messages = results(s, session)
  const replies = replyResults(session, session.faults)
  const counts = countsOf([...messages, ...replies])
  const item = (title: string, faults: readonly Fault[], during: Scenario): Item => {
    const last = faults.at(-1)!
    return { title, why: faults.map((x) => faultTitle(x, true).toLowerCase()).filter((x, i, all) => all.indexOf(x) === i).join(', '), ...(last.message && { said: during.interpolate(last.message.text) }) }
  }
  const faulty = [
    ...messages.map((x) => ({ ...x, title: titleOf(s, x.id.step, x.id.lap), during: scenarioOfStep(s, session.route, x.id.step, x.id.lap) })),
    ...replies.map((x) => ({ ...x, title: x.slip ? format(ui.report.reply, { callsign: x.slip.callsign }) : ui.report.needless, during: s })),
  ].filter((x) => x.outcome === 'faulty')
  const items = (recovered: boolean) => faulty.filter((x) => Boolean(x.recovered) === recovered).map((x) => item(x.title, x.faults, x.during))
  return written([
    ...headOf(s, session.route, session.flight.t, exam ? ui.feedback.exam : ui.modes.live),
    ...(session.phase === 'stopped' ? [ui.report.stopped] : []),
    format(texts.right, { n: counts.right, total: counts.total }),
    ...(['toReview', 'recovered', 'unsaid', 'skipped'] as const).filter((x) => counts[x]).map((x) => format(texts[x], { n: counts[x] })),
  ], [{ title: ui.report.toReview, items: items(false) }, { title: ui.report.recovered, items: items(true) }])
}

/** An exercise step by step. */
export function stepsText(s: Scenario, session: Pick<Session, 'route' | 'scores' | 'flight'>, skipped: readonly number[]): string {
  const { right, total } = stepCounts(session, skipped)
  const { scores } = session
  const items = scores.map(({ step, lap, actionErrors, radioErrors }): Item => ({
    title: titleOf(s, step, lap),
    why: [...(actionErrors ? [format(texts.actions, { n: actionErrors })] : []), ...(radioErrors ? [format(texts.radio, { n: radioErrors })] : [])].join(', '),
  }))
  return written([
    ...headOf(s, session.route, session.flight.t, ui.modes.steps),
    format(texts.stepsRight, { n: right, total }),
    ...(scores.length ? [format(texts.stepsWrong, { n: scores.length })] : []),
    ...(skipped.length ? [format(texts.skipped, { n: skipped.length })] : []),
  ], [{ title: ui.report.toReview, items }])
}
