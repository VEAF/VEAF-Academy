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
  z.strictObject({ title: text, edition: text, url: z.url().optional(), /** It is only about this aircraft. */ aircraft: text.optional() }),
)

const phaseSchema = z.strictObject({
  speedKt: positive,
  flapsDeg: z.number().min(0),
  gearDown: z.boolean(),
})
export const phaseNames = ['takeoff', 'climb', 'arrival', 'downwind', 'approach', 'base', 'final'] as const

/** Words on screen, and how the synthetic voice says them. */
const spokenSchema = z.strictObject({ short: text, spoken: text })

/** The radio that the pilot sets, the same in every aircraft. `startMhz`: what it shows when a flight begins, where there is nobody. */
export const radioSchema = z.strictObject({ bandsMhz: sourced(z.array(z.tuple([positive, positive])).min(1)), startMhz: sourced(positive) })

/** The callsigns a pilot chooses from: a name, which is also the one of their flight. */
export const callsignsSchema = sourced(
  z.strictObject({
    /** `helicopter`: no pilot of an aeroplane has this name. */
    names: z.array(spokenSchema.extend({ kind: z.enum(['plane', 'helicopter']).optional(), /** What this flight usually flies, for the other aircraft: a pilot chooses freely. Absent: unknown, and no other aircraft has this name. */ aircraft: text.optional(), /** Not a flight of the VEAF: a name for the other aircraft only, never offered to the pilot. */ invented: z.literal(true).optional() })).min(2),
    /** What follows the name for one aircraft of a flight, from the leader. */
    members: z.array(spokenSchema).length(4),
  }),
)

export const aircraftSchema = z.strictObject({
  id: text,
  name: text,
  /** What the pilots call it on the radio, for the exercises that say it: `{type}`. */
  radioName: sourced(spokenSchema).optional(),
  rotateKt: sourced(positive),
  climbFpm: sourced(positive),
  stallCleanKt: sourced(positive),
  stallLandingKt: sourced(positive),
  /** Absent for an aircraft without flaps. */
  flapLimits: sourced(z.array(z.strictObject({ name: z.string().optional(), deg: positive, maxKt: positive })).min(1)).optional(),
  /** They follow the landing gear: the pilot does nothing with them, and no text speaks of them. */
  automaticFlaps: sourced(z.literal(true)).optional(),
  /** Wings that move by themselves: how far back they are, in degrees, from this Mach number on. In between, in proportion. */
  wingSweep: sourced(z.array(z.strictObject({ mach: positive, deg: positive })).min(2)).optional(),
  gear: sourced(
    z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('fixed') }),
      z.strictObject({ type: z.literal('retractable'), maxKt: positive }),
    ]),
  ),
  /** How fast the speed changes, in knots per second: in the air, with the engines at idle, and during the take-off. */
  airKtS: sourced(positive),
  takeoffKtS: sourced(positive),
  /** The most in the slow turns: to the base leg, and to the final. */
  bankDeg: sourced(positive),
  /** In the fast turns of the circuit: to the crosswind leg, and to the downwind leg. */
  circuitBankDeg: sourced(positive),
  /** The half turn above the runway: how far its downwind leg is. The bank follows from it, and from the speed of the arrival. */
  breakTurn: sourced(z.strictObject({ spacingM: positive })).optional(),
  /** In DCS, it does not receive the ILS of an airfield. */
  noAirfieldIls: sourced(z.literal(true)).optional(),
  /** Height above the ground from the initial point to the end of the break. */
  initialHeightFt: sourced(positive).optional(),
  /** How far the speed brakes are open, from 0 to 1. Everywhere else, they are closed. */
  speedBrakes: z.strictObject({ final: sourced(z.number().min(0).max(1)), rollOut: sourced(z.number().min(0).max(1)) }).optional(),
  /** Its pilot may take off with it, and tells the flight. */
  afterburner: sourced(z.literal(true)).optional(),
  /** Between two aircraft of a flight, when the second one touches the runway. */
  landingGapFt: sourced(positive).optional(),
  /** In a flight, everybody tries the engines on the runway, and tells the leader, before the take-off. For the jets. */
  runUp: sourced(z.literal(true)).optional(),
  phases: z.strictObject({
    takeoff: sourced(phaseSchema),
    climb: sourced(phaseSchema),
    /** On the way to the circuit, and up to the break. Absent when no exercise arrives with this aircraft. */
    arrival: sourced(phaseSchema).optional(),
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
  /** How a pilot says it, when the name is hard to read. */
  stationHint: sourced(text).optional(),
  /** The runways that are not said digit by digit there: what the voice says. */
  runwaysSpoken: sourced(z.record(text, text)).optional(),
  elevationFt: sourced(z.number()),
  /** Added to a magnetic direction to get the true one. */
  magneticVariationDeg: sourced(z.number()),
  towerMhz: sourced(positive),
  /** Side of the runway the apron is on, seen along the first runway listed. */
  apron: sourced(z.strictObject({ runway: text, side })),
  /** Side of the runway the windsock is on, seen along this runway. It is drawn beside the middle of the runway. */
  windsock: sourced(z.strictObject({ runway: text, side })),
  runway: sourced(
    z.strictObject({
      widthM: positive,
      ends: z.tuple([latLon.extend({ name: text }), latLon.extend({ name: text })]),
    }),
  ),
  /** A second runway beside the first one, as wide. The aircraft park beside the first one, and every place is measured from the middle of it. */
  parallelRunway: sourced(z.strictObject({ ends: z.tuple([latLon.extend({ name: text }), latLon.extend({ name: text })]) })).optional(),
  /**
   * `turnM`: only where the chart gives it. The turn to the base leg, or the last turn after a break, then begins that far
   * before the threshold. Otherwise, it begins once the threshold is 45° behind.
   */
  /** `always`: nobody flies the circuit on the other side, wherever they come from. */
  circuits: z.record(text, sourced(z.strictObject({ side, always: z.literal(true).optional(), turnM: positive.optional() }))),
  patternHeightFt: sourced(positive),
  /** Of a break, above the ground, where the usual one is not above the circuit. */
  initialHeightFt: sourced(positive).optional(),
  downwindSpacingM: sourced(positive),
  /** Limit of the control zone on the chart, seen from above. `high`: mountains, nobody goes around the zone by this corner. */
  zone: sourced(z.strictObject({ corners: z.array(latLon.extend({ high: z.literal(true).optional() })).min(3) })).optional(),
  /** The zone goes from the ground to this altitude. */
  zoneCeilingFt: sourced(positive).optional(),
  /** Named as on the chart of the airfield. */
  /** `name`: on the chart. `radio`: how pilots say it, when it is not the same. A cardinal point is said with the radio alphabet: « Sierra » for « South ». */
  /** `by`: mountains around it. An arrival passes by this other point first, then crosses the zone above the circuit. */
  reportingPoints: sourced(z.array(latLon.extend({ name: text, radio: text.optional(), by: text.optional() })).min(1)).optional(),
  /** Nobody arrives or leaves higher than this altitude. */
  transitMaxFt: sourced(positive).optional(),
  /** Its ILS, for this runway only. `courseDeg` is magnetic. */
  ils: sourced(z.strictObject({ runway: text, mhz: positive, ident: text, courseDeg: z.number().min(0).max(360), slopeDeg: positive })).optional(),
  /** Its TACAN beacon, and the runway that an approach by it leads to. `courseDeg` is magnetic. */
  tacan: sourced(latLon.extend({ runway: text, channel: text, ident: text, courseDeg: z.number().min(0).max(360) })).optional(),
  /** From the threshold to the initial point, where the chart has none. */
  initialNm: sourced(positive).optional(),
  /** The ways in and out of the approach chart. Courses are magnetic. */
  visualRoutes: z
    .strictObject({
      initials: sourced(z.array(latLon.extend({ name: text, runway: text })).min(1)),
      /**
       * From a reporting point to the initial point of this runway. `meetsNm`: where the chart draws a curve, how far before the
       * threshold the way meets the runway line. Absent: where the course leads.
       */
      entries: sourced(z.array(z.strictObject({ point: text, runway: text, courseDeg: z.number(), meetsNm: positive.optional() })).min(1)),
      /**
       * From a take-off on this runway to a reporting point. `first`: where the chart draws two legs, the course of the first one, and
       * how far past the end of the runway it leaves the runway line.
       */
      exits: sourced(z.array(z.strictObject({ point: text, runway: text, courseDeg: z.number(), first: z.strictObject({ courseDeg: z.number(), leavesNm: positive }).optional() })).min(1)),
    })
    .optional(),
  /** Name of a file in `maps/`. */
  map: text,
})

const mapLines = z.array(z.array(z.tuple([z.number(), z.number()])).min(2))

/** Points are [latitude, longitude]. The last four go with an approach chart: see `tools/map`. */
export const mapSchema = z.strictObject({
  attribution: text,
  license: text,
  url: z.url(),
  /** Land is on the left of the coastline. Absent inland. */
  coastline: z.array(z.tuple([z.number(), z.number()])).min(2).optional(),
  rivers: mapLines,
  /** Each one ends where it begins. */
  lakes: mapLines.optional(),
  roads: mapLines.optional(),
  powerLines: mapLines.optional(),
  /** The most important ones first. */
  towns: z.array(latLon.extend({ name: text, small: z.literal(true).optional() })).optional(),
  /** The highest ones first. */
  summits: z.array(latLon.extend({ ft: positive })).optional(),
})

