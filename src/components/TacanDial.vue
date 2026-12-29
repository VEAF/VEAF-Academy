<script setup lang="ts">
import { computed } from 'vue'
import { dmeNm } from '../exercise/ils'
import type { Scenario } from '../exercise/scenario'
import { courseTrue, tacanNeedles } from '../exercise/tacan'
import type { FlightState } from '../sim/flight'
import { turnTo } from '../sim/geo'
import { format, ui } from '../ui'

/** Drawn in the figure of a dial, see `FlightInstruments.vue`. The nose of the aircraft is at the top. */
const props = defineProps<{ scenario: Scenario; flight: FlightState }>()

/** From the centre to the edge, for the bar of the course. */
const WAY = 24
const dots = [-1, -0.5, 0.5, 1].map((x) => 50 + x * WAY)
const needles = computed(() => tacanNeedles(props.scenario, props.flight))
const courseTurn = computed(() => turnTo(props.flight.headingDeg, courseTrue(props.scenario)))
const beaconTurn = computed(() => (needles.value.bearingDeg === undefined ? undefined : turnTo(props.flight.headingDeg, needles.value.bearingDeg)))
const dme = computed(() => dmeNm(props.scenario, props.flight).toFixed(1).replace('.', ','))
/** For who listens to the page. */
const told = computed(() => {
  const { course } = needles.value
  if (course === undefined || beaconTurn.value === undefined) return ui.tacan.none
  const deg = Math.round(Math.abs(beaconTurn.value))
  return [
    deg < 3 ? ui.tacan.ahead : format(ui.tacan.beacon, { deg: String(deg), where: beaconTurn.value < 0 ? ui.ils.left : ui.ils.right }),
    format(ui.ils.localizer, { where: Math.abs(course) < 0.1 ? ui.ils.centred : course < 0 ? ui.ils.left : ui.ils.right }),
  ].join(', ')
})
</script>

<template>
  <svg viewBox="0 0 100 100" role="img" :aria-label="`${ui.tacan.title} : ${dme} NM, ${told}`">
    <circle cx="50" cy="50" r="48" class="fill-[#0b1a29] stroke-[#8fa6ba]" stroke-width="2" />
    <g :transform="`rotate(${courseTurn} 50 50)`">
      <circle v-for="x in dots" :key="x" :cx="x" cy="50" r="2" class="fill-none stroke-white" />
      <!-- The way of the course, then where it is. -->
      <path d="M50 24 L50 10 M46 16 L50 9 L54 16 M50 76 L50 90" class="course" :class="needles.course === undefined && 'off'" />
      <path d="M50 27 L50 73" class="course" :class="needles.course === undefined && 'off'" :transform="`translate(${(needles.course ?? 0) * WAY} 0)`" />
    </g>
    <!-- Towards the beacon. -->
    <path v-if="beaconTurn !== undefined" d="M50 1 L58 15 L50 11 L42 15 Z" class="fill-[#ff8ac6] stroke-[#0b1a29]" stroke-width="0.6" :transform="`rotate(${beaconTurn} 50 50)`" />
    <path d="M50 42 L51.5 48 L60 52 L60 54 L51.5 52 L51 57 L54 60 L46 60 L49 57 L48.5 52 L40 54 L40 52 L48.5 48 Z" class="fill-[#ffb000]" />
    <rect x="33" y="81" width="34" height="13" rx="2" class="fill-black stroke-white/50" stroke-width="0.8" />
    <text x="50" y="87.5" class="dme">{{ dme }}</text>
  </svg>
</template>

<style scoped>
.course { fill: none; stroke: #5ee08a; stroke-width: 2.6; }
.off { stroke: #5b7186; }
.dme { fill: white; font-family: var(--font-mono); font-size: 11px; letter-spacing: -0.6px; text-anchor: middle; dominant-baseline: central; }
</style>
