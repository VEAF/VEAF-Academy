<script setup lang="ts">
import { computed } from 'vue'
import type { FlightState } from '../sim/flight'
import { clamp, fromAxis, project, type Point } from '../sim/geo'
import { places, type Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import type { OtherNow } from '../exercise/traffic'
import { format, ui } from '../ui'
import { useSize } from './useSize'

const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  trail: TrailPoint[]
  /** Trail points from this one on belong to a mistake. */
  mistakeFrom?: number
  /** The corners of the circuit, a rectangle: a picture, not a path to follow. */
  circuit: Point[]
  showCircuit: boolean
  others: OtherNow[]
  /** The pilot is, or has been, above the airfield. */
  windsock: boolean
  /** On the way out of the control zone. */
  leaving: boolean
}>()

const PLANE = 'M0 -15 L2.5 -9 L2.5 -4 L16 0 L16 4 L2.5 3 L2 10 L6 13 L6 15 L-6 15 L-6 13 L-2 10 L-2.5 3 L-16 4 L-16 0 L-2.5 -4 L-2.5 -9 Z'

const { element, size } = useSize()
const s = props.scenario
const runway = s.world.runway

const bounds = (points: Point[]) => ({
  minX: Math.min(...points.map((p) => p.x)),
  maxX: Math.max(...points.map((p) => p.x)),
  minY: Math.min(...points.map((p) => p.y)),
  maxY: Math.max(...points.map((p) => p.y)),
})
const usualCircuit = bounds(props.circuit)

/** The airfield, for an exercise that taxis: its taxiway, with the way to the runway and to the parking. */
const field = (() => {
  if (!s.exercise.ground) return undefined
  const { at, exits, holdingPoint, holdingTurn, otherTurn, otherEnd, parking, parkingTurn } = places(s)
  const { taxiwayM } = s.exercise.ground.value
  const lines = [[holdingPoint, holdingTurn, otherTurn, otherEnd], [parkingTurn, parking], ...exits.map((x) => [at(x, 0), at(x, taxiwayM)])]
  return { lines, parking, bounds: bounds([runway, fromAxis(runway, s.runwayLengthM, 0), parking]) }
})()
/** Faster than that, the aircraft is taking off or landing: the whole circuit is worth more. */
const TAXIING_KT = 40
/** The circuit is not drawn on the ground: it does not fit on the airfield. */
const onField = computed(() => field && props.flight.onGround && props.flight.speedKt < TAXIING_KT)

const zone = s.zone?.corners
/** The control zone and its reporting points: only an exercise that leaves the circuit needs them. */
const around = s.exercise.arrival && zone && bounds([...zone, ...s.reportingPoints])
/** The chart opens onto them little by little, while the aircraft climbs to leave, or moves away from the circuit. From 0 to 1. */
const opening = computed(() => {
  if (!around) return 0
  const { x, y, altitudeFt } = props.flight
  const climbed = props.leaving ? (altitudeFt - s.patternAltitudeFt) / 300 + 1 : 0
  const away = Math.max(usualCircuit.minX - x, x - usualCircuit.maxX, usualCircuit.minY - y, y - usualCircuit.maxY)
  return clamp(Math.max(climbed, (away - 500) / 1500), 0, 1)
})
const towards = (from: number, to: number) => from + (to - from) * opening.value

/** Metres to pixels. Zooms out when a mistake takes the aircraft off the chart. */
const view = computed(() => {
  const plane = props.flight
  // Room for the names of the reporting points too.
  const room = towards(onField.value ? 100 : 500, 1800)
  const near = onField.value ? field!.bounds : usualCircuit
  const wide = around ?? near
  const usual = {
    minX: towards(near.minX, Math.min(near.minX, wide.minX)),
    maxX: towards(near.maxX, Math.max(near.maxX, wide.maxX)),
    minY: towards(near.minY, Math.min(near.minY, wide.minY)),
    maxY: towards(near.maxY, Math.max(near.maxY, wide.maxY)),
  }
  // On a narrow chart, the wind label would cover the circuit.
  const top = size.width < 480 ? 40 : 0
  const b = {
    minX: Math.min(usual.minX, plane.x) - room,
    maxX: Math.max(usual.maxX, plane.x) + room,
    minY: Math.min(usual.minY, plane.y) - room,
    maxY: Math.max(usual.maxY, plane.y) + room,
  }
  // On the airfield, both ends are close to the edges: leave room for their numbers. In the air, for an aircraft.
  const width = size.width - (onField.value ? 60 : 30)
  const height = size.height - top - (onField.value ? 0 : 30)
  const scale = Math.min(width / (b.maxX - b.minX), height / (b.maxY - b.minY))
  const x0 = size.width / 2 - ((b.minX + b.maxX) / 2) * scale
  const y0 = (size.height + top) / 2 + ((b.minY + b.maxY) / 2) * scale
  return { scale, px: (p: Point) => ({ x: x0 + p.x * scale, y: y0 - p.y * scale }) }
})