export const eventNames = [
  /** From above the airfield, on the way to the initial point: time to come down to its altitude. */
  'initialDescent',
  'now',
  /** Past the last turn of the taxiway, on the way to the holding point. */
  'nearHoldingPoint',
  /** Stopped at the holding point of the runway in use. */
  'holdingPoint',
  /** On the ground, inside the edges of the runway. */
  'onRunway',
  'linedUp',
  /** The aircraft that lands before a departure has passed in front of the holding point, on its way along the runway. */
  'firstPassed',
  /** It has left the runway. */
  'firstClear',
  /** The wheels have just left the ground. */
  'liftOff',
  /** Off the ground, 50 ft above it. */
  'airborne',
  /** Half of a 360 is flown. */
  'fullTurnHalf',
  'crosswindTurn',
  'crosswindEstablished',
  'downwindTurn',
  'downwindJoined',
  /** Out of the turn, wings almost level: a pilot calls this leg. */
  'downwindLevel',
  'midDownwind',
  'abeamThreshold',
  /** On the downwind leg: from here, the aircraft has just the time to be slow, gear and flaps down, before the base leg. */
  'slowDown',
  /** Slow enough for the gear. */
  'gearSpeed',
  /** Slow enough for the flaps of the approach. */
  'flapSpeed',
  /** A few seconds before the turn to the base leg. */
  'nearBase',
  'baseTurn',
  /** Turning from the downwind leg to the base leg, or on it. */
  'baseStarted',
  /** Out of the turn, wings almost level: a pilot calls this leg. */
  'baseLevel',
  'baseEstablished',
  'finalTurn',
  /** Rolling out of the last turn. */
  'finalRollOut',
  /** Out of the turn, wings almost level: a pilot calls the final. */
  'finalLevel',
  /** On the final, where a slope of 3° leads to the runway: time to come down. */
  'descentPoint',
  'finalEstablished',
  /** Beside the runway line: from there, the heading that the controller gives meets it at the right place. */
  'vectorPlace',
  /** Approach by the TACAN. Some time before the arc: the pilot calls. */
  'nearIaf',
  /** Time to turn onto the arc. */
  'arcTurn',
  /** On that heading, or on the arc of the TACAN: time to turn to the runway line. */
  'nearLocalizer',
  /** Established on the line of the runway, wings level, however far it is. */
  'onLocalizer',
  /** Established, where an approach by the TACAN goes down to its last level. */
  'stepDown',
  /** Below the altitude of the arc. */
  'leavingLevel',
  /** Established, a little before `descentPoint`. */
  'nearGlide',
  /** On the slope: time for the gear and the flaps, see `gearNm`. */
  'gearPoint',
  'shortFinal',
  /** The wheels are on the runway. */
  'touchdown',
  /** Slow enough to leave the runway. */
  'landed',
  /** Rolling: from here, usual braking brings the aircraft to the speed of a taxi at the exit at the end of the runway. */
  'lastBraking',
  /** About to turn into that exit. */
  'nearLastExit',
  /** Out of the runway. In a flight: everybody is, and has stopped behind the leader. */
  'readyToTaxi',
  'offRunway',
  'vacated',
  /** Stopped on the apron. */
  'parked',
  /** Leaving, at the edge of the zone. */
  'zoneLimit',
  /** About to cross it. */
  'nearZoneLimit',
  /** Leaving, far enough to turn back for an arrival. */
  'farAway',
  /** Flying towards the airfield, before the place where the pilot joins one way or another. */
  'inbound',
  'nearField',
  /** Above the airfield. */
  'overField',
  /** On the way to the downwind leg, above the circuit, not yet where the pilot has to decide. */
  'entryAhead',
  /** On the same way, a little before the descent. */
  'entryJudge',
  /** On the same way: from here, the aircraft is at the height of the circuit just in time for the downwind leg. */
  'entryDescent',
  /** A few seconds before it. */
  'nearEntryDescent',
  'downwindEntry',
  /** A few seconds before it. */
  'nearBaseEntry',
  /** On the base leg, for an arrival that comes straight to it. */
  'baseEntry',
  /** A few seconds before it. */
  'nearLongFinal',
  /** On a long final, for an arrival that comes straight to it. */
  'longFinal',
  /** A few seconds before the initial point, on the runway line or in the turn to it. */
  'nearInitial',
  /** On the runway line, before the break. */
  'initial',
  'breakPoint',
  /** A few seconds before it. */
  'nearBreak',
  /** On the downwind leg after a break: the turn to the runway. */
  'lastTurn',
  'nearLastTurn',
  /** All the wingmen of the pilot are out of the runway. */
  'flightClear',
  /** Stopped on the apron. In a flight: everybody is. */
  'flightParked',
  /** At the parking, none of the wingmen that the leader has asked still has to say that they are there. A pilot alone waits for nobody. */
  'checkedIn',
  /** Lined up, and all the wingmen of the pilot have said that their engines are good, for an aircraft with a run-up. */
  'flightReady',
  /** The last wingman of the pilot has just said, on the frequency of the flight, that it is off the ground. */
  'flightAirborne',
  /** About to be above the reporting point on the way of the aircraft, or past it. */
  'nearPoint',
  /** On the way out: a few seconds before the reporting point. */
  'nearExitPoint',
  /** Above that reporting point, or past it. */
  'overPoint',
  /** Past that point, and out of the zone by its side. */
  'outPastPoint',
  /** With a tower, on the way to the reporting point: from here, there is still room to wait out of the zone. */
  'pointAhead',
  /** The last place to turn before that point, or already waiting there. */
  'atPoint',
  /**
   * For a pilot who flies the last wingman. The moment of each of their messages: see `cues` in `wingmen.ts`.
   */
  'myCheckIn', 'myBriefing', 'myLineUp', 'myRunUp', 'myAirborne', 'myBreak', 'myLastTurn', 'myClear',
  /** Back from a mission: the pilot is on the frequency of the airfield, or should be by now. `onField`: and the wingmen have said that they are there. */
  'onFrequency', 'onField',
  /** After a departure, the wingmen have all said that they are on the frequency of the AWACS: see `handover`. */
  'onNextZone',
  /** What the flight does, as this wingman sees it: their turn to leave the parking, then to go to the runway. */
  'myTaxi', 'myTurnToLineUp',
  /** The leader tries their engines, puts full power, then breaks. */
  'leaderRunUp', 'leaderRolls', 'leaderBreaks',
  /** After their own break: on the downwind leg. After the landing: on the way to the parking. */
  'myDownwind', 'myTaxiBack',
] as const

