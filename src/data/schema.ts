/**
 * Shape of the data files. The types come from here; the checks themselves run in the tests
 * (`tests/data.test.ts`), so zod is not part of the published app.
 */
import { z } from 'zod'

const text = z.string().trim().min(1)

/** Where a value or a sentence comes from. Nothing goes in without one of these. */
export const refSchema = z.union([
  z.strictObject({
    source: text,
    /** Page, section or table in that source. */
    where: text,
    /** `exact`: as written there. `adapted`: same wording, with our runway, callsign or position. */
    match: z.enum(['exact', 'adapted']),
    note: text.optional(),
  }),
  z.strictObject({ toValidate: text }),
])

const sourced = <T extends z.ZodType>(value: T) => z.strictObject({ value, ref: refSchema })
const positive = z.number().positive()

export const sourcesSchema = z.record(
  text,
  z.strictObject({ title: text, edition: text, url: z.url().optional() }),
)

const phaseSchema = z.strictObject({
  speedKt: positive,
  flapsDeg: z.number().min(0),
  gearDown: z.boolean(),
})
export const phaseNames = ['takeoff', 'climb', 'downwind', 'approach', 'base', 'final'] as const

export const aircraftSchema = z.strictObject({
  id: text,
  name: text,
  rotateKt: sourced(positive),
  climbFpm: sourced(positive),
  stallCleanKt: sourced(positive),
  stallLandingKt: sourced(positive),
  flapLimits: sourced(z.array(z.strictObject({ deg: positive, maxKt: positive })).min(1)),
  gear: sourced(
    z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('fixed') }),
      z.strictObject({ type: z.literal('retractable'), maxKt: positive }),
    ]),
  ),
  bankDeg: sourced(positive),
  phases: z.strictObject({
    takeoff: sourced(phaseSchema),
    climb: sourced(phaseSchema),
    downwind: sourced(phaseSchema),
    approach: sourced(phaseSchema),
    base: sourced(phaseSchema),
    final: sourced(phaseSchema),
  }),
})

const latLon = z.strictObject({ lat: z.number(), lon: z.number() })
const side = z.enum(['left', 'right'])

export const airfieldSchema = z.strictObject({
  id: text,
  name: text,
  station: text,
  /** How the synthetic voice must read it, when it gets the name wrong. */
  stationSpoken: text.optional(),
  elevationFt: sourced(z.number()),
  /** Added to a magnetic direction to get the true one. */
  magneticVariationDeg: sourced(z.number()),
  towerMhz: sourced(positive),
  /** Side of the runway the apron is on, seen along the first runway listed. */
  apron: sourced(z.strictObject({ runway: text, side })),
  runway: sourced(
    z.strictObject({
      widthM: positive,
      ends: z.tuple([latLon.extend({ name: text }), latLon.extend({ name: text })]),
    }),
  ),
  circuits: z.record(text, sourced(z.strictObject({ side }))),
  patternHeightFt: sourced(positive),
  downwindSpacingM: sourced(positive),
  /** Name of a file in `maps/`. */
  map: text,
})

export const mapSchema = z.strictObject({
  attribution: text,
  license: text,
  url: z.url(),
  /** Points as [latitude, longitude]. Land is on the left of the coastline. Absent inland. */
  coastline: z.array(z.tuple([z.number(), z.number()])).min(2).optional(),
  rivers: z.array(z.array(z.tuple([z.number(), z.number()])).min(2)),
})

export const eventNames = [
  'now',
  'crosswindTurn',
  'crosswindEstablished',
  'downwindTurn',
  'downwindJoined',
  'midDownwind',
  'abeamThreshold',
  'baseTurn',
  'baseJoined',
  'baseEstablished',
  'finalTurn',
  'finalJoined',
  'finalEstablished',
  'shortFinal',
  'landed',
  'offRunway',
  'vacated',
] as const

const phase = z.enum(phaseNames)
export const orderSchema = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('hold') }),
  z.strictObject({ do: z.literal('lineUp') }),
  z.strictObject({ do: z.literal('takeoff'), rotateFactor: positive.optional() }),
  z.strictObject({ do: z.literal('leg'), leg: z.enum(['upwind', 'crosswind', 'downwind', 'base', 'final']) }),
  /** Turn by this angle, towards the circuit side or away from it. */
  z.strictObject({ do: z.literal('turn'), towards: z.enum(['circuit', 'outside']), byDeg: positive }),
  z.strictObject({ do: z.literal('configure'), phase }),
  z.strictObject({ do: z.literal('flaps'), phase }),
  z.strictObject({ do: z.literal('speed'), phase }),
  z.strictObject({ do: z.literal('speedFactorOfStall'), factor: positive }),
  /** Height above the circuit height, in feet. */
  z.strictObject({ do: z.literal('climb'), abovePatternFt: z.number() }),
  z.strictObject({ do: z.literal('level') }),
  z.strictObject({ do: z.literal('descend'), fpm: positive }),
  z.strictObject({ do: z.literal('land') }),
  z.strictObject({ do: z.literal('vacate') }),
])

