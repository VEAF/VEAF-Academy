/**
 * The journal of a flight: what was drawn, and what the pilot did. The engine always does the same with the same orders,
 * so this is enough to fly it again: see `replay.ts`. No position is kept, and nothing about the pilot or their browser.
 */
import { withoutBase } from '../exercise/lesson'
import type { Reply } from '../exercise/slips'
import type { FastSpeed, Message, RadioName } from '../exercise/live'
import { drawnOthers } from '../exercise/participants'
import { loadScenario, worldOf, type Flight, type Scenario } from '../exercise/scenario'
import type { Conditions } from '../exercise/conditions'
import type { ScenarioFile } from '../scenario/format'

/** Changes when an old journal cannot be read any more. */
export const FORMAT = 1

export type JournalMode = 'steps' | 'live' | 'lesson'

/** A moment of the flight: after this many changes of this entry. `next`: that many moments later, in what the app flew in place of the pilot. */
export interface Place {
  entry: number
  k: number
  next?: number
}

/** What moves the flight. Each one is a function of the engine, with what it was given. */
export type Move =
  /** `n` steps of 0.1 s. `fast`: the pilot goes faster, up to ×20. `silent`: without the voices. `heard`: somebody talks, step by step. */
  | { do: 'fly'; n: number; fast?: true; silent?: true; heard?: true }
  | { do: 'heard'; fast?: true }
  | { do: 'cut' }
  | { do: 'say'; line: number; message: Message }
  /** No message: step by step, with a tower, there are no words for it. */
  | { do: 'answer'; message?: Reply }
  /** Another frequency: see `Orders.tuned`. Nothing: the one of the airfield. */
  | { do: 'tune'; to?: string }
  /** With two radios, another preset on one of them: see `Orders.presets`. */
  | { do: 'change'; radio: RadioName; preset: number }
  /** Step by step: nothing to answer to what the others have just said. `wrong`: there was. */
  | { do: 'quiet'; wrong?: true }
  | { do: 'comeBack' }
  | { do: 'toReport' }
  | { do: 'skip' }
  | { do: 'choose'; option: string; wrong?: true }
  | { do: 'retry' }
  /** `asked`: nothing was wrong, but something was missing, and somebody asked for it. */
  | { do: 'missed'; text?: string; flight?: true; nth?: number; asked?: true }
  | { do: 'passed'; intent?: string | null; text?: string }
  | { do: 'next' }
  /** Somewhere else in the film. `film`: in the one of a lesson, known from its beginning. */
  | { do: 'go'; to: Place }
  | { do: 'go'; film: number }
  | { do: 'goOn' }

/** What does not move it, but helps to understand. */
export type Note =
  | { do: 'pause' | 'compose' | 'card' | 'voices'; on: boolean }
  /** What the buttons ask for: `kept` without holding one. No rate: the usual speed. */
  | { do: 'speed'; rate?: FastSpeed; kept?: true }
  /** The moment looked at on the time bar, in seconds of flight. Nothing: back to the present. */
  | { do: 'look'; to?: number }
  /** `quiet`: an oversight that only the results tell. `again`: the same one, that the pilot is told after all. */
  | { do: 'fault'; kind: string; said?: string; why?: string[]; quiet?: true; again?: true }
  | { do: 'noSound'; files: string[]; error: string }
  | { do: 'error'; error: string; where?: string[] }
  | { do: 'over'; phase: string }
  | { do: 'left' }

/** `t`: second of flight. `at`: second since the beginning, on the clock of the pilot. */
export type Entry = (Move | Note) & { t: number; at: number }

export interface Journal {
  format: number
  id: string
  /** The commit of the app. */
  version: string
  date: string
  mode: JournalMode
  exam: boolean
  lesson?: string
  exercise: string
  conditions?: Conditions
  flight: Flight
  /** The scenario of this flight, and the number of its draw: together, they make the same situation again. Absent for a lesson, and in older journals. */
  draw?: { number: number; scenario: ScenarioFile }
  /** What the pilot chose, and the seed of the order of the choices: it changes what they see, not the flight. */
  settings: Record<string, string | number | boolean>
  entries: Entry[]
  /** Too long: what follows is missing. */
  full?: true
  /** Where the flight is now, to check a replay. */
  last: Last
}
export interface Last {
  t: number
  phase: string
  step: number
  x: number
  y: number
  altitudeFt: number
  messages: number
  mistakes: number
}

/** What was drawn for this flight, to make it again. */
export function drawnFor(s: Scenario): Pick<Journal, 'exercise' | 'conditions' | 'flight'> {
  // The exercise gives the role of the pilot. The other aircraft are in the flight of their leader.
  const { others, slips, helicopter, first, firstSlips, firstFrom, beside, queue, movements } = drawnOthers(worldOf(s))
  return {
    exercise: s.exercise.id,
    conditions: s.conditions,
    flight: {
      start: s.start,
      from: s.from,
      ...(s.mission && { mission: true }),
      ...(s.radio && { radio: true }),
      ...(s.handover && { handover: true }),
      weatherKnown: s.weatherKnown,
      others,
      theirs: (s.theirs ?? s).aircraft.id,
      callsign: { name: s.callsign.short },
      aircraft: s.aircraft.id,
      slips,
      ...(s.stops && { stops: true }),
      helicopter,
      points: s.points,
      gate: s.gate?.name,
      waits: s.sequence === 'waits',
      taken: s.sequence === 'around',
      first,
      ...(firstSlips && { firstSlips }),
      ...(firstFrom && { firstFrom }),
      ...(beside && { beside }),
      ...(queue && { queue }),
      ...(movements && { movements }),
      ...(s.heardRunway && { heardRunway: true }),
      wind: s.wind,
      qnhHpa: s.qnhHpa,
      wingmen: s.wingmen,
      together: s.together,
      ilsSide: s.ils?.side,
    },
  }
}
/** A lesson leaves out some messages of its exercise: the same ones again. */
export function scenarioOf({ mode, exercise, conditions, flight }: Pick<Journal, 'mode' | 'exercise' | 'conditions' | 'flight'>): Scenario {
  const s = loadScenario(exercise, conditions, flight)
  return mode === 'lesson' ? withoutBase(s) : s
}

type Flown = { phase: string; stepIndex: number; flight: { t: number; x: number; y: number; altitudeFt: number }; log: readonly unknown[] } & ({ faults: readonly unknown[] } | { scores: readonly { actionErrors: number; radioErrors: number }[] })
const rounded = (x: number) => Math.round(x * 10) / 10
export const lastOf = (session: Flown): Last => ({
  t: rounded(session.flight.t),
  phase: session.phase,
  step: session.stepIndex,
  x: rounded(session.flight.x),
  y: rounded(session.flight.y),
  altitudeFt: rounded(session.flight.altitudeFt),
  messages: session.log.length,
  mistakes: 'faults' in session ? session.faults.length : session.scores.reduce((n, x) => n + x.actionErrors + x.radioErrors, 0),
})