const phase = z.enum(phaseNames)
/** The number of a frequency on a radio. */
const preset = z.number().int().min(1).max(20)
export const orderSchema = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('hold') }),
  /** A wingman does what the flight does: the engine flies it, see `follow.ts`. */
  z.strictObject({ do: z.literal('follow') }),
  /** Along the taxiway. `aside`: only to the end of the exit, where the wingmen come behind. `otherEnd` is the holding point of the runway that is not in use. */
  z.strictObject({ do: z.literal('taxi'), to: z.enum(['holdingPoint', 'otherEnd', 'parking', 'aside']) }),
  z.strictObject({ do: z.literal('lineUp') }),
  /** At the parking, the wingmen say in turn that they are there. In real time, the words of the leader give this order: see `asksWing`. */
  z.strictObject({ do: z.literal('checkIn') }),
  /** Back from a mission: the radio goes to the frequency of the airfield. In real time, the pilot does it: see `tune` in `live.ts`. */
  z.strictObject({ do: z.literal('tune') }),
  /** The wingmen try their engines, and answer in turn. The leader does not move. */
  z.strictObject({ do: z.literal('runUp') }),
  z.strictObject({ do: z.literal('takeoff'), rotateFactor: positive.optional() }),
  z.strictObject({ do: z.literal('leg'), leg: z.enum(['upwind', 'crosswind', 'downwind', 'base', 'final']) }),
  /**
   * The way to this place, clear of the circuit. `entryPoint`, `exitPoint`: the reporting point that the pilot has just
   * announced, then on towards the airfield, or away from it.
   */
  z.strictObject({ do: z.literal('goTo'), place: z.enum(['field', 'base', 'final', 'initial', 'entryPoint', /** With a tower: the reporting point where the downwind leg is close, for who comes to land. */ 'downwindPoint', 'exitPoint', 'initialAgain', /** The beginning of the downwind leg, from its own side. */ 'downwind']), /** To the initial point, the base leg or the final: when it gets there matters. */ timed: z.literal(true).optional(), /** Then: the rate of the descent on the way. Absent: the one from above the airfield. */ descentFpm: positive.optional() }),
  /**
   * A wide turn, always towards the circuit side, above the circuit. `entry`: up to the beginning of the downwind
   * leg. `here`: a whole turn from here first. The speed comes before: the time to get there depends on it.
   */
  z.strictObject({ do: z.literal('orbit'), place: z.enum(['entry', 'here']) }),
  /** A whole turn from here, then the same track again. */
  z.strictObject({ do: z.literal('fullTurn'), towards: z.enum(['circuit', 'outside']) }),
  /** A tight circle from here, on the side that stays out of the control zone. */
  z.strictObject({ do: z.literal('waitOutside') }),
  /** Along the same track. */
  z.strictObject({ do: z.literal('straightOn') }),
  /** The half turn from the runway line to the downwind leg. */
  z.strictObject({ do: z.literal('break') }),
  /** From the downwind leg to the runway line, in one turn, going down. */
  z.strictObject({ do: z.literal('lastTurn') }),
  /** The heading that the controller has given, to meet the line of the ILS. */
  z.strictObject({ do: z.literal('interceptHeading') }),
  /** Around the beacon of the TACAN, at the distance of the arc. */
  z.strictObject({ do: z.literal('followArc') }),
  /** To the altitude from which the last descent of an approach by the TACAN begins. */
  z.strictObject({ do: z.literal('stepDown') }),
  /** Turn by this angle, towards the circuit side or away from it. `approach`: towards the side where the aircraft come from to land. `clear`: away from the mountains, whatever the runway, and never past that direction. */
  z.strictObject({ do: z.literal('turn'), towards: z.enum(['circuit', 'outside', 'approach', 'clear']), byDeg: positive }),
  /** The next turn is as tight as a break. The one after it is a usual one. */
  z.strictObject({ do: z.literal('tighten') }),
  z.strictObject({ do: z.literal('configure'), phase }),
  z.strictObject({ do: z.literal('flaps'), phase }),
  z.strictObject({ do: z.literal('gear'), phase }),
  z.strictObject({ do: z.literal('speedBrakes'), phase }),
  z.strictObject({ do: z.literal('speed'), phase }),
  z.strictObject({ do: z.literal('speedFactorOfStall'), factor: positive }),
  /** Height above the circuit height, in feet. */
  z.strictObject({ do: z.literal('climb'), abovePatternFt: z.number() }),
  /** Above the circuit for the wide turn. Who has looked at the airfield from above stays there. Who comes from outside goes through the limit of the zone at the highest altitude of the arrivals. */
  z.strictObject({ do: z.literal('stayAbove') }),
  /** The altitude that the aircraft already has, or is on its way to. */
  z.strictObject({ do: z.literal('keepAltitude') }),
  /** To the highest altitude of the arrivals and departures of this airfield. */
  z.strictObject({ do: z.literal('climbToTransit') }),
  /** Above the control zone, where an arrival begins: a flight that has left it comes back like the others. */
  z.strictObject({ do: z.literal('climbToArrival') }),
  /** Level for as long as possible, then down: at the highest altitude of the arrivals before the control zone. */
  z.strictObject({ do: z.literal('descendToZone') }),
  /**
   * By the reporting points: along the way of the chart to the initial point, as soon as the pilot has announced the
   * break. Nothing changes for an aircraft that comes from somewhere else.
   */
  z.strictObject({ do: z.literal('followEntry'), /** To the final, not to the initial point: no further than what a stable final needs. */ to: z.literal('final').optional() }),
  /** To the height of the initial point. */
  z.strictObject({ do: z.literal('climbToInitial') }),
  /** To the altitude of the look at the airfield, above the control zone. */
  z.strictObject({ do: z.literal('climbToOverhead') }),
  /** High, then down to the height of the circuit just before the leg where a `timed` way leads. */
  z.strictObject({ do: z.literal('descendLate') }),
  /** From there to the altitude of the initial point. */
  z.strictObject({ do: z.literal('descendToInitial') }),
  z.strictObject({ do: z.literal('level') }),
  z.strictObject({ do: z.literal('descend'), fpm: positive }),
  z.strictObject({ do: z.literal('land') }),
  /** Full power again, just after the wheels have touched the runway. */
  z.strictObject({ do: z.literal('touchAndGo') }),
  /** Firmly, once on the runway. */
  z.strictObject({ do: z.literal('brake') }),
  /** By the next exit. `last`: by the one at the end of the runway. */
  z.strictObject({ do: z.literal('vacate'), last: z.literal(true).optional() }),
  /** Straight on along the runway, without braking yet: whoever lands behind has more room. */
  z.strictObject({ do: z.literal('rollOn') }),
  /** Then usual braking, down to the speed of a taxi. */
  z.strictObject({ do: z.literal('slowToTaxi') }),
])

/**
 * When a message may be passed, in the real-time mode. `opens` is absent for an answer to the tower:
 * its window opens as soon as the tower has spoken. Seconds are seconds of flight.
 * `ahead`: a pilot calls while arriving, not at the exact second. The message is accepted from there, also in
 * the step before. Nothing else depends on it: the aircraft waits for its own event, and `afterS` is
 * counted from `opens`.
 * `leastS`: the window that ends at a place lasts at least that long, for an aircraft that is soon there.
 */
const callSchema = z.strictObject({
  opens: z.enum(eventNames).optional(),
  ahead: z.enum(eventNames).optional(),
  closes: z.union([z.strictObject({ at: z.enum(eventNames), leastS: positive.optional() }), z.strictObject({ afterS: positive })]),
  /** The answer to an instruction. Without it, the tower gives the instruction once more, and the pilot has the same time again. */
  repeats: z.literal(true).optional(),
  ref: refSchema,
})

/** Orders that wait for their event. Others may follow them. */
const laterSchema = z.strictObject({
  at: z.enum(eventNames),
  orders: z.array(orderSchema).min(1),
  get then() {
    return laterSchema.optional()
  },
})

/**
 * What an aircraft has, or not. An option of an exercise may be only for some of them. So may a part of a text: `[flaps:volets
 * rentrés]`, or `[!flaps:…]` for the others. `flaps`: the pilot moves them. `takeoffFlaps`: not the same ones at the take-off and
 * at the landing. `finalFlaps`: more of them on the final. `fullFlapsLimit`: the climb is too fast for those of the landing.
 * `downwindFlapsLimit`: so is the downwind leg. `brakes`: they are open on the final.
 * `afterburner`: its engine has one. `ils`: in DCS, it receives the ILS of an airfield.
 */
export const traits = ['flaps', 'takeoffFlaps', 'finalFlaps', 'fullFlapsLimit', 'downwindFlapsLimit', 'brakes', 'afterburner', 'ils'] as const
export type Trait = (typeof traits)[number]
const traitNames = traits.flatMap((x) => [x, `!${x}`] as const)

/** The places a pilot does not enter while another aircraft is there, or about to be: see `spacing.ts`. */
/** `landing`: the runway itself, for a pilot alone who is about to land on it. */
export const zones = ['runway', 'climbOut', 'entry', 'downwind', 'base', 'break', 'landing'] as const

const windSchema = z.strictObject({ fromDeg: z.number().min(0).max(360), kt: z.number().min(0) })
const share = z.number().min(0).max(1)
const range = z.tuple([z.number(), z.number()])
/** A wind drawn for each flight. It gives the runway in use. */
const drawnWindSchema = z.strictObject({
  /** Largest angle between the wind and the runway in use: beyond that, the choice would be unclear. */
  offRunwayDeg: z.number().min(0).max(80),
  windKt: range,
  /** Only the multiples of this: the tower says the wind, and each one needs its sound. */
  stepDeg: positive,
})
export type DrawnWind = z.infer<typeof drawnWindSchema>

/**
 * What follows a step. A name: that step. Several names: the last intention announced on the radio
 * decides. Absent: the next one in the file, or the end of the exercise after the last one.
 */
const nextSchema = z.union([
  text,
  z.strictObject({
    /** Name of a step, by intention. */
    byIntent: z.record(text, text),
    /** The intention that counts when the pilot has announced none. */
    otherwise: text,
    /** What was announced still counts in the step that follows. */
    keeps: z.literal(true).optional(),
    /**
     * `intent`: the only right intention while another aircraft has the place where this way leads. In the real-time
     * mode, who announces nothing goes on, and it is a mistake.
     */
    whenBusy: z.strictObject({ intent: text, zone: z.enum(zones) }).optional(),
  }),
])

/** An exchange: the lines of these steps, one after the other. */
const calls = z.array(text).min(1)