/**
 * When a message may be passed, in the real-time mode. `opens` is absent for an answer to the tower:
 * its window opens as soon as the tower has spoken. Seconds are seconds of flight.
 */
const callSchema = z.strictObject({
  opens: z.enum(eventNames).optional(),
  closes: z.union([z.strictObject({ at: z.enum(eventNames) }), z.strictObject({ afterS: positive })]),
  ref: refSchema,
})

export const exerciseSchema = z.strictObject({
  id: text,
  aircraft: text,
  airfield: text,
  runway: text,
  callsign: sourced(z.strictObject({ short: text, spoken: text })),
  /** Direction as the tower gives it: magnetic. */
  wind: sourced(z.strictObject({ fromDeg: z.number().min(0).max(360), kt: z.number().min(0) })),
  steps: z
    .array(
      z.strictObject({
        id: text,
        decideAt: z.enum(eventNames),
        options: z
          .array(
            z.strictObject({
              id: text,
              correct: z.literal(true).optional(),
              orders: z.array(orderSchema).min(1),
              /** Orders added later, when the aircraft gets there. */
              then: z.strictObject({ at: z.enum(eventNames), orders: z.array(orderSchema).min(1) }).optional(),
              /** Wrong options only: how long the aircraft flies the mistake, in simulated seconds. */
              showForS: positive.optional(),
            }),
          )
          .min(3)
          .max(4),
        /** When the message is due. Absent when the step has no message. */
        radioAt: z.enum(eventNames).optional(),
        /** One window for each message of the pilot, in the same order. */
        calls: z.array(callSchema).min(1).optional(),
        /**
         * Real-time mode: this step needs the answer of the tower at the step `from`. Without it, the
         * exercise stops once the aircraft has been at the place of the decision for `waitS` seconds.
         */
        needsClearance: z.strictObject({ from: text, waitS: z.number().min(0), ref: refSchema }).optional(),
      }),
    )
    .min(1),
})

const lineSchema = z.discriminatedUnion('who', [
  z.strictObject({ who: z.literal('tower'), text, ref: refSchema }),
  z.strictObject({
    who: z.literal('pilot'),
    cue: text,
    /** Real-time mode: when this message is due. Shown after a mistake only. */
    when: text,
    elements: z.array(z.strictObject({ role: text, text })).min(1),
    wrong: z.array(z.strictObject({ text, why: text })).min(2).max(3),
    /** Real-time mode: labels that do not belong in this message. */
    traps: z.array(z.strictObject({ text, why: text })).min(2).max(4),
    ref: refSchema,
  }),
])

export const exerciseTextsSchema = z.strictObject({
  title: text,
  intro: z.array(text).min(1),
  steps: z.record(
    text,
    z.strictObject({
      title: text,
      situation: text,
      question: text,
      /** By option id. */
      options: z.record(text, z.strictObject({ text, explain: text })),
      ref: refSchema,
      radio: z.array(lineSchema).optional(),
      /** Why there is nothing to say, for a step without a message. */
      silence: text.optional(),
      /** Why the exercise stops here without a clearance, for a step that needs one. */
      noClearance: text.optional(),
    }),
  ),
})

export type Ref = z.infer<typeof refSchema>
export type Sources = z.infer<typeof sourcesSchema>
export type Aircraft = z.infer<typeof aircraftSchema>
export type PhaseName = (typeof phaseNames)[number]
export type Airfield = z.infer<typeof airfieldSchema>
export type AirfieldMap = z.infer<typeof mapSchema>
export type Call = z.infer<typeof callSchema>
export type EventName = (typeof eventNames)[number]
export type OrderData = z.infer<typeof orderSchema>
export type Exercise = z.infer<typeof exerciseSchema>
export type ExerciseTexts = z.infer<typeof exerciseTextsSchema>
export type RadioLine = z.infer<typeof lineSchema>
export type PilotLine = Extract<RadioLine, { who: 'pilot' }>
