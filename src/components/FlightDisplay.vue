<script setup lang="ts">
import type { Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import type { FlightState } from '../sim/flight'
import { ui } from '../ui'
import AltitudeProfile from './AltitudeProfile.vue'
import CircuitChart from './CircuitChart.vue'
import InstrumentBand from './InstrumentBand.vue'
import { useWideScreen } from './useSize'

/** The chart, the instruments and the profile, the same in every mode. The slot is for the time bar. */
defineProps<{
  scenario: Scenario
  flight: FlightState
  trail: TrailPoint[]
  reference: TrailPoint[]
  showReference: boolean
  mistakeFrom?: number
}>()
const wide = useWideScreen()
</script>

<template>
  <div class="contents min-h-0 flex-col lg:flex">
    <!-- On an upright phone the chart stays on screen while the choices scroll under it. -->
    <div class="z-10 flex flex-col overflow-hidden rounded-md border border-line max-lg:portrait:sticky max-lg:portrait:top-0 lg:min-h-0 lg:flex-1 lg:rounded-b-none lg:border-b-0">
      <div class="h-[34dvh] min-h-52 lg:h-auto lg:min-h-0 lg:flex-1">
        <CircuitChart
          :scenario="scenario" :flight="flight" :trail="trail" :reference="reference"
          :show-reference="showReference" :mistake-from="mistakeFrom"
        />
      </div>
      <InstrumentBand :scenario="scenario" :flight="flight" />
      <slot></slot>
    </div>
    <!-- Folded on a phone, always open on a large screen. -->
    <details class="group overflow-hidden rounded-md border border-line bg-paper lg:rounded-t-none lg:border-t-0" :open="wide">
      <summary class="flex min-h-11 cursor-pointer items-center justify-between px-4 text-sm font-bold lg:hidden">
        {{ ui.profile }}
        <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true" class="group-open:rotate-180"><path d="M1 1 L7 7 L13 1" class="fill-none stroke-ink" stroke-width="2" /></svg>
      </summary>
      <div class="h-28 lg:h-32">
        <AltitudeProfile
          :scenario="scenario" :trail="trail" :altitude-ft="flight.altitudeFt" :reference="reference"
          :show-reference="showReference" :mistake-from="mistakeFrom"
        />
      </div>
    </details>
  </div>
</template>