const path = (points: Point[]) =>
  points
    .map((p, i) => {
      const { x, y } = view.value.px(p)
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join('')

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
  const far = 60_000
  return [
    ...coast,
    fromAxis({ ...last, deg }, far, 0),
    fromAxis({ ...last, deg }, far, -far),
    fromAxis({ ...first, deg }, -far, -far),
    fromAxis({ ...first, deg }, -far, 0),
  ]
})()

const strip = computed(() => {
  const start = view.value.px(runway)
  const end = view.value.px(fromAxis(runway, s.runwayLengthM, 0))
  const width = Math.max(s.airfield.runway.value.widthM * view.value.scale, 9)
  // Each number is written before its threshold, at the same distance whatever the scale.
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const away = { x: ((end.x - start.x) / length) * 22, y: ((end.y - start.y) / length) * 22 }
  const names = [
    { name: s.runway, x: start.x - away.x, y: start.y - away.y },
    { name: s.otherRunway, x: end.x + away.x, y: end.y + away.y },
  ]
  return { start, end, width, names }
})

/** Written inside the zone, along the side in sight that is the farthest above or below the circuit. */
const zoneName = computed(() => {
  if (!zone) return undefined
  const centre = (points: Point[]) => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length })
  const circuit = centre(props.circuit)
  const middle = view.value.px(centre(zone))
  return zone
    .map((corner, i) => centre([corner, zone.at(i - 1)!]))
    .sort((a, b) => Math.abs(b.y - circuit.y) - Math.abs(a.y - circuit.y))
    .map(view.value.px)
    .map(({ x, y }) => ({ x: x + Math.sign(middle.x - x) * 8, y: y + Math.sign(middle.y - y) * 20 }))
    .find(({ x, y }) => x > 110 && x < size.width - 110 && y > 15 && y < size.height - 15)
})

/** On a smaller circuit, seen from far away, the names would cover each other. */
const LABELS_PX = 100
const labels = computed(() => {
  const [climbEnd, crosswindEnd, downwindEnd, baseEnd] = props.circuit as [Point, Point, Point, Point]
  const at = (name: keyof typeof ui.legs, from: Point, to: Point) => {
    const text = ui.legs[name]
    const { x, y } = view.value.px({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })
    // Kept inside the chart: about 7 px per letter, centred on x.
    const half = text.length * 3.5 + 6
    return { name, text, x: clamp(x, half, size.width - half), y }
  }
  return [
    at('crosswind', climbEnd, crosswindEnd),
    at('downwind', crosswindEnd, downwindEnd),
    at('base', downwindEnd, baseEnd),
    at('final', baseEnd, runway),
  ]
})

const plane = computed(() => view.value.px(props.flight))
const flown = computed(() => (props.mistakeFrom === undefined ? props.trail : props.trail.slice(0, props.mistakeFrom)))
const mistaken = computed(() =>
  props.mistakeFrom === undefined ? [] : [...props.trail.slice(Math.max(props.mistakeFrom - 1, 0)), props.flight],
)
/** The scale: a mile would not fit on the airfield. */
const ruler = computed(() => (onField.value ? { m: 500, text: '500 m' } : { m: 1852, text: '1 NM' }))
</script>

