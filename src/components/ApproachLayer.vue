<script setup lang="ts">
import { computed } from 'vue'
import type { ApproachChart } from '../exercise/chart'
import type { Scenario } from '../exercise/scenario'
import { NM_TO_M, type Point } from '../sim/geo'
import { format, ui } from '../ui'
import type { ChartMap } from './chartView'
import { boxOf, firstFitting, fitting, type Box, type Label } from './labels'

/** The approach chart of the airfield, under the circuit and the aircraft. All of it is drawn from the data. */
const props = defineProps<{
  /** Only the zone and the reporting points, with no way and no runway that they serve. */
  bare?: boolean
  scenario: Scenario
  chart: ApproachChart
  view: ChartMap
  size: { width: number; height: number }
  /** The part of a line on screen, as an SVG path. `dash`: the length of its pattern. */
  line: (points: Point[], dash?: number) => string
  outline: (points: Point[], dash?: number) => string
  toPoint: (place: [number, number]) => Point
  /** Where the chart already has something written. */
  taken: Box[]
}>()
const { map, interpolate } = props.scenario
const entries = computed(() => (props.bare ? [] : props.chart.entries))
const exits = computed(() => (props.bare ? [] : props.chart.exits))
const initials = computed(() => (props.bare ? [] : props.chart.initials))
const toPoints = (line: [number, number][]) => line.map(props.toPoint)
const roads = (map.roads ?? []).map(toPoints)
const powerLines = (map.powerLines ?? []).map(toPoints)
const towns = (map.towns ?? []).map((x) => ({ ...x, ...props.toPoint([x.lat, x.lon]) }))
const summits = (map.summits ?? []).map((x) => ({ ...x, ...props.toPoint([x.lat, x.lon]) }))

/** Seen from far away, the names of the small things would hide the rest. In pixels for one nautical mile. */
const DETAIL = { courses: 26, summits: 32, villages: 55 }
const zoom = computed(() => props.view.scale * NM_TO_M)
const at = (p: Point, down = 0) => {
  const { x, y } = props.view.px(p)
  return { x, y: y + down }
}
const shownTowns = computed(() => towns.filter((x) => !x.small || zoom.value >= DETAIL.villages))
const shownSummits = computed(() => (zoom.value >= DETAIL.summits ? summits : []))

/** Along the sides of the zone, inside: the first one with enough room is taken. */
const zoneNames = computed((): Label[] => {
  const corners = props.chart.zone.map((p) => props.view.px(p))
  const middle = { x: corners.reduce((sum, p) => sum + p.x, 0) / corners.length, y: corners.reduce((sum, p) => sum + p.y, 0) / corners.length }
  return corners
    .map((a, i) => ({ x: (a.x + corners.at(i - 1)!.x) / 2, y: (a.y + corners.at(i - 1)!.y) / 2 }))
    .sort((a, b) => a.y - b.y)
    .map(({ x, y }) => ({ text: interpolate(ui.zone), x: x + Math.sign(middle.x - x) * 8, y: y + Math.sign(middle.y - y) * 20, kind: 'zone' }))
})

