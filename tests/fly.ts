import { directions } from '../src/exercise/arrival'
import { comeBack, dueIntent, isTimeToTune, lineNow, lineOver, readyToTalk, reply, rightMessage, script, SENTENCE_S, speak, startLive, tickLive, tune, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { choicesOf, scenarioAt } from '../src/exercise/route'
import { callsignOf, loadScenario, runwayDirections, wingmenCounts, type Flight, type Scenario } from '../src/exercise/scenario'
import { rightReply } from '../src/exercise/slips'
import { turnNow } from '../src/exercise/traffic'

/** Every way to fly the exercises, for any aircraft: these flights are the same ones for each of them. */
export interface Case {
  name: string
  exercise: string
  runway: '07' | '25' | '13' | '31'
  flight: Partial<Flight>
  /** What the pilot announces, by the name of the step. Absent, or not offered: the usual thing. */
  says?: Record<string, string>
  /** Knots, and degrees off the runway. */
  wind?: { kt: number; off: number }
}

export function scenarioOf({ exercise, runway, flight, wind = { kt: 10, off: 20 } }: Case, aircraft: string): Scenario {
  const { deg } = runwayDirections(loadScenario(exercise).airfield).find((x) => x.name === runway)!
  const blows = { fromDeg: (Math.round((deg + wind.off) / 10) * 10 + 360) % 360, kt: wind.kt }
  return loadScenario(exercise, { wind: blows, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], aircraft, wind: blows, ...flight })
}

const STOP = { downwind: 'stop', final: 'stop', break: 'stop', 'descend-downwind': 'stop', 'direct-final': 'stop' }
/** Nobody flies longer than that, in seconds. */
const LONGEST_S = 4500

/**
 * Flies in real time, and says each thing as soon as it is right, or `lateS` seconds after it, by the name of the step (`all`: the
 * others). An answer to the tower is not one of them. A pilot who has left comes back once.
 */
