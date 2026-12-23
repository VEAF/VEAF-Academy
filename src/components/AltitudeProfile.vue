<script setup lang="ts">
import { computed } from 'vue'
import { lastLap } from '../exercise/history'
import type { Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import { format, ui } from '../ui'
import { useSize } from './useSize'

const props = defineProps<{
  scenario: Scenario
  trail: TrailPoint[]
  altitudeFt: number
  mistakeFrom?: number
  reference: TrailPoint[]
  showReference: boolean
}>()

const { element, size } = useSize()
const LEFT = 8
const GROUND = 14
const ground = props.scenario.world.elevationFt
const circuit = props.scenario.patternAltitudeFt
const total = props.reference.at(-1)?.distance ?? 1
const referenceLiftOffM = lastLap(props.reference, ground)?.liftOffM ?? 0
/** Only the last lap is drawn. It leaves the ground at the same place as the reference. */
const lap = computed(() => {
  const last = lastLap(props.trail, ground)
  return { from: last?.from ?? 0, shiftM: last ? referenceLiftOffM - last.liftOffM : 0 }
})
const noseM = computed(() => (props.trail.at(-1)?.distance ?? 0) + lap.value.shiftM)

const scale = computed(() => {
  const farthest = Math.max(total, noseM.value)
  const highest = Math.max(circuit * 1.25, props.altitudeFt * 1.1)
  return {
    x: (m: number) => LEFT + (m / farthest) * (size.width - 2 * LEFT),
    y: (ft: number) => size.height - GROUND - ((ft - ground) / (highest - ground)) * (size.height - GROUND - 6),
  }
})
const path = (points: TrailPoint[], shiftM = 0) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${scale.value.x(p.distance + shiftM).toFixed(1)} ${scale.value.y(p.altitudeFt).toFixed(1)}`).join('')

const flown = computed(() => props.trail.slice(lap.value.from, props.mistakeFrom))
const mistaken = computed(() => (props.mistakeFrom === undefined ? [] : props.trail.slice(Math.max(props.mistakeFrom - 1, lap.value.from))))
const nose = computed(() => ({ x: scale.value.x(noseM.value), y: scale.value.y(props.altitudeFt) }))
</script>

<template>
  <div ref="element" class="relative h-full w-full overflow-hidden bg-paper">
    <svg v-if="size.width" :width="size.width" :height="size.height" role="img" :aria-label="ui.profile" class="absolute inset-0">
      <rect x="0" :y="scale.y(ground)" :width="size.width" :height="GROUND" class="fill-land" />
      <line x1="0" :x2="size.width" :y1="scale.y(ground)" :y2="scale.y(ground)" class="stroke-tarmac" stroke-width="1.5" />
      <line x1="0" :x2="size.width" :y1="scale.y(circuit)" :y2="scale.y(circuit)" class="stroke-line" />
      <text :x="LEFT" :y="scale.y(circuit) - 5" class="fill-ink-soft text-xs">
        {{ format(ui.circuitAltitude, { ft: scenario.interpolate('{pattern}') }) }}
      </text>
      <path v-if="showReference" :d="path(reference)" class="fill-none stroke-ink-soft" stroke-width="1.5" stroke-dasharray="7 6" />
      <path :d="path(flown, lap.shiftM)" class="fill-none stroke-magenta" stroke-width="3" stroke-linejoin="round" />
      <path v-if="mistaken.length" :d="path(mistaken, lap.shiftM)" class="fill-none stroke-bad" stroke-width="3" stroke-dasharray="3 4" />
      <circle :cx="nose.x" :cy="nose.y" r="5" class="fill-ink stroke-white" stroke-width="1.5" />
    </svg>
  </div>
</template>