export const exerciseSchema = z.strictObject({
  id: text,
  /** Place in the settings and in the sources. */
  order: z.number(),
  /** A tower answers the pilot. The first choice of the pilot, with where the flight begins. */
  controlled: z.boolean(),
  /** The aircraft the pilot may choose. The first one is the default. */
  aircraft: z.array(text).min(1),
  airfield: text,
  /**
   * The pilot flies the last wingman of this other exercise, that the app leads. The file only has the steps of that wingman: the
   * airfield, the traffic and the rest are the ones of the leader. See `withLeaders`.
   */
  follows: text.optional(),
  /** With `follows`: what the leader announces, wherever they may. Elsewhere: what is usual. */
  announces: z.array(text).optional(),
  /** Who answers there, when it is not the usual station of the airfield. */
  station: sourced(text).optional(),
  /** It only begins in flight. The steps before are there for the circuit on the map. */
  only: z.literal('arrival').optional(),
  /** Absent when the wind decides: see `weather`, and a `wind` that is drawn. */
  runway: text.optional(),
  /** `chosen`: the pilot takes one of `callsigns.json`. */
  callsign: z.union([z.literal('chosen'), sourced(spokenSchema)]),
  /** How the synthetic voice must read some words of the messages. The voice of the tower may need another writing: `pilot` is for every aircraft. */
  spoken: z.record(text, z.union([text, z.strictObject({ pilot: text, tower: text })])).optional(),
  /** Magnetic direction, as a pilot hears it. Always the same, or drawn for the tower to say. Absent when the pilot reads it: see `weather`. */
  wind: sourced(z.union([windSchema, drawnWindSchema])).optional(),
  /**
   * The weather is drawn for each flight, inside these limits, and shown as a message. The runway in use
   * follows from the wind.
   */
  weather: sourced(
    z.strictObject({
      /** Largest angle between the wind and the runway in use: beyond that, the choice would be unclear. */
      offRunwayDeg: z.number().min(0).max(80),
      windKt: range,
      temperatureC: range,
      /** Between the temperature and the dew point. */
      dewSpreadC: range,
      qnhHpa: range,
    }),
  ).optional(),
  /** Only to fly the journals of before again: nobody may choose it any more. */
  retired: z.literal(true).optional(),
  /**
   * Where the wind does not decide: the runway to take off from, and the one to land on. They may be the two ends of the
   * same one. `why`: ends the sentence « la tour a donné la piste 31, … ». Absent: into the wind.
   */
  runwayUse: sourced(z.strictObject({ takeoff: text, landing: text, why: z.strictObject({ takeoff: text, landing: text }) })).optional(),
  /** The exercise starts on the apron. Absent: it starts at the holding point. Distances from the centre line. */
  ground: sourced(z.strictObject({ taxiwayM: positive, parkingM: positive, taxiKt: positive })).optional(),
  /** The exercise may begin away from the airfield. Distances from the middle of the runway, heights above the circuit. */
  arrival: sourced(
    z.strictObject({
      /** Name of the step where it begins. */
      step: text,
      startNm: positive,
      /** The pilot has said how they join before this distance. */
      nearNm: positive,
      /** A pilot who leaves turns back there. */
      farNm: positive,
      /** It begins that high above the ceiling of the control zone, and comes down before the zone. */
      aboveZoneFt: positive,
      /** To look at the airfield, above the circuit. */
      overheadFt: positive,
      /** How often the weather is missing, from 0 to 1. */
      noWeather: z.number().min(0).max(1),
      /** For a pilot who asks for the reporting points of the chart: these steps, instead of those. */
      points: z.strictObject({
        /** Without a tower: mountains are too close for the other ways, so every flight goes by the points. */
        always: z.literal(true).optional(),
        startNm: positive,
        /** To look at the airfield, above the ceiling of the control zone: instead of `overheadFt`. */
        overZoneFt: positive,
        instead: z.record(text, text),
        /** Where two runways are side by side, without a tower: these steps, instead of those, for a pilot whose point serves the other one. */
        across: z.record(text, text).optional(),
        /**
         * On an airfield with a tower: every flight goes by a point. The pilot names it, or the direction it is in (`by`: « le
         * nord »), and the tower answers in the same words. `from`: the arrivals that go by it. `runway`, `wind`: in use then,
         * when they are not the ones of the exercise. A point on the other side of the runway: the tower gives the circuit of
         * that side. `way`: only to come in, or only to go out.
         */
        tower: z.strictObject({
          gates: z.array(z.strictObject({ point: text, by: text, way: z.enum(['in', 'out']).optional(), from: z.array(z.enum(['north', 'east', 'south', 'west'])), runway: text.optional(), wind: windSchema.optional() })).min(1),
          /** How often the pilot has to wait above the point, from 0 to 1, and the steps that take the place of others then. */
          /** Absent: nobody else is ever there. */
          wait: z.strictObject({ share, instead: z.record(text, text) }).optional(),
          /** The same for a flight that comes for a break, and finds the place taken: the tower sends it around once. Never both. */
          taken: z.strictObject({ share, instead: z.record(text, text) }).optional(),
          /** Where two runways are side by side: how often somebody flies on the one that the pilot does not use, from 0 to 1. */
          beside: z.strictObject({ share }).optional(),
          /**
           * More aircraft before a pilot who is alone: see `Queue` in `scenario.ts`. `departs`: how often one takes off just before them, when
           * nobody lands first. `leads`, `close`: for an arrival that waits. `instead`: the steps that take the place of others then.
           */
          queue: z.strictObject({ departs: share, leads: share, close: share, instead: z.record(text, text) }).optional(),
          /** Those who come and go: how often one of them uses the runway before the pilot, how many may come after them, each number as likely as the others, and how often it is a patrol. See `passing.ts`. */
          comes: z.strictObject({ before: share, after: z.array(z.number().int().min(0)).min(1), patrol: share }).optional(),
        }).optional(),
      }).optional(),
      /** From above the airfield down to the initial point, and from the beginning down to the control zone. */
      descentFpm: positive,
      /** To look at the airfield: how far it is on the left of the aircraft, which is where the pilot sits. */
      besideM: positive,
    }),
  ).optional(),
  /**
   * An arrival may begin before its usual beginning, on the frequency of the AWACS: the flight comes back from a mission. `startS`: how
   * long before, on the same track. `from`: only from there, clear of the mountains. With a tower on the airfield, a controller
   * answers on that frequency too. Without one, nobody does.
   */
  mission: sourced(z.strictObject({ /** Name of the step where it begins. */ step: text, startS: positive, station: text, mhz: positive, from: z.array(z.enum(['north', 'east', 'south', 'west'])).min(1) })).optional(),
  /**
   * With two radios, the leader takes the flight from the airfield to the AWACS after a departure, and back to the airfield after a mission. `uhf`, `vhf`: the preset of each
   * frequency. At the airfield, the VHF is on it and the UHF is for the flight. With the AWACS, it is the other way round. `step`: the
   * words for the wingmen, `call`: the first call to the AWACS. `back`: the words for the wingmen on the way back, before the first call to the airfield. `level`, `zone`: what that call says. `answerS`: from the words of the
   * leader to the answer of the first wingman, whose sentence lasts `readS`, then between two answers. `waitS`: from the last answer
   * to the first call on the new frequency, for everybody to set their radios.
   */
  handover: sourced(z.strictObject({
    step: text, call: text, back: text, station: text,
    uhf: z.strictObject({ magic: preset, flight: preset }), vhf: z.strictObject({ field: preset, flight: preset }),
    level: text, zone: text, answerS: positive, readS: positive, waitS: positive,
  })).optional(),
  /**
   * An approach by the ILS of the airfield, instead of `arrival`: the flight begins in the air, beside the line of the runway.
   * Distances from the threshold.
   */
  ils: sourced(
    z.strictObject({
      /** Name of the step where it begins. */
      step: text,
      /** Where the pilot says that they are, seen from the airfield. */
      from: z.enum(['north', 'east', 'south', 'west']),
      /** For an aircraft at 250 kt. A faster one begins further. */
      startNm: positive,
      /** From the line, on one side or the other: drawn for each flight. */
      besideNm: positive,
      altitudeFt: positive,
      /** The heading of the controller meets the line there, at about this angle. */
      meetsNm: positive,
      interceptDeg: positive,
      /** From the threshold: the gear and the flaps come out there, and all is done before the call on the long final. */
      gearNm: positive,
      /** The base of the clouds. */
      ceilingAglFt: positive,
    }),
  ).optional(),
  /** An approach by the TACAN of the airfield, instead of `arrival`: an arc around the beacon, then the line of the runway. */
  tacan: sourced(
    z.strictObject({
      /** Name of the step where it begins. */
      step: text,
      /** Where the pilot says that they are, seen from the airfield. */
      from: z.enum(['north', 'east', 'south', 'west']),
      /** Where the arc begins: magnetic, from the beacon. */
      startRadialDeg: z.number().min(0).max(360),
      arcNm: positive,
      /** The flight begins this long before the turn onto the arc, and the pilot calls this long before it. */
      startS: positive,
      callS: positive,
      /** On the arc. */
      altitudeFt: positive,
      /** On the line of the runway, up to the last descent. The same as on the arc: there is no `stepDownDme`. */
      finalFt: positive,
      stepDownDme: positive.optional(),
      /** From the threshold, as for the ILS. */
      gearNm: positive,
      /** Nobody goes lower without seeing the runway. */
      minimaFt: positive,
      /** The base of the clouds. */
      ceilingAglFt: positive,
    }),
  ).optional(),
  /** The pilot may lead a flight. `offsetM`: between two places of the formation. `instead`: the steps of a leader, by the name of the usual one. `insteadAfter`: the same, only after this step. `first`: from the parking, the step that comes before the first one of a pilot alone. */
  flights: sourced(z.strictObject({ wingmen: z.array(z.union([z.literal(1), z.literal(3)])).min(1), offsetM: positive, first: text.optional(), instead: z.record(text, text), insteadAfter: z.record(text, z.record(text, text)).optional() })).optional(),
  /**
   * With a tower, another aircraft may land while the pilot is at the holding point: they line up behind it. `share`: how often, from 0
   * to 1. `aircraft`: its types. `instead`: the steps of such a flight, by the name of the usual one. `calls`: the steps with the
   * sentences that the other one says in the circuit.
   */
  /** `seenNm`: a pilot at the holding point sees it from there. */
  landsFirst: sourced(z.strictObject({ share, seenNm: positive, aircraft: z.array(text).min(1), instead: z.record(text, text), calls: z.strictObject({ ready: calls, airborne: calls, downwind: calls, base: calls, final: calls }), /** How often it makes each mistake, for each exchange with the tower, from 0 to 1: see `corrections.ts`. */ slips: z.strictObject({ readBack: share, silent: share, wrongRunway: share }) })).optional(),
  /** Two aircraft land side by side. With more crosswind than `windSideKt`, the wingman is where the wind comes from. */
  pairLanding: sourced(z.strictObject({ windSideKt: positive, wingtipFt: positive })).optional(),
  /**
   * A flight lines up together, then takes off one by one, `everyS` seconds apart. `gapM`: along the runway, between two
   * of them. `queueDeg`: at the holding point, how far each one turns away from the one behind it. `answerS`: between two
   * answers to the run-up, or to the check-in.
   */
  formationTakeoff: sourced(z.strictObject({ everyS: positive, gapM: positive, queueDeg: positive, answerS: positive })).optional(),
  /** Seconds between the breaks of two aircraft of a flight. */
  breakEveryS: sourced(positive).optional(),
  /** Other aircraft, that fly touch-and-goes in the circuit. Drawn for each flight, with a callsign of `callsigns.json`. */
  traffic: sourced(
    z.strictObject({
      /** How often somebody is there, from 0 to 1. */
      share: z.number().min(0).max(1),
      /** What they may fly, whatever the pilot flies: one type for each flight. The first one, when nothing is drawn. */
      aircraft: z.array(text).min(1),
      /**
       * How often they make a mistake, from 0 to 1: `runway` and `turn` for each call where it is possible, `visitor`
       * for each flight. See `slips.ts`.
       */
      slips: z.strictObject({ runway: share, turn: share, visitor: share }),
      /**
       * Those who come and go: how many of them there may be in a flight, each number as likely as the others, then how often one of them is a
       * patrol, and how often it begins at the parking. See `programme.ts`.
       */
      movements: z.strictObject({ count: z.array(z.number().int().min(0)).min(1), patrol: share, fromParking: share }),
    }),
  ).optional(),
  /** A helicopter that sometimes comes straight to the parking, on the side of the apron: see `helicopter.ts`. */
  helicopter: sourced(
    z.strictObject({
      share,
      speedKt: positive,
      heightFt: positive,
      /** Where it appears, from the parking. */
      fromNm: positive,
      /** At most this far from the perpendicular of the runway. */
      offDeg: z.number().int().min(0).max(45),
      /** Latest second when it appears. */
      withinS: positive,
    }),
  ).optional(),
  /** The tower gives it: see `givesWeather`. `drawn`: from one to the other, for each flight. `usual`: when nothing is drawn, as in a lesson. */
  qnhHpa: sourced(z.strictObject({ usual: positive, drawn: range })).optional(),
  /** The exercise goes on until the aircraft gets there. Absent: it ends with the last message. */
  endsAt: z.enum(eventNames).optional(),
  steps: z
    .array(
      z.strictObject({
        id: text,
        /** The pilot reads the approach chart here. */
        chart: z.literal(true).optional(),
        /** The pilot has not said which runway they take, or the tower has not given it yet. */
        beforeRunway: z.literal(true).optional(),
        decideAt: z.enum(eventNames),
        /** Orders given as soon as the pilot has nothing left to say before this step, without waiting for `decideAt`. */
        onTheWay: z.array(orderSchema).min(1).optional(),
        options: z
          .array(
            z.strictObject({
              id: text,
              correct: z.literal(true).optional(),
              /** Only for the aircraft it makes sense for: see `traits` in `scenario.ts`. */
              for: z.enum(traitNames).optional(),
              orders: z.array(orderSchema).min(1),
              /** Orders added later, when the aircraft gets there. */
              then: laterSchema.optional(),
              /** Wrong options only: how long the aircraft flies the mistake, in simulated seconds. */
              showForS: positive.optional(),
            }),
          )
          .min(3)
          .max(5),
        /** When the message is due. Absent when the step has no message. */
        radioAt: z.enum(eventNames).optional(),
        /** One window for each message of the pilot, in the same order. */
        calls: z.array(callSchema).min(1).optional(),
        /**
         * Real-time mode: this step needs the answer of the tower at the step `from`. Without it, the
         * exercise stops once the aircraft has been at the place of the decision for `waitS` seconds.
         */
        needsClearance: z.strictObject({ /** Absent: the step before, whichever it is. */ from: text.optional(), waitS: z.number().min(0), /** What the aircraft does while it waits in the air. */ meanwhile: z.array(orderSchema).min(1).optional(), /** Without it, this other step takes the place of this one, once: nobody waits. The next time, the exercise stops. */ instead: text.optional(), ref: refSchema }).optional(),
        /** From here, the pilot sees the windsock. */
        showsWind: z.literal(true).optional(),
        /** The aircraft stays where it is while another one is about to use this place. */
        waitsFor: z.enum(['runway', 'climbOut', 'break', 'landing']).optional(),
        /** The place is still taken there: this other step takes the place of this one. */
        givesUp: z.strictObject({ at: z.enum(eventNames), next: text }).optional(),
        /** The aircraft that lands first has passed before the tower could say what depends on it. Once the runway is free, this other step follows. */
        ifPassed: text.optional(),
        next: nextSchema.optional(),
        /** Only for an aircraft with a run-up. For another one, the step named in `next` takes its place. */
        runUpOnly: z.literal(true).optional(),
        /** The exercise ends after this step, wherever it is in the file. */
        /** `here`: without going to `endsAt`, once everything is said. */
        ends: z.union([z.literal(true), z.literal('here')]).optional(),
        /** With `here`, in real time: not before this place, even when everything is said. */
        endsPast: z.enum(eventNames).optional(),
        /** The exercise ends after this step. The pilot may also come back: this is the step that follows. */
        comeBack: text.optional(),
        /** From here to the end, the runway is the one of the landings, where it is not the one of the take-offs: see `scenarioAt`. */
        runway: z.literal('landing').optional(),
      }),
    )
    .min(1),
}).refine((x) => (x.weather || (x.wind && 'stepDeg' in x.wind.value) ? !x.runway && !(x.weather && x.wind) : x.runway && x.wind), 'Needs a runway and a wind, or a wind or a weather to draw')

