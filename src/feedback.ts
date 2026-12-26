/** The remarks of the pilots: what goes with them, and how they are written when the pilot copies them. */
import { circuitGivesRunway } from './exercise/route'
import type { Scenario } from './exercise/scenario'
import type { Journal } from './journal/format'
import { clock, format, ui } from './ui'

export type Kind = 'idea' | 'problem'
/** What a flight or a lesson says of the moment on screen. */
export interface Moment {
  step: string
  runway: string
  time: string
}
/** What the app adds by itself. The pilot sees all of it before they send, and nothing else goes. */
export type Context = Partial<Moment> & { mode: string; exercise: string; aircraft: string; airfield: string; version: string }

/** As in the service, which refuses more. */
export const LONGEST_TEXT = 1500
export const LONGEST_NAME = 40
const LONGEST_DETAIL = 120

/** The moment of a flight. The runway is not given to a pilot who still has to find it. `over`: nothing to find any more. */
export const momentOf = (s: Scenario, view: Parameters<typeof circuitGivesRunway>[1], step: string, over: boolean): Moment => ({
  step, runway: !over && circuitGivesRunway(s, view) ? ui.feedback.unknownRunway : s.runway, time: clock(view.flight.t),
})

const labels = ui.feedback.context
/** Without what is not known, in the order of the window. */
export const linesOf = (context: Context) =>
  (Object.keys(labels) as (keyof typeof labels)[]).flatMap((key) => (context[key] ? [{ key, label: labels[key], value: context[key].slice(0, LONGEST_DETAIL) }] : []))

export interface Feedback {
  kind: Kind
  text: string
  name: string
  context: Context
  /** The journal of a flight, when the pilot joins it: see `journal/format.ts`. */
  flight?: Journal
}
/** For the service: the same lines as on screen. */
export const bodyOf = ({ kind, text, name, context, flight }: Feedback) => ({
  kind, text: text.trim(), name: name.trim(), context: Object.fromEntries(linesOf(context).map((x) => [x.key, x.value])), ...(flight && { flight }),
})
/** For who sends it by themselves. */
export function asText({ kind, text, name, context, flight }: Feedback): string {
  const lines = [...(name.trim() ? [{ label: ui.feedback.name, value: name.trim() }] : []), ...linesOf(context)]
  return [format(ui.feedback.copyTitle, { kind: ui.feedback.kinds[kind] }), '', text.trim(), '', ...lines.map((x) => format(ui.feedback.line, x)), ...(flight ? ['', ui.feedback.flight.copied, JSON.stringify(flight)] : [])].join('\n')
}
