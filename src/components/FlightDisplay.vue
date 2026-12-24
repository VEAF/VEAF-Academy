<script setup lang="ts">
import { computed } from 'vue'
import { knowsRunway, readsChart, seesWind, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import { othersAt, type Detour, type OtherNow } from '../exercise/traffic'
import { wingCallsign, type Wingman } from '../exercise/wingmen'
import type { FlightState } from '../sim/flight'
import type { Point } from '../sim/geo'
import { ui } from '../ui'
import CircuitChart from './CircuitChart.vue'
import FlightInstruments from './FlightInstruments.vue'

/** The chart, and the instruments, the same in every mode. The slot is for the time bar. */
const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  trail: TrailPoint[]
  /** The steps gone through: they tell what the pilot has seen. */
  route: Route
  circuit: Point[]
  showCircuit: boolean
  /** The approach chart is shown. */
  approach: boolean
  mistakeFrom?: number
  /** Where the others left their laps: real-time mode only. */
  detours?: readonly Detour[]
  wing?: readonly Wingman[]
}>()
const others = computed((): (OtherNow & { label?: string })[] => [
  ...othersAt(props.scenario, props.flight.t, props.detours),
  // Close to each other: only the number, and nothing at all beside the leader.
  ...(props.wing ?? []).map((x) => ({ callsign: wingCallsign(props.scenario, x.n), flight: x.flight, label: x.phase === 'formation' ? '' : String(x.n) })),
])
</script>

<template>
  <div class="contents min-h-0 flex-col lg:flex">
    <!-- On an upright phone the chart stays on screen while the choices scroll under it. -->
    <div class="z-10 flex flex-col overflow-hidden rounded-md border border-line max-lg:portrait:sticky max-lg:portrait:top-0 lg:min-h-0 lg:flex-1">
      <div class="h-[30dvh] min-h-44 lg:h-auto lg:min-h-0 lg:flex-1">
        <CircuitChart
          :scenario="scenario" :flight="flight" :trail="trail" :circuit="circuit"
          :show-circuit="showCircuit && knowsRunway(scenario, route)" :others="others" :windsock="seesWind(scenario, route)" :approach="approach" :wide="readsChart(scenario, route)" :mistake-from="mistakeFrom"
        />
      </div>
      <!-- Its line stays there without the chart: the height of the map would change, and move it. -->
      <p v-if="scenario.chart" :class="!approach && 'invisible'" class="border-t border-line bg-paper px-3 py-1 text-[11px] leading-snug text-zone">
        {{ scenario.interpolate(ui.vac.from) }}
      </p>
      <FlightInstruments :scenario="scenario" :flight="flight" />
      <slot></slot>
    </div>
  </div>
</template>