/**
 * The mistakes of another aircraft with a tower, which puts them right: it repeats the wrong runway, it does not answer, or it
 * calls with the wrong runway. See `corrections.ts`.
 */
export const towerSlipKinds = ['readBack', 'silent', 'wrongRunway'] as const
export type TowerSlipKind = (typeof towerSlipKinds)[number]

/**
 * What the pilot is asked for when their message lacks something: a whole read-back, or a part of a call. See `questions.ts`.
 * `again`: the tower, in a mock exam, after a message with anything wrong in it.
 */
export const questionKinds = ['readBack', 'callsign', 'position', 'altitude', 'intentions', 'again'] as const
export type QuestionKind = (typeof questionKinds)[number]

/** The mistakes of the others: see `slips.ts`. */
export const slipKinds = ['runway', 'final', 'wrongRunway', 'turn'] as const

/**
 * What must be true of a flight for a choice to be right: the runway is known, nobody
 * else is there, the base leg is on this side, the pilot has no wingmen. `pair`: they are two aircraft at most. */
export const needs = ['runway', 'empty', 'pair', 'alone', 'baseSide'] as const

/** The parts of a call, in the only right order: whom the pilot calls, who they are, their situation, what they want or will do. Inside a part, any order is right. */
export const blocks = ['station', 'self', 'situation', 'intentions'] as const
export type Block = (typeof blocks)[number]

/** `unseen`: what the app itself says while the pilot is too far from the aircraft that lands first, see `seenNm`. */
const orSchema = z.strictObject({ text, twice: text, why: text.optional(), unseen: z.literal(true).optional(), /** Right, but useless while the runway is free: what to tell the pilot then. */ whenFree: text.optional(), ref: refSchema.optional() })

/** A piece of a message. With `choices`, each one is right: the pilot announces what the aircraft will do. */
const elementSchema = z.union([
  /** `spare`: the message is also right without it. It is said, and shown, all the same. */
  /** `needed`: why it cannot be left out, told to a pilot who composed the message without it. */
  /** `or`: other words that are right in its place. `twice`: why the message does not have both. `why`: right, but the usual ones are better. */
  /** `anywhere`: a polite word. Right at any place but the first one, and right without it. */
  /** `block`: its part of the call. An answer to the tower has none: see `orders`. */
  z.strictObject({ role: text, block: z.enum(blocks).optional(), text, spare: z.literal(true).optional(), anywhere: z.literal(true).optional(), needed: text.optional(), /** Without it: what somebody asks, when it is not what its block tells. `nothing`: nobody asks. */ asks: z.enum(['altitude', 'nothing']).optional(), /** Other words, as right as these ones. */ or: z.union([orSchema, z.array(orSchema).min(2)]).optional() }),
  z.strictObject({
    role: text,
    block: z.enum(blocks).optional(),
    /** The first one is what the app says in place of the pilot. */
    choices: z.array(z.strictObject({
      intent: text,
      text,
      /** One such choice for each reporting point of the chart: {point} is its name, and what it announces. {thePoint} is its name too. */
      eachPoint: z.enum(['entry', 'exit']).optional(),
      /** With `eachPoint`: what to tell a pilot whose point serves the other runway, on the chart. It is not a mistake. */
      offChart: text.optional(),
      /** Not for the data: which point it is. `blind`: a way in, while nothing gives the runway in use. */
      point: z.enum(['entry', 'blind', 'exit']).optional(),
      /** Only for a flight, in an aircraft that has the values of a break. */
      breaks: z.literal(true).optional(),
      /** Left out of the list of a leader, which has one more name in it. */
      alone: z.literal(true).optional(),
      /** Only where aircraft take off and land in the same direction: elsewhere, the app has no circuit yet. */
      circuit: z.literal(true).optional(),
      /** Why this choice is wrong when one of these is missing. */
      needs: z.partialRecord(z.enum(needs), text).optional(),
      /** What the app says after this choice. The message is right without it. `alone`: why it is wrong without this choice. */
      then: z.strictObject({ text, alone: text }).optional(),
    })).min(1),
    /** What is wrong when a message has two of them. */
    whyOne: text,
    /** The message is also right without it: it then announces nothing new. `rare`: who talks for the pilot leaves it out. */
    optional: z.union([z.literal(true), z.literal('rare')]).optional(),
    /** The message is also right without any of them: it then announces this. */
    without: text.optional(),
    /** Said long before it is time to do it. The pilot may still announce something else later, where it is usual. */
    early: z.literal(true).optional(),
    /** Where these words come from, when it is not where the rest of the message does. */
    ref: refSchema.optional(),
  }),
])

