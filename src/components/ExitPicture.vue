<script setup lang="ts">
import { HOLDING_ALONG_M, places, type Scenario } from '../exercise/scenario'
import type { Wingman } from '../exercise/wingmen'
import type { FlightState } from '../sim/flight'
import { fromAxis, type Point } from '../sim/geo'
import { ui } from '../ui'
import { PLANE, taxiwaysOf } from './shapes'

/**
 * The last exit of the runway, for a leader who has landed in formation: on the whole chart, nobody can tell on which side
 * of the edge the wingman is. North is up, like on the chart. In metres.
 */
const props = defineProps<{ scenario: Scenario; flight: FlightState; wing: readonly Wingman[] }>()

const WIDE_M = 420
const HIGH_M = 280
const s = props.scenario
const { widthM } = s.airfield.runway.value
const { at, otherEnd } = places(s)
const middle = at(s.runwayLengthM - 70, 60)
/** The screen goes down, the chart goes up. */
const path = (points: Point[]) => 'M' + points.map((p) => `${p.x.toFixed(1)} ${(-p.y).toFixed(1)}`).join(' L')
const runway = path([s.world.runway, fromAxis(s.world.runway, s.runwayLengthM, 0)])
const taxiways = [...(taxiwaysOf(s)?.lines ?? []), [at(s.runwayLengthM - HOLDING_ALONG_M, 0), otherEnd]].map(path)
const placed = ({ x, y, headingDeg }: FlightState) => `translate(${x.toFixed(1)} ${(-y).toFixed(1)}) rotate(${headingDeg.toFixed(1)})`
</script>

<template>
  <svg :viewBox="`${middle.x - WIDE_M / 2} ${-middle.y - HIGH_M / 2} ${WIDE_M} ${HIGH_M}`" role="img" :aria-label="ui.exit" class="block bg-land">
    <path v-for="d in taxiways" :key="d" :d="d" class="fill-none" stroke="#6b7370" stroke-width="24" stroke-linejoin="round" />
    <!-- Its white edges: past them, the aircraft is off the runway. -->
    <path :d="runway" stroke="#fff" :stroke-width="widthM" />
    <path :d="runway" class="stroke-tarmac" :stroke-width="widthM - 6" />
    <g v-for="x in wing" :key="x.n">
      <path :d="PLANE" :transform="placed(x.flight)" class="fill-paper stroke-ink" stroke-width="2.5" stroke-linejoin="round" />
      <text :x="x.flight.x" :y="-x.flight.y + 34" text-anchor="middle" class="fill-ink stroke-white text-[22px] font-bold" stroke-width="6" paint-order="stroke">{{ x.n }}</text>
    </g>
    <path :d="PLANE" :transform="placed(flight)" class="fill-ink stroke-white" stroke-width="2" stroke-linejoin="round" />
  </svg>
</template>
