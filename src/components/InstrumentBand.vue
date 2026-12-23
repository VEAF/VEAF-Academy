<script setup lang="ts">
import { computed } from 'vue'
import { flapsName, magnetic, type Scenario } from '../exercise/scenario'
import { warnings, type FlightState } from '../sim/flight'
import { ui } from '../ui'

const props = defineProps<{ scenario: Scenario; flight: FlightState }>()

const heading = computed(() => {
  const deg = Math.round(magnetic(props.scenario, props.flight.headingDeg)) % 360
  return `${String(deg === 0 ? 360 : deg).padStart(3, '0')}°`
})
const gear = computed(() => {
  if (props.scenario.aircraft.gear.value.type === 'fixed') return ui.band.gearFixed
  return props.flight.gearDown ? ui.band.gearDown : ui.band.gearUp
})
const flaps = computed(() => {
  const { flapsDeg } = props.flight
  return flapsDeg < 0.5 ? ui.band.flapsUp : (flapsName(props.scenario.aircraft, flapsDeg) ?? `${Math.round(flapsDeg)}°`)
})
const cells = computed(() => [
  { name: 'speed', label: ui.band.speed, value: `${Math.round(props.flight.speedKt)} kt` },
  { name: 'altitude', label: ui.band.altitude, value: `${Math.round(props.flight.altitudeFt / 10) * 10} ft` },
  { name: 'heading', label: ui.band.heading, value: heading.value },
  { name: 'gear', label: ui.band.gear, value: gear.value },
  { name: 'flaps', label: ui.band.flaps, value: flaps.value },
])
const alerts = computed(() => warnings(props.flight, props.scenario.world.performance))
const isAlert = (cell: string) =>
  alerts.value.includes(cell as 'flaps' | 'gear') || (cell === 'speed' && alerts.value.length > 0)
</script>

<template>
  <div class="relative bg-ink text-white">
    <dl class="grid grid-cols-[repeat(4,1fr)_1.3fr]">
      <div
        v-for="c in cells" :key="c.name"
        class="px-1 py-1.5 text-center sm:px-3" :class="isAlert(c.name) ? 'bg-bad' : ''"
      >
        <dt class="text-xs text-[#b9cbdb]" :class="isAlert(c.name) && 'text-white'">{{ c.label }}</dt>
        <dd class="whitespace-nowrap font-mono text-[13px] sm:text-lg">{{ c.value }}</dd>
      </div>
    </dl>
    <p
      v-if="alerts.length" role="alert"
      class="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded bg-bad px-3 py-1.5 text-sm font-bold"
    >
      {{ alerts.map((a) => ui.warnings[a]).join('. ') }}
    </p>
  </div>
</template>
