<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import { readsChart, seesWind, type Route } from '../exercise/route'
import { whoIs } from '../exercise/participants'
import { places, theirsOf, type Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import { othersAt, type Detour, type OtherNow } from '../exercise/traffic'
import { wingCallsign, type Wingman } from '../exercise/wingmen'
import type { FlightState, Orders } from '../sim/flight'
import type { Point } from '../sim/geo'
import { ui } from '../ui'
import CircuitChart from './CircuitChart.vue'
import FlightInstruments from './FlightInstruments.vue'
import { useSize } from './useSize'

/** The chart, and the instruments, the same in every mode. The slot is for the time bar. `corner`: what stays in a corner of the chart. `instead`: what takes the place of the chart and the instruments, while the time bar stays. */
const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  /** The steps gone through: they tell what the pilot has seen. */
  route: Route
  circuit: Point[]
  showCircuit: boolean
  /** The pilot has to find the runway in use. */
  hidesRunway?: boolean
  /** The pilot may see the weather. */
  weather: boolean
  /** The approach chart is shown. */
  approach: boolean
  mistakeFrom?: number
  /** Where the others left their laps: real-time mode only. */
  detours?: readonly Detour[]
  wing?: readonly Wingman[]
  /** What a lesson points at: one point for a place, two for a leg. */
  marked?: Point[]
  windsockMarked?: boolean
  /** Nothing on the chart catches the eye. */
  exam?: boolean
  /** The dials show what the pilot aims for. On a phone, the cards need the whole screen. */
  lesson?: boolean
  /** On a phone, the panel below needs the whole screen: the chart goes up with the page. */
  leaves?: boolean
  /** The seconds of flight that have gone by since the last step of the simulation. */
  owed: () => number
}>()

const { element: cornerBox, size: cornerSize } = useSize()

/** The dials follow ten times per second, as in real time. Faster, they would be drawn at each image for nothing. */
const DIALS_MS = 100
const onDials = shallowRef(props.flight)
let dialsAt = 0
let later: number | undefined
function updateDials() {
  clearTimeout(later)
  later = undefined
  dialsAt = performance.now()
  onDials.value = props.flight
}
// A little less than a step in real time: none of them is skipped.
watch(() => props.flight, () => {
  const wait = dialsAt + 0.8 * DIALS_MS - performance.now()
  if (wait <= 0) updateDials()
  else later ??= window.setTimeout(updateDials, wait)
}, { flush: 'sync' })
onBeforeUnmount(() => clearTimeout(later))

/** In a flight that close to its leader, only the leader has a label. In metres. */
const TOGETHER_M = 800
/** Who comes and goes, at its place on the parking. Several names would be one on the other there: the close view has them. */
const isParked = ({ callsign, flight }: OtherNow): boolean => {
  const who = whoIs(props.scenario, callsign)
  return who?.flies !== undefined && (who.plan.does === 'moves' || who.plan.does === 'passes') && flight.onGround && flight.speedKt < 1 && Math.hypot(flight.x - places(who.flies).parking.x, flight.y - places(who.flies).parking.y) < PARKED_M
}
const PARKED_M = 200
const others = computed((): (OtherNow & { label?: string; n?: number; pair?: boolean })[] => [
  ...othersAt(props.scenario, props.flight.t, props.detours).map((x, _, all) => {
    if (x.helicopter) return x
    if (isParked(x)) return { ...x, label: '', ...(x.member && { callsign: `${x.callsign} ${x.member}`, n: x.member }) }
    if (!x.member) return { ...x, label: `${x.callsign} (${theirsOf(props.scenario, x.callsign).aircraft.name})` }
    const leader = all.find((y) => y.callsign === x.callsign && !y.member)!.flight
    return { ...x, callsign: `${x.callsign} ${x.member}`, n: x.member, label: Math.hypot(x.flight.x - leader.x, x.flight.y - leader.y) < TOGETHER_M ? '' : `${x.callsign} ${x.member}` }
  }),
  // Close to each other: only the number, and nothing at all beside the leader.
  // Landed in formation, nobody says « sorti »: the leader has to see that wingman leave the runway.
  ...(props.wing ?? []).map((x) => ({ callsign: wingCallsign(props.scenario, x.n), flight: x.flight, n: x.n, pair: x.pair && x.phase !== 'taxi', label: x.phase === 'formation' ? '' : x.n === 1 ? 'leader' : String(x.n) })),
])

</script>

<template>
  <div class="contents min-h-0 flex-col lg:flex">
    <!-- On an upright phone the chart stays on screen while the choices scroll under it. -->
    <div class="z-10 flex flex-col overflow-hidden rounded-md border border-line lg:min-h-0 lg:flex-1" :class="[!(lesson || leaves) && 'max-lg:portrait:sticky max-lg:portrait:top-0', $slots.instead && 'max-lg:order-last']">
      <slot name="instead">
        <div data-tutorial="chart" class="relative h-[30dvh] min-h-44 lg:h-auto lg:min-h-0 lg:flex-1">
          <CircuitChart
            :scenario="scenario" :flight="flight" :orders="orders" :trail="trail" :circuit="circuit"
            :show-circuit="showCircuit" :hides-runway="hidesRunway" :others="others" :weather="weather" :windsock="seesWind(scenario, route)" :approach="approach" :wide="readsChart(scenario, route)" :mistake-from="mistakeFrom" :marked="marked" :windsock-marked="windsockMarked" :exam="exam" :owed="owed" :notes="$slots.corner && cornerSize"
          />
          <!-- Above the ruler. -->
          <div ref="cornerBox" class="absolute bottom-13.5 left-3"><slot name="corner"></slot></div>
        </div>
        <!-- Its line stays there without the chart: the height of the map would change, and move it. -->
        <p v-if="scenario.chart" :class="!approach && 'invisible'" class="border-t border-line bg-paper px-3 py-1 text-[11px] leading-snug text-zone">
          {{ scenario.interpolate(scenario.airfield.visualRoutes ? ui.vac.from : ui.vac.pointsFrom) }}
          <template v-if="scenario.chart.initials.length && !scenario.airfield.visualRoutes">{{ ui.vac.initials }}</template>
        </p>
        <FlightInstruments data-tutorial="dials" :scenario="scenario" :flight="onDials" :orders="orders" :targets="lesson" />
      </slot>
      <slot></slot>
    </div>
  </div>
</template>
