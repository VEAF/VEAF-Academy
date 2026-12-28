/**
 * The mistakes of another aircraft with a tower. The tower puts them right, and the pilot of the exercise only has to hear them:
 * they have nothing to say. Which exchange has one is drawn with the flight: see `TowerSlips`.
 */
import type { TowerSlipKind } from '../data/schema'
import { onOtherRunway, type Scenario } from './scenario'

/** One message. `afterS`: this much silence before it. */
export interface Spoken {
  who: 'tower' | 'other'
  text: string
  afterS?: number
}
export type Exchange = readonly Spoken[]

/** The tower waits that long for an answer before it asks for one, in seconds. */
const NO_ANSWER_S = 5

/** The same exchange with this mistake. Unchanged when it cannot be made there: no runway to get wrong, or no read-back at the end. */
export function withSlip(s: Scenario, callsign: string, exchange: Exchange, kind?: TowerSlipKind): Exchange {
  if (!kind) return exchange
  const { corrections } = s.texts
  if (!corrections) throw new Error(`${s.exercise.id} has no words for the mistakes of the others with the tower`)
  const wrong: Spoken = { who: 'tower', text: s.fill(corrections.wrong.value, { callsign }) }
  const [call, ...rest] = exchange
  const readBack = exchange.at(-1)
  if (!call || !rest.length || readBack?.who !== 'other') return exchange
  const before = exchange.slice(0, -1)
  if (kind === 'silent') return [...before, { who: 'tower', text: s.fill(corrections.silent.value, { callsign }), afterS: NO_ANSWER_S }, readBack]
  const said = kind === 'wrongRunway' ? call : readBack
  const text = onOtherRunway(s, said.text)
  if (text === said.text) return exchange
  if (kind === 'readBack') return [...before, { ...readBack, text }, wrong, readBack]
  const again = s.fill(corrections.again.value, { said: call.text.replace(s.interpolate('{station}, '), '') })
  return [{ ...call, text }, wrong, { who: 'other', text: again }, ...rest]
}