<template>
  <div ref="element" class="relative h-full w-full overflow-hidden" :class="land.length ? 'bg-sea' : 'bg-land'">
    <svg v-if="size.width" :width="size.width" :height="size.height" role="img" :aria-label="ui.chart" class="absolute inset-0">
      <path :d="path(land)" class="fill-land stroke-[#6d9db8]" stroke-width="1.5" />
      <path v-for="(river, i) in rivers" :key="i" :d="path(river)" class="fill-none stroke-sea" stroke-width="7" stroke-linejoin="round" />

      <g v-if="zone && opening" :opacity="opening">
        <path :d="`${path(zone)}Z`" class="fill-none stroke-zone" stroke-width="8" stroke-opacity="0.2" />
        <path :d="`${path(zone)}Z`" class="fill-none stroke-zone" stroke-width="2" />
        <g v-for="p in s.reportingPoints" :key="p.name" :transform="`translate(${view.px(p).x} ${view.px(p).y})`">
          <path d="M0 -8 L7 5 L-7 5 Z" class="fill-zone stroke-white" stroke-width="1" />
          <text y="20" class="chart-text zone-text">{{ p.name }}</text>
        </g>
        <text v-if="zoneName" :x="zoneName.x" :y="zoneName.y" dy="0.35em" class="chart-text zone-text">{{ s.interpolate(ui.zone) }}</text>
      </g>

      <path
        v-if="showCircuit && !onField" :d="`${path(circuit)}Z`" class="fill-none stroke-ink-soft"
        stroke-width="1.5" stroke-dasharray="7 6"
      />

      <template v-if="field && onField">
        <path
          v-for="(line, i) in field.lines" :key="i" :d="path(line)" class="fill-none stroke-[#9aa19d]"
          :stroke-width="Math.max(25 * view.scale, 4)" stroke-linejoin="round"
        />
        <text :x="view.px(field.parking).x" :y="view.px(field.parking).y + 30" class="chart-text">{{ ui.parking }}</text>
      </template>
      <line
        :x1="strip.start.x" :y1="strip.start.y" :x2="strip.end.x" :y2="strip.end.y"
        class="stroke-tarmac" :stroke-width="strip.width"
      />
      <line
        :x1="strip.start.x" :y1="strip.start.y" :x2="strip.end.x" :y2="strip.end.y"
        class="stroke-white" stroke-width="1.2" stroke-dasharray="8 6"
      />

      <path :d="path([...flown, ...(mistakeFrom === undefined ? [flight] : [])])" class="fill-none stroke-magenta" stroke-width="3" stroke-linejoin="round" />
      <path v-if="mistaken.length" :d="path(mistaken)" class="fill-none stroke-bad" stroke-width="3" stroke-dasharray="3 4" />

      <text v-for="end in strip.names" :key="end.name" :x="end.x" :y="end.y" class="chart-text font-bold" dy="0.35em">{{ end.name }}</text>
      <template v-if="showCircuit && !onField && s.spacingM * view.scale > LABELS_PX">
        <text v-for="l in labels" :key="l.name" :x="l.x" :y="l.y" dy="0.35em" class="chart-text">{{ l.text }}</text>
      </template>

      <g v-for="{ callsign, flight: o } in others" :key="callsign" :transform="`translate(${view.px(o).x} ${view.px(o).y})`">
        <path :d="PLANE" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round" :transform="`rotate(${o.headingDeg}) scale(0.8)`" />
        <text y="26" class="chart-text">{{ callsign }}</text>
      </g>
      <g :transform="`translate(${plane.x} ${plane.y}) rotate(${flight.headingDeg})`">
        <path :d="PLANE" class="fill-ink stroke-white" stroke-width="1.5" stroke-linejoin="round" />
      </g>
    </svg>

    <!-- When the pilot has to read the weather, the chart does not do it for them. -->
    <div v-if="!s.conditions || windsock" class="absolute left-3 top-3 flex items-center gap-2 rounded bg-white/85 px-2 py-1 text-sm">
      <svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true">
        <path
          d="M0 -9 V9 M-4 4 L0 9 L4 4" class="fill-none stroke-ink" stroke-width="2"
          :transform="`rotate(${s.world.wind.fromDeg})`"
        />
      </svg>
      {{ s.conditions ? ui.windsock : format(ui.wind, { deg: String(s.wind.fromDeg).padStart(3, '0'), kt: s.wind.kt }) }}
    </div>
    <div class="absolute bottom-3 left-3 rounded bg-white/85 px-2 py-1 text-xs">
      <div class="mb-0.5 border-x-2 border-b-2 border-ink" :style="{ width: `${ruler.m * view.scale}px`, height: '5px' }"></div>
      {{ ruler.text }}
    </div>
    <div class="absolute right-3 top-3 grid place-items-center rounded bg-white/85 px-2 py-1 text-xs" :title="ui.north">
      <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true"><path d="M7 1 L12 18 L7 14 L2 18 Z" class="fill-ink" /></svg>
      N
    </div>
    <a
      :href="s.map.url" target="_blank" rel="noopener"
      class="absolute bottom-0 right-0 bg-white/85 px-1.5 text-[11px] text-ink-soft"
    >© OpenStreetMap</a>
  </div>
</template>

<style scoped>
.chart-text {
  fill: var(--color-ink);
  stroke: rgb(255 255 255 / 0.9);
  stroke-width: 4px;
  paint-order: stroke;
  text-anchor: middle;
  font-size: 13px;
}
.zone-text { fill: var(--color-zone); }
</style>