/** What the pilot has announced when a line is left out. `taxi` is also there in `taxi:point`. */
const unless = z.union([text, z.array(text).min(1)]).optional()

const lineSchema = z.discriminatedUnion('who', [
  /**
   * `unless`: the line is left out when the pilot has announced this. `givesWeather`: the tower gives the runway in use,
   * the wind and the QNH. The app does not show them before.
   */
  /**
   * About the aircraft that lands before the pilot. `onceClear`: the tower waits until it has left the runway. `onceRoom`: until it
   * will have left the runway when the pilot gets to their final. `whileThere`: the tower says this because of it. Once it is not in the way any
   * more, this other step takes the place of the present one.
   */
  /**
   * About the aircraft that lands before a departure, see `landsFirst`. `comes`: said once it is on the final, and has said so.
   * `whileComes`: said as long as it has not passed. After that, see `ifPassed` in the steps. `inBase`: said only if it is on its base when
   * the pilot is ready, and not about to leave it. `unlessSaid`: left out once the pilot has said these words.
   */
  z.strictObject({ who: z.literal('tower'), text, unless, /** The controller of the AWACS, on its own frequency. */ magic: z.literal(true).optional(), givesWeather: z.literal(true).optional(), onceClear: z.literal(true).optional(), onceRoom: z.literal(true).optional(), whileThere: text.optional(), comes: z.literal(true).optional(), whileComes: z.literal(true).optional(), inBase: z.literal(true).optional(), unlessSaid: text.optional(), /** The number in the landing sequence. `behind`: said only if the aircraft that lands first is still ahead of the pilot. `first`: only if it is not, or if there is none. `third`: only if two are. */ turn: z.enum(['first', 'behind', 'third']).optional(), /** Said only while this aircraft keeps the runway busy: who takes off, up to its take-off; who lands, once it is down. */ while: z.enum(['departs', 'lands']).optional(), ref: refSchema }),
  z.strictObject({
    who: z.literal('pilot'),
    unless,
    /** The first call after the wingmen have checked in: a leader may end that check-in with their own name, before the call itself. */
    checkedIn: z.literal(true).optional(),
    /** On the frequency of the pilot's flight, that the others do not hear. */
    flight: z.literal(true).optional(),
    /** On the frequency of the AWACS. */
    magic: z.literal(true).optional(),
    cue: text,
    /** Real-time mode: when this message is due. Shown after a mistake only. */
    when: text,
  /** Added to it when the pilot has wingmen. */
  whenFlight: text.optional(),
    /** For a leg, called once out of the turn: where, after « une fois ». */
    once: text.optional(),
    elements: z.array(elementSchema).min(1),
    /** An answer to the tower is right in any order, the callsign last. These orders, without it, are not written with a comma between two pieces. */
    orders: z.array(text).min(1).optional(),
    /** Instead, for a wingman whose last turn is over: the frequency was busy all along. */
    onceTurned: z.strictObject({ elements: z.array(elementSchema).min(1), also: z.array(text).min(1).optional(), wrong: z.array(z.strictObject({ text, why: text })).min(2).max(5), traps: z.array(z.strictObject({ text, why: text })).min(1).max(4) }).optional(),
    /** The same message with other words, as right as the usual ones: only in the list of the sentences. */
    also: z.array(text).min(1).optional(),
    /** The same intentions, cut in other labels: « je quitte la zone et la fréquence », or one label for each. As right as the usual ones. `twice`: why the message does not have both. */
    otherWay: z.strictObject({ elements: z.array(z.strictObject({ role: text, block: z.literal('intentions'), text })).min(1), twice: text }).optional(),
    /**
     * Real-time mode: another message, to tell the others that the pilot waits while somebody has the place. {where}: the leg of that aircraft.
     * Never due. `oneLeg`, `wrongLeg`: why it is wrong. `gone`: why it is too late. `free`, `again`: why it is useless. `extra`: true, but the app never says it. `traps`: labels of the usual message that do not go with it.
     */
    waiting: z.strictObject({
      elements: z.array(z.strictObject({ role: text, block: z.enum(['situation', 'intentions']), text })).min(1),
      traps: z.array(z.strictObject({ text, why: text })).min(1), extra: z.array(z.strictObject({ text, block: z.enum(blocks) })).min(1).optional(),
      oneLeg: text, wrongLeg: text, gone: text, free: text, again: text, ref: refSchema,
    }).optional(),
    /** `turn`: the same sentence is also offered with the place of the pilot. `breaks`, here and in the traps: only for who may break. */
    wrong: z.array(z.strictObject({ text, why: text, breaks: z.literal(true).optional(), turn: z.literal(true).optional(), choice: z.literal(true).optional(), /** In a message for the wingmen: this one is for the airfield, and there the frequency is not what is wrong. In the traps too. */ common: z.literal(true).optional() })).min(2).max(5),
    // `choice` is not for the data: `lineToday` puts it on a choice that would be wrong today.
    /** The pilot adds their place behind who is ahead: see `turn.ts`. `short`: the number alone is enough. `trap`: it does not belong in this message, and why; `short` then offers the number alone too. */
    turn: z.union([z.literal(true), z.literal('short'), z.strictObject({ trap: text, short: z.literal(true).optional() })]).optional(),
    /** One of the elements says where the aircraft is, with {from} or {by}, or {point}: see `direction.ts`. `offered`: how many places the list has. Three only by the points. */
    direction: z.strictObject({ offered: z.union([z.literal(2), z.literal(3), z.literal(4)]), why: text, /** The message also says how far the airfield is, with {minutes}: why another number is wrong. */ minutesWhy: text.optional() }).optional(),
    /** Real-time mode: labels that do not belong in this message. */
    /** `instead`, not for the data either: the role of the element that this one takes the place of. */
    traps: z.array(z.strictObject({ text, why: text, breaks: z.literal(true).optional(), instead: text.optional(), common: z.literal(true).optional() })).min(1).max(4),
    /** Real-time mode: labels that are useless there, but not wrong. The message passes, and `why` is told. `anywhere`: a polite word that the message does not have by itself, with nothing to tell. `block`: true, or what the pilot will do: right in its part of the call, but the app never says it. */
    extra: z.array(z.union([z.strictObject({ text, why: text }), z.strictObject({ text, anywhere: z.literal(true) }), /** Only at the beginning, or after the callsign that begins. */ z.strictObject({ text, first: z.literal(true) }), z.strictObject({ text, block: z.enum(blocks), /** Why the message does not have two of those. */ one: text.optional(), ref: refSchema.optional() })])).min(1).optional(),
    /** Another message, made of these labels: useless, but not wrong from this event on. This line is still to be said. */
    aside: z.strictObject({ elements: z.array(text).min(1), opens: z.enum(eventNames), why: text }).optional(),
    /** Left out once the pilot has said these words in a message before. Never said, it is only an oversight: nobody stops the pilot for it. */
    unlessSaid: text.optional(),
    /** Left out when the tower has said none of its lines since the message before. */
    ifAsked: z.literal(true).optional(),
    /** The pilot may leave it out. It is asked only from a pilot who has announced nothing yet, or who has to wait: see `whenBusy`. */
    optional: z.literal(true).optional(),
    ref: refSchema,
  }),
])

const stepTextSchema = z.strictObject({
  title: text,
  /** For a leg announced once on it: its name in the title until the message is over. The title must not change when the call becomes possible. */
  next: text.optional(),
  /** With a tower, in a mock exam: where the pilot has to call again, after the first message of this step came too early, and was right. See `questions.callBack`. */
  callBack: text.optional(),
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
  /** Why the pilot must wait, for a step that waits for the other aircraft. {other}: who it is. {where}: where it is. */
  busy: text.optional(),
  /** Instead, by the place of that aircraft, unless it goes around. */
  busyOn: z.partialRecord(z.enum(['breaks', 'upwind', 'crosswind', 'downwind', 'base', 'final', 'runway']), text).optional(),
})

