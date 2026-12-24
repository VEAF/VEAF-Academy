<script setup lang="ts">
import { computed } from 'vue'
import { circuitOutline } from '../exercise/reference'
import { places, type Scenario } from '../exercise/scenario'
import { fromAxis, project, type Point } from '../sim/geo'
import { ui } from '../ui'
import ApproachLayer from './ApproachLayer.vue'
import type { ChartMap } from './chartView'
import { areaPath, linePath, outlinePath } from './clip'
import type { Box } from './labels'

/**
 * All that does not move: the map, the approach chart, the circuit and the airfield. Drawn again only when the pilot
 * moves the chart or changes what it shows, never because the aircraft flies.
 */
const props = defineProps<{
  scenario: Scenario
  view: ChartMap
  size: { width: number; height: number }
  /** Nothing: it is hidden. */
  circuit?: Point[]
  /** The approach chart is shown. */
  approach: boolean
  /** Where something else is written. */
  taken: Box[]
  strip: { start: Point; end: Point; width: number }
}>()
const s = props.scenario

/** The airfield, for an exercise that taxis: its taxiway, with the way to the runway and to the parking. */
const field = (() => {
  if (!s.exercise.ground) return undefined
  const { at, exits, holdingPoint, holdingTurn, otherTurn, otherEnd, parking, parkingTurn } = places(s)
  const { taxiwayM } = s.exercise.ground.value
  const lines = [[holdingPoint, holdingTurn, otherTurn, otherEnd], [parkingTurn, parking], ...exits.map((x) => [at(x, 0), at(x, taxiwayM)])]
  return { lines, parking }
})()

// The runway ends are around the reference point, so the map uses the same one.
const ends = s.airfield.runway.value.ends
const middle = { lat: (ends[0].lat + ends[1].lat) / 2, lon: (ends[0].lon + ends[1].lon) / 2 }
const toPoints = (line: [number, number][]) => line.map(([lat, lon]) => project(lat, lon, middle.lat, middle.lon))
const rivers = s.map.rivers.map(toPoints)
/** The land is on the left of the coastline: close the shape far away on that side. */
const land = (() => {
  if (!s.map.coastline) return []
  const coast = toPoints(s.map.coastline)
  const first = coast[0]!
  const last = coast.at(-1)!
  const deg = (Math.atan2(last.x - first.x, last.y - first.y) * 180) / Math.PI
  const far = 300_000
  return [
    ...coast,
    fromAxis({ ...last, deg }, far, 0),
    fromAxis({ ...last, deg }, far, -far),
    fromAxis({ ...first, deg }, -far, -far),
    fromAxis({ ...first, deg }, -far, 0),
  ]
})()

const size = computed(() => ({ width: props.size.width, height: props.size.height }))
const px = (points: Point[]) => points.map((p) => props.view.px(p))
const line = (points: Point[], dash?: number) => linePath(px(points), size.value, dash)
const outline = (points: Point[], dash?: number) => outlinePath(px(points), size.value, dash)
const parking = computed(() => field && props.view.px(field.parking))
/** The taxiways are drawn once they are apart from the runway. */
const TAXIWAYS_SCALE = 0.05
</script>

<template>
  <svg :width="size.width" :height="size.height" aria-hidden="true" class="pointer-events-none absolute inset-0 will-change-transform" :class="land.length ? 'bg-sea' : 'bg-land'">
    <path :d="areaPath(px(land), size)" class="fill-land stroke-[#6d9db8]" stroke-width="1.5" />
    <path v-for="(river, i) in rivers" :key="i" :d="line(river)" class="fill-none stroke-sea" stroke-width="7" stroke-linejoin="round" />

    <ApproachLayer
      v-if="s.chart && approach" :scenario="s" :chart="s.chart" :view="view" :size="size" :line="line" :outline="outline"
      :to-point="(place) => toPoints([place])[0]!" :taken="taken"
    />

    <path v-if="circuit" :d="outline(circuitOutline(s), 13)" class="fill-none stroke-ink-soft" stroke-width="1.5" stroke-dasharray="7 6" />

    <template v-if="field && parking && view.scale > TAXIWAYS_SCALE">
      <path
        v-for="(points, i) in field.lines" :key="i" :d="line(points)" class="fill-none stroke-[#9aa19d]"
        :stroke-width="Math.max(25 * view.scale, 4)" stroke-linejoin="round"
      />
      <text v-if="view.scale > 3 * TAXIWAYS_SCALE" :x="parking.x" :y="parking.y + 30" class="chart-text">{{ ui.parking }}</text>
    </template>
    <path :d="linePath([strip.start, strip.end], size)" class="stroke-tarmac" :stroke-width="strip.width" />
    <path :d="linePath([strip.start, strip.end], size, 14)" class="stroke-white" stroke-width="1.2" stroke-dasharray="8 6" />
  </svg>
</template>