const labels = computed(() => {
  const { chart } = props
  const points: Label[] = []
  for (const p of chart.points) {
    const { x, y } = at(p)
    // Under the point, or above it, or beside it: the pilot has to find the one that the tower names.
    // On a small chart, the name on the radio alone.
    const places = [...(p.said === p.name ? [] : [`${p.said} (${p.name})`]), p.said].flatMap((text) => {
      const beside = boxOf({ text, x, y }).width / 2 + 10
      return [[x, y + 16], [x, y - 16], [x + beside, y], [x - beside, y]].map(([x, y]): Label => ({ text, x: x!, y: y!, kind: 'zone' }))
    })
    const place = firstFitting(places, points, props.size, props.taken)
    if (place) points.push(place)
  }
  const zone = firstFitting(zoneNames.value, points, props.size, props.taken)
  const marks: Label[] = []
  const middleX = initials.value.reduce((sum, p) => sum + at(p).x, 0) / initials.value.length
  // Always in the same order: the one in use must not have the best place.
  for (const p of initials.value.toSorted((a, b) => a.name.localeCompare(b.name))) {
    const { x, y } = at(p)
    // Seen from far away, the number of the runway is close: further out, beside or above.
    const side = Math.sign(x - middleX)
    const places = [[x, y + 15], [x + side * 26, y + 15], [x + side * 42, y], [x + side * 26, y - 15]].map(([x, y]): Label => ({ text: p.name, x: x!, y: y!, px: 11, kind: 'zone' }))
    const place = firstFitting(places, [...points, ...(zone ? [zone] : []), ...marks], props.size, props.taken)
    if (place) marks.push(place)
  }
  const courses = [...entries.value.map((x) => ({ ...x, kind: 'zone' })), ...exits.value.map((x) => ({ ...x, kind: 'exit' }))]
  const names = (small: boolean) =>
    shownTowns.value.filter((p) => Boolean(p.small) === small).map((p): Label => ({ text: p.name, ...at(p, -10), px: small ? 10 : 12, kind: 'town' }))
  return fitting<Label>(
    [
      ...points,
      ...(zone ? [zone] : []),
      ...marks,
      ...names(false),
      ...(zoom.value >= DETAIL.courses
        ? [
            ...courses.map((x) => ({ text: `${String(x.courseDeg).padStart(3, '0')}°`, ...at(x.at), px: 11, kind: x.kind })),
            ...chart.points.filter((p) => !props.bare && p.runways.length).map((p) => ({ text: format(ui.vac.entry, { runways: p.runways.join(', ') }), ...at(p, 33), px: 11, kind: 'zone' })),
          ]
        : []),
      ...names(true),
      ...shownSummits.value.map((p) => ({ text: format(ui.vac.summit, { ft: p.ft }), ...at(p, 10), px: 10, kind: 'town' })),
    ],
    props.size,
    props.taken,
  )
})
</script>

<template>
  <g stroke-linejoin="round">
    <path v-for="(x, i) in roads" :key="`r${i}`" :d="line(x)" class="fill-none stroke-road" stroke-width="2" />
    <path v-for="(x, i) in powerLines" :key="`p${i}`" :d="line(x, 18)" class="fill-none stroke-bad" stroke-width="1" stroke-opacity="0.55" stroke-dasharray="10 3 2 3" />
    <rect v-for="(p, i) in shownTowns" :key="`t${i}`" :x="at(p).x - 3" :y="at(p).y - 3" width="6" height="6" class="fill-town stroke-ink-soft" />
    <path v-for="(p, i) in shownSummits" :key="`s${i}`" :transform="`translate(${at(p).x} ${at(p).y})`" d="M0 -4 L4 3 L-4 3 Z" class="fill-ink-soft" />

    <path v-for="(x, i) in exits" :key="`x${i}`" :d="line(x.points, 13)" class="fill-none stroke-exit" stroke-width="2" stroke-dasharray="8 5" />
    <path v-for="(x, i) in entries" :key="`e${i}`" :d="line(x.points)" class="fill-none stroke-zone" stroke-width="1.5" />
    <path :d="outline(chart.zone)" class="fill-none stroke-zone" stroke-width="8" stroke-opacity="0.2" />
    <path :d="outline(chart.zone)" class="fill-none stroke-zone" stroke-width="2" />
    <path
      v-for="p in [...chart.points, ...initials]" :key="p.name" :transform="`translate(${at(p).x} ${at(p).y})`"
      d="M0 -8 L7 5 L-7 5 Z" class="fill-zone stroke-white" stroke-width="1"
    />
    <text v-for="(x, i) in labels" :key="`${x.text}${i}`" :x="x.x" :y="x.y" dy="0.35em" class="chart-text" :class="x.kind" :style="{ fontSize: `${x.px ?? 13}px` }">{{ x.text }}</text>
  </g>
</template>

<style scoped>
.chart-text {
  stroke: rgb(255 255 255 / 0.85);
  stroke-width: 3px;
  paint-order: stroke;
  text-anchor: middle;
}
.zone { fill: var(--color-zone); }
.exit { fill: var(--color-exit); }
.town { fill: var(--color-ink-soft); }
</style>