export const exerciseTextsSchema = z.strictObject({
  title: text,
  /** One line, for the list of exercises. */
  summary: text,
  intro: z.array(text).min(1),
  /** The place in the circuit, at the end of a call on the downwind leg, and what is wrong with it. */
  turn: z.strictObject({ role: text, text, short: text, missing: text, wrongName: text, nobody: text, twice: text, ref: refSchema }).optional(),
  /** With a tower: a remark, not a mistake, on an answer that begins with the callsign, or that names the station. */
  answers: z.strictObject({ nameFirst: text, station: text }).optional(),
  /**
   * Where two runways are side by side, in every message that names the one in use. `other`: why the name of the other one is wrong.
   * `bare`: why the number alone is.
   */
  parallel: z.strictObject({ other: sourced(text), bare: sourced(text) }).optional(),
  /** Back from a mission: why a message on another frequency than the one of the airfield is for nobody. `leftMagic`: one for the AWACS, once the pilot has left it. `checkIn`: the wingmen are asked too soon. */
  mission: z.strictObject({ /** They left before the end of their exchange with it. */ left: text, onMagic: text, leftMagic: text, checkIn: text }).optional(),
  /** The radio is on the frequency of another airfield, or on one where there is nobody. */
  radio: z.strictObject({ elsewhere: text, nobody: text }).optional(),
  /**
   * With two radios, why nobody hears a message. `notYet`: the wingmen are still on the other frequency of the flight. `forFlight`, `forField`,
   * `forMagic`: who it was for, when somebody else hears it. `notMagic`, `notField`: the radio is not on the AWACS, or on the airfield. `alone`: the other radio is not for the flight, so the wingmen do not hear their leader any more. `waits`: some wingmen have not said that they are there. `first`, `others`: what the wingmen answer to the leader. `there`: what each one says on the new frequency.
   */
  handover: z.strictObject({ nobody: text, notYet: text, forFlight: text, forField: text, forMagic: text, notMagic: text, notField: text, alone: text, waits: text, first: sourced(text), others: sourced(text), there: sourced(text) }).optional(),
  /** When the pilots say the name of the airfield. The messages follow it: see `spare`. */
  stationRule: sourced(text).optional(),
  /** What to do by the reporting points when nothing gives the runway in use. */
  noRunway: sourced(text).optional(),
  /** Without the weather, what gave the runway in use: a message of `who`. It takes the place of these sentences in an explanation. */
  runwayClue: z.strictObject({ value: text, instead: z.array(text), ref: refSchema }).optional(),
  /** After a way in that is right, when {point} was closer. */
  closerPoint: sourced(text).optional(),
  /** Where another aircraft is, when the pilot had to wait for it: {where} in the explanation of a step. */
  where: z.strictObject({ /** In a flight that comes to land, before its break or in it. */ breaks: text, upwind: text, crosswind: text, downwind: text, base: text, final: text, runway: text }).optional(),
  /** What another aircraft says to a flight that has to go around because of it. {other}: that aircraft. {where}: its place, from `where`. */
  keepsPlace: sourced(text).optional(),
  /** With a tower: what it says after the mistake of another aircraft, wrong or silent, and what this one says then. {said}: its call, without the mistake. */
  corrections: z.strictObject({ wrong: sourced(text), silent: sourced(text), again: sourced(text) }).optional(),
  /** What the tower, or {other} without one, asks {callsign} when their message lacks something. `empty`: words that say nothing, so nothing wrong. */
  questions: z.strictObject({ empty: z.array(text).min(1), readBack: sourced(text).optional(), callsign: sourced(text), position: sourced(text), altitude: sourced(text).optional(), intentions: sourced(text), again: sourced(text).optional(), /** After a wrong read-back. {said}: the message of the tower. */ wrongReadBack: sourced(text).optional(), /** {place}: the `callBack` of the step. */ callBack: sourced(text).optional() }).optional(),
  /** What a helicopter says. {from}: where it comes from. */
  helicopter: z.strictObject({ arriving: sourced(text), landed: sourced(text) }).optional(),
  /**
   * What the wingmen say by themselves. {callsign}: of the one who talks. `names`: why the name of the flight is wrong
   * for one aircraft (`self`), and the other way round (`flight`). `we`: how a leader says, for the flight, what a pilot
   * alone says for themselves. On the frequency of the flight, with {number} of the one who talks: `linedUp` and `airborne`
   * for the last one, `runUp` for each one. `waits`: who has still to talk,
   * with their {numbers}. `wrongFrequency`: why this message was not for the ones who heard it.
   */
  wingmen: z.strictObject({
    we: z.record(text, text),
    names: z.strictObject({ self: sourced(text), flight: sourced(text), /** What a call has to have besides the name of the leader: see `checkedIn`. */ lead: sourced(text) }), break: sourced(text), lastTurn: sourced(text), /** Instead, once out of that turn: with a tower, the frequency was busy all along. */ lateTurn: sourced(text).optional(), goAround: sourced(text), clear: sourced(text),
    linedUp: sourced(text), runUp: sourced(text), airborne: sourced(text),
    /** At the parking, once the leader has asked, on the frequency of the airfield: this one is there. */
    checkIn: sourced(text),
    waits: z.strictObject({ checkIn: text, linedUp: text, runUp: text }),
    wrongFrequency: z.strictObject({ common: text, flight: text }),
  }).optional(),
  /** What the pilot answers to the mistake of another one. {other}: the one who made it. {leg}: where the pilot is, one of `legs`. */
  replies: z.strictObject({
    legs: z.strictObject({ downwind: text, base: text, final: text }),
    /** By mistake. `text`: the sentence. `labels`: its pieces, for who composes it, with their part of the call. Without a `block`: right at any place. `why`: what the other one did wrong. */
    right: z.record(z.enum(slipKinds), z.strictObject({ text, labels: z.array(z.strictObject({ text, block: z.enum(blocks).optional() })).min(1), why: text, ref: refSchema })),
    wrong: z.array(z.strictObject({ text, why: text })).min(1),
    needless: text,
    /** The labels do not make the right sentence. {labels}: a list of them. {label} comes too early, {before} is due there. */
    missing: text,
    extra: text,
    misplaced: text,
    /** « Négatif » came too late in a right answer. */
    noFirst: text,
    /** The sentence is right for another mistake. */
    otherwise: text,
    /** {leg}: where the pilot is not. */
    wrongLeg: text,
    wrongName: text,
    /** The first message of somebody who comes from far away, straight to the runway. {type}: what it flies. {from}: where it is, seen from the airfield. */
    fromFar: sourced(text),
    /** What the other one says afterwards. {said}: their call, right this time. */
    goAround: sourced(text),
    hold: sourced(text),
    correction: sourced(text),
  }).optional(),
  steps: z.record(text, stepTextSchema),
  /** For the last wingman of four aircraft: what is not the same as with two, by step. */
  ofFour: z.record(text, stepTextSchema.partial()).optional(),
  /** For the last wingman: the briefing of the leader, how the first wingman reads it back, then the following ones. */
  briefing: z.strictObject({ leader: sourced(text), first: sourced(text), next: sourced(text) }).optional(),
})

/**
 * What a lesson points at on the chart: a place, a leg of the circuit, or the aircraft itself. `behind`: the angle at
 * which the pilot sees the threshold. `other`: the other aircraft that the card is about. `point`: the reporting point of this flight. `windsock`: the windsock, and the aircraft.
 */
export const lessonMarks = ['aircraft', 'other', 'parking', 'holdingPoint', 'runway', 'threshold', 'lastExit', 'initial', 'entry', 'crosswind', 'downwind', 'base', 'final', 'behind', 'point', 'windsock'] as const
/** What the lessons are about, in the order of the list. */
export const lessonGroups = ['alone', 'tower', 'flight', 'short'] as const

const beforeSchema = z.strictObject({ call: z.number().int().min(0), s: z.number() })
const otherWords = z.strictObject({ gist: text, doing: text, why: text, note: text }).partial()

/**
 * A flight that the app flies and explains: the pilot only looks. The texts are for the pilot, with the placeholders of
 * the exercise. A new lesson is a new file.
 */
