<script setup lang="ts">
import { computed } from 'vue'
import { knowsRunway, leavesZone, seesWind, type Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import { othersAt } from '../exercise/traffic'
import type { FlightState } from '../sim/flight'
import type { Point } from '../sim/geo'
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
  mistakeFrom?: number
}>()
const others = computed(() => othersAt(props.scenario, props.flight.t))
</script>

<template>
  <div class="contents min-h-0 flex-col lg:flex">
    <!-- On an upright phone the chart stays on screen while the choices scroll under it. -->
    <div class="z-10 flex flex-col overflow-hidden rounded-md border border-line max-lg:portrait:sticky max-lg:portrait:top-0 lg:min-h-0 lg:flex-1">
      <div class="h-[30dvh] min-h-44 lg:h-auto lg:min-h-0 lg:flex-1">
        <CircuitChart
          :scenario="scenario" :flight="flight" :trail="trail" :circuit="circuit"
          :show-circuit="showCircuit && knowsRunway(scenario, route)" :others="others" :windsock="seesWind(scenario, route)" :leaving="leavesZone(scenario, route)" :mistake-from="mistakeFrom"
        />
      </div>
      <FlightInstruments :scenario="scenario" :flight="flight" />
      <slot></slot>
    </div>
  </div>
</template>