export function flyCase(s: Scenario, says: Record<string, string> = {}, visit?: (x: LiveSession) => void, lateS: Record<string, number> = {}, answers = false): LiveSession {
  let x = startLive(s)
  let readyT: number | undefined
  const said: Record<string, string> = { ...STOP, ...says }
  const touched = () => x.route.some((i) => s.exercise.steps[i]!.id === 'touch-and-go')
  for (;;) {
    if (x.phase !== 'flying') {
      const back = comeBack(s, x)
      if (back === x) return x
      x = back
    }
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
    else if (answers && x.slip && !x.slip.lenient) x = reply(s, x, rightReply(s, x.slip, x.flight), true)
    else if (isTimeToTune(s, x)) x = tune(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const { stepIndex, opens } = script(s, route)[x.lineIndex]!
      const step = s.exercise.steps[route[stepIndex]!]!.id
      const line = lineNow(s, x)
      const wanted = says.firstLap && !touched() && (step === 'downwind' || step === 'final') ? says.firstLap : said[step]
      const due = dueIntent(s, x)
      readyT ??= x.flight.t
      if (due !== 'delay' && x.flight.t - readyT < ((opens && lateS[step]) ?? lateS.all ?? 0)) {
        x = tickLive(s, x)
        continue
      }
      readyT = undefined
      const intent = due === 'delay' ? due : (choicesOf(line).find((c) => c.intent === wanted)?.intent ?? due)
      const here = scenarioAt(s, route, stepIndex)
      x = speak(s, x, x.lineIndex, rightMessage(here, line, intent, turnNow(here, line, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > LONGEST_S) throw new Error(`Never ends: ${s.exercise.steps[x.route.at(-1)!]!.id}`)
  }
}

const runways = ['07', '25'] as const
const ways = ['downwind', 'base', 'final'] as const
const somebody: Flight['others'] = [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 10 } }]
const AUTO = 'auto-information'
/** A break for a flight only. Straight in, two aircraft at most. By a reporting point, the ways depend on it: the usual ones are enough. */
const waysFor = (wingmen: number) => (wingmen === 3 ? (['break'] as const) : wingmen ? ([...ways, 'break'] as const) : ways)

const circuits: Case[] = runways.flatMap((runway) => [
  { name: `${runway}, a touch-and-go then a landing`, exercise: AUTO, runway, flight: {}, says: { firstLap: 'touch' } },
  { name: `${runway}, a touch-and-go with somebody in the circuit`, exercise: AUTO, runway, flight: { others: somebody }, says: { firstLap: 'touch' } },
  ...ways.map((way, i): Case => ({ name: `${runway}, out of the zone, then back by ${way}`, exercise: AUTO, runway, flight: { points: i % 2 === 1 }, says: { airborne: 'leave', arrival: way, 'to-point': way } })),
])
const departures: Case[] = runways.flatMap((runway) => ([1, 3] as const).flatMap((wingmen) => [false, true].map((points): Case => (
  { name: `${runway}, ${wingmen} wingmen take off, points: ${points}`, exercise: AUTO, runway, flight: { wingmen, points, together: points && wingmen === 1 } }
))))
const arrivals: Case[] = runways.flatMap((runway) => wingmenCounts.flatMap((wingmen) => waysFor(wingmen).flatMap((way) => [
  ...directions.map((from, i): Case => ({ name: `${runway}, ${wingmen} wingmen from the ${from}: ${way}`, exercise: AUTO, runway, flight: { start: 'arrival', from, wingmen, others: i % 2 ? somebody : [] }, says: { arrival: way }, wind: { kt: 5 + 3 * i, off: i % 2 ? 30 : -30 } })),
  ...[false, true].map((points): Case => ({ name: `${runway}, ${wingmen} wingmen from above the field, points ${points}: ${way}`, exercise: AUTO, runway, flight: { start: 'arrival', from: 'south', wingmen, points }, says: { arrival: 'overhead', 'to-point': 'overhead', overhead: way } })),
  { name: `${runway}, ${wingmen} wingmen by a point: ${way}`, exercise: AUTO, runway, flight: { start: 'arrival', from: 'west', wingmen, points: true }, says: { 'to-point': way } },
])))
const towers: Case[] = runways.flatMap((runway) => [
  { name: `${runway}, a circuit with the tower`, exercise: 'tour-de-piste', runway, flight: {}, says: { contact: 'circuit' } },
  ...['OQIZO', 'UMZEL', 'ZINDE'].map((gate): Case => ({ name: `${runway}, out by ${gate}`, exercise: 'tour-de-piste', runway, flight: { gate }, says: { contact: 'point' } })),
  ...directions.map((from, i): Case => ({ name: `${runway}, in from the ${from}`, exercise: 'tour-de-piste', runway, flight: { start: 'arrival', from, waits: i % 2 === 0 } })),
])
const kobuleti: Case[] = directions.map((from, i) => ({ name: `Kobuleti Tower, in from the ${from}`, exercise: 'tour-kobuleti', runway: '07', flight: { start: 'arrival', from, waits: i % 2 === 1 } }))

const towerFlights: Case[] = [
  { name: '07, two aircraft out by OQIZO', exercise: 'tour-de-piste', runway: '07', flight: { gate: 'OQIZO', wingmen: 1, together: true } },
  { name: '25, four aircraft out by ZINDE', exercise: 'tour-de-piste', runway: '25', flight: { gate: 'ZINDE', wingmen: 3 } },
  { name: '07, two aircraft in for a break, from the south', exercise: 'tour-de-piste', runway: '07', flight: { start: 'arrival', from: 'south', wingmen: 1, taken: true } },
  { name: '25, two aircraft in without a break, from the west', exercise: 'tour-de-piste', runway: '25', flight: { start: 'arrival', from: 'west', wingmen: 1 }, says: { 'lead-arrival': 'land' } },
  { name: '25, four aircraft in for a break, from the west', exercise: 'tour-de-piste', runway: '25', flight: { start: 'arrival', from: 'west', wingmen: 3, waits: true } },
  { name: 'Kobuleti Tower, two aircraft in for a break, from the north', exercise: 'tour-kobuleti', runway: '25', flight: { start: 'arrival', from: 'north', wingmen: 1, taken: true } },
  { name: 'Kobuleti Tower, four aircraft in for a break, from the west', exercise: 'tour-kobuleti', runway: '07', flight: { start: 'arrival', from: 'west', wingmen: 3 }, says: { 'lead-arrival': 'break' } },
]

export const cases = { circuits, departures, arrivals, towers: [...towers, ...kobuleti], towerFlights }