export const lessonSchema = z.strictObject({
  id: text,
  /** The names this lesson had before: the progress of the pilots follows it. */
  formerIds: z.array(text).optional(),
  /** Place in the list of all the lessons: from the first one that a beginner should see, to the last one. */
  order: z.number(),
  group: z.enum(lessonGroups),
  exercise: text,
  title: text,
  /** One line, for the list. */
  summary: text,
  /** Always the same flight. Without any other aircraft, unless the lesson is about what one of them changes: see `others` and `visitor`. */
  flight: z.strictObject({
    aircraft: text,
    start: z.enum(['parking', 'arrival']),
    from: z.enum(['north', 'east', 'south', 'west']).optional(),
    wingmen: z.union([z.literal(1), z.literal(3)]).optional(),
    points: z.literal(true).optional(),
    /** The pilot has to find the runway in use from above the airfield. */
    weatherKnown: z.literal(false).optional(),
    /** With a tower: the reporting point of a departure, and an arrival that has to wait above its own. */
    gate: text.optional(),
    waits: z.literal(true).optional(),
    /** An arrival that begins on the way back from a mission. */
    mission: z.literal(true).optional(),
    /** With a tower: the callsign of the aircraft that lands before the departure, or that has the place of `taken`. */
    first: text.optional(),
    /** With a tower: a flight finds the place taken at the initial point, and is sent around. */
    taken: z.literal(true).optional(),
    /** Without a tower: who flies laps, and how long before one of its calls it is when the flight begins. For some aircraft of the pilot, by name: another time. */
    others: z.array(z.strictObject({ name: text, before: beforeSchema, beforeWith: z.record(text, beforeSchema).optional() })).min(1).optional(),
    /** The mistakes of the others, call after call, then again from the first one. */
    slips: z.array(z.strictObject({ runway: z.boolean(), turn: z.boolean() })).min(1).optional(),
    /** Who comes only for a mistake: see `Slips` in `scenario.ts`. */
    visitor: z.strictObject({ name: text, when: z.enum(['takeoff', 'landing', 'holding']), far: z.literal(true).optional(), deaf: z.literal(true).optional() }).optional(),
    /** The wind is magnetic, and gives the runway in use. */
    conditions: z.strictObject({ wind: windSchema, temperatureC: z.number(), dewPointC: z.number(), qnhHpa: positive }).optional(),
    /** The same, where the tower gives the weather. */
    wind: windSchema.optional(),
  }).refine((x) => (x.conditions === undefined) !== (x.wind === undefined), 'A lesson has either its conditions, or the wind that the tower gives'),
  /** The lesson suits a flight of any size: from an exercise, it takes the wingmen of the pilot. Its texts for them are in `withWingmen`. */
  anySize: z.literal(true).optional(),
  /** What comes next is in another lesson: this one stops once its last message is said. */
  stopsEarly: z.literal(true).optional(),
  /** What comes before is in another lesson: this one begins at its first pause. The radio log has what was said until then. */
  startsLate: z.literal(true).optional(),
  /** What the app announces, by step. Elsewhere: what is usual. */
  announces: z.record(text, text),
  /** The flights of the pilot that this lesson explains, by exercise: the report offers to see it. */
  reviews: z.record(
    text,
    z.strictObject({
      /** A flight that went through one of these steps. If it suits several lessons, the last one of the list is the closest. Empty: this lesson only explains its cards. */
      through: z.array(text),
      /** This lesson explains a step only when the flight went on with one of these, right after it. */
      onlyBefore: z.record(text, z.array(text).min(1)).optional(),
      /**
       * The step of the pause that explains a step. In the exercise of the lesson, a step with its own pause is not here.
       * « step:2 » is about the second message of the pilot in a step, on both sides: see `message` below.
       */
      cards: z.record(text, text),
      /** This exercise has the same steps, elsewhere: beside it, the lesson flies there. */
      here: z.literal(true).optional(),
    }),
  ),
  /** In the order of the flight. The first one is at its very beginning. */
  pauses: z
    .array(
      z.strictObject({
        title: text,
        step: text,
        /**
         * `call`: right before the message of this step, which is shown. `said`: right after it. `mistake`: somebody else has just made the one of `mistake`, and the pilot answers. Otherwise, when the aircraft gets there: `now` is the beginning of the step.
         */
        at: z.union([z.enum(['call', 'said', 'mistake']), z.enum(eventNames)]),
        mistake: z.enum(slipKinds).optional(),
        /** With `call` or `said`, where the pilot talks several times in the step: which time, from 1. The card is about what they say from there to the next card. */
        message: positive.int().optional(),
        /** What the leader tells the flight on the way to the runway, to read and to hear: see `briefingText`. */
        briefing: sourced(text).optional(),
        mark: z.enum(lessonMarks),
        /** The picture of the card shows the aircraft from close by, for their places beside each other. */
        close: z.literal(true).optional(),
        /** A general drawing on the card, in place of the flight: what the pilot has to recognise. */
        drawing: z.enum(['holdingPoint', 'windsock']).optional(),
        /** One short sentence, for the front of the card. The rest is on its back. */
        gist: text,
        /** What the pilot does. */
        doing: text,
        why: text,
        /** Another way to do it, also right. */
        note: text.optional(),
        /** The ways to build a message, side by side: the parts in their order, and an example. */
        builds: z.array(z.strictObject({ name: text, parts: z.array(text).min(2), example: text })).length(2).optional(),
        /** What the card says instead, for a leader with one wingman, or with three. */
        withWingmen: z.strictObject({ 1: otherWords.optional(), 3: otherWords.optional() }).optional(),
        /** What the card says instead beside another exercise, by its name. */
        inExercise: z.record(text, otherWords).optional(),
        /** What to look for outside. */
        landmark: sourced(text).optional(),
        /** After the message of this pause, seconds of silence before the next one: somebody may answer. */
        quietS: positive.optional(),
        ref: refSchema,
      }),
    )
    .min(1),
})

/** What a bubble of the tutorial may point at: the `data-tutorial` attributes of the interface. */
export const tutorialTargets = [
  'aircraft', 'mode', 'goals', 'place', 'start', 'chart', 'dials', 'weather', 'talk', 'sentences', 'send', 'log', 'labels', 'send-composed',
  'speeds', 'keep', 'pause', 'bar', 'present', 'fault', 'card', 'after-fault', 'score',
] as const

/** What the tutorial sees of the app. `until` waits for some of it: every value given there has to be the one on screen. */
export const tutorialSeenSchema = z.strictObject({
  screen: z.enum(['home', 'flight']),
  mode: z.enum(['lesson', 'steps', 'live']),
  /** What the pilot comes for, on the home page. */
  plan: z.enum(['lesson', 'own', 'free', 'listen', 'library']),
  /** The step of the exercise that the aircraft has reached. */
  step: text,
  /** The step whose message may be said now. */
  due: text,
  /** The pilot has passed the message of this step. */
  said: text,
  /** The choice of the words is open. */
  composing: z.boolean(),
  /** A sentence waits to be sent, right or wrong. */
  prepared: z.boolean(),
  /** The sentence that waits to be sent is right. */
  ready: z.boolean(),
  /** The labels in place make a right sentence. */
  placed: z.boolean(),
  kept: z.boolean(),
  paused: z.boolean(),
  /** At a past moment, on the time bar. */
  looking: z.boolean(),
  /** A mistake is being explained. */
  explained: z.boolean(),
  /** A card has been opened, then closed. */
  cardRead: z.boolean(),
})

export const lexiconGroups = ['circuit', 'ground', 'radio', 'flight', 'measures', 'instruments'] as const

/** The words and abbreviations that a beginner may not know. */
export const lexiconSchema = z.strictObject({
  groups: z.array(
    z.strictObject({
      id: z.enum(lexiconGroups),
      entries: z
        .array(
          z.strictObject({
            term: text,
            /** Other names of the same thing, also found by the search. */
            also: z.array(text).min(1).optional(),
            /** What an abbreviation stands for, in its own language. */
            stands: text.optional(),
            meaning: text,
            ref: refSchema,
          }),
        )
        .min(1),
    }),
  ),
})

/** How to use the app, on a flight that is always the same one. */
export const tutorialSchema = z.strictObject({
  /** The flight is the one of this lesson, and the pilot goes to it at the end. */
  lesson: text,
  parts: z.record(text, text),
  steps: z
    .array(
      z.strictObject({
        id: text,
        part: text,
        title: text,
        text: z.array(text).min(1),
        /** How to do the same with the keyboard: only shown on a computer. */
        keysHint: text.optional(),
        /** Absent: a bubble in the middle of the screen. */
        target: z.enum(tutorialTargets).optional(),
        /** Of the target, only the button with the right sentence can be used. */
        only: z.literal('right').optional(),
        /** The target is only shown: it would change the flight. */
        locked: z.literal(true).optional(),
        /** What else can be used meanwhile. */
        also: z.array(z.enum(tutorialTargets)).optional(),
        /** The keys of the pilot that work now, besides those of any button. */
        keys: z.array(z.enum(['talk', 'send', 'fast5', 'fast10', 'fast20', 'keep10', 'pause', 'undo'])).optional(),
        /** The keys of the sentences and labels work too. */
        places: z.literal(true).optional(),
        level: z.enum(['choose', 'compose']).optional(),
        /** The flight goes on. Otherwise it waits for the pilot, once nobody talks any more. */
        runs: z.literal(true).optional(),
        /** The app flies up to this step of the exercise first, or to the report. */
        skipTo: text.optional(),
        /** Absent: the pilot goes on with a button. */
        until: tutorialSeenSchema.partial().optional(),
        last: z.literal(true).optional(),
      }),
    )
    .min(1),
})

export type Tutorial = z.infer<typeof tutorialSchema>
export type TutorialStep = Tutorial['steps'][number]
export type TutorialSeen = z.infer<typeof tutorialSeenSchema>
export type TutorialTarget = (typeof tutorialTargets)[number]
export type Lesson = z.infer<typeof lessonSchema>
export type LessonPause = Lesson['pauses'][number]
export type Lexicon = z.infer<typeof lexiconSchema>
export type Ref = z.infer<typeof refSchema>
export type Sources = z.infer<typeof sourcesSchema>
export type Aircraft = z.infer<typeof aircraftSchema>
export type Radio = z.infer<typeof radioSchema>
export type Callsigns = z.infer<typeof callsignsSchema>
export type PhaseName = (typeof phaseNames)[number]
export type Airfield = z.infer<typeof airfieldSchema>
export type AirfieldMap = z.infer<typeof mapSchema>
export type Wind = z.infer<typeof windSchema>
export type Weather = NonNullable<Exercise['weather']>['value']
export type Call = z.infer<typeof callSchema>
export type EventName = (typeof eventNames)[number]
export type Zone = (typeof zones)[number]
export type SlipKind = (typeof slipKinds)[number]
export type Need = (typeof needs)[number]
export type Direction = 'north' | 'east' | 'south' | 'west'
export type OrderData = z.infer<typeof orderSchema>
export type Later = z.infer<typeof laterSchema>
export type Exercise = z.infer<typeof exerciseSchema>
export type ExerciseStep = Exercise['steps'][number]
export type ExerciseTexts = z.infer<typeof exerciseTextsSchema>
export type RadioLine = z.infer<typeof lineSchema>
export type PilotLine = Extract<RadioLine, { who: 'pilot' }>
