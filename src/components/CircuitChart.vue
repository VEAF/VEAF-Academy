<script setup lang="ts">
import { computed } from 'vue'
import type { FlightState } from '../sim/flight'
import { clamp, fromAxis, project, type Point } from '../sim/geo'
import { places, type Scenario } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import type { OtherNow } from '../exercise/traffic'
import { format, ui } from '../ui'
import ApproachLayer from './ApproachLayer.vue'
import { boxOf, type Box } from './labels'
import { framing, toPx, type View } from './chartView'
import { useChartView } from './useChartView'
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
  /** `close`: beside the pilot, without its name. */
  others: (OtherNow & { close?: boolean })[]
  /** The pilot is, or has been, above the airfield. */
  windsock: boolean
  /** The approach chart is shown. */
  approach: boolean
  /** The flight is on its way in or out: it needs the whole approach chart. */
  wide: boolean
}>()

/** Seen from above, nose up, and its two blades. */
const HELICOPTER = 'M0 -10 C5 -10 5 -3 4 1 L1.5 5 L1.5 15 L5 15 L5 17 L-5 17 L-5 15 L-1.5 15 L-1.5 5 L-4 1 C-5 -3 -5 -10 0 -10 Z'
const BLADES = 'M-12 -15 L12 9 M12 -15 L-12 9'
const PLANE = 'M0 -15 L2.5 -9 L2.5 -4 L16 0 L16 4 L2.5 3 L2 10 L6 13 L6 15 L-6 15 L-6 13 L-2 10 L-2.5 3 L-16 4 L-16 0 L-2.5 -4 L-2.5 -9 Z'

const { element, size } = useSize()
const s = props.scenario
const runway = s.world.runway

/** The airfield, for an exercise that taxis: its taxiway, with the way to the runway and to the parking. */
const field = (() => {
  if (!s.exercise.ground) return undefined
  const { at, exits, holdingPoint, holdingTurn, otherTurn, otherEnd, parking, parkingTurn } = places(s)
  const { taxiwayM } = s.exercise.ground.value
  const lines = [[holdingPoint, holdingTurn, otherTurn, otherEnd], [parkingTurn, parking], ...exits.map((x) => [at(x, 0), at(x, taxiwayM)])]
  return { lines, parking }
})()
/** Faster than that, the aircraft is taking off or landing. */
const TAXIING_KT = 40
/** Before the take-off, the circuit would tell which runway is in use. */
const taxiing = computed(() => field && props.flight.onGround && props.flight.speedKt < TAXIING_KT)

/** What serves the flight at one moment: the circuit, or all the approach chart, with the aircraft. */
function framed(plane: Point, wide: boolean): View {
  const chart = wide && s.chart
  // More room around the reporting points, for their names. On a narrow chart, the wind label would cover the circuit.
  return framing([...(chart ? [...chart.zone, ...chart.points] : props.circuit), plane], size, chart ? 1800 : 500, size.width < 480 ? 40 : 0)
}
/** The first view depends on the beginning of the flight. After that, only the pilot moves the chart. */
const begins = { plane: props.flight, wide: props.wide }
const { view: shown, onDown, onMove, onUp, onWheel, zoomIn, zoomOut, show } = useChartView(size, () => framed(begins.plane, begins.wide))
const overview = () => show(framed(props.flight, props.wide))

/** Metres to pixels. */
const view = computed(() => {
  const now = shown.value
  return { scale: now.scale, px: (p: Point) => toPx(now, size, p) }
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

/** On a smaller circuit, seen from far away, the names would cover each other. */
const LABELS_PX = 100
const showsLegs = computed(() => props.showCircuit && !taxiing.value && s.spacingM * view.value.scale > LABELS_PX)
const labels = computed(() => {
  const [climbEnd, crosswindEnd, downwindEnd, baseEnd] = props.circuit as [Point, Point, Point, Point]
  const at = (name: keyof typeof ui.legs, from: Point, to: Point) => {
    const text = ui.legs[name]
    const { x, y } = view.value.px({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })
    // Kept inside the chart, as long as its leg is there: about 7 px per letter, centred on x.
    const half = text.length * 3.5 + 6
    return { name, text, x: x < 0 || x > size.width ? x : clamp(x, half, size.width - half), y }
  }
  return [
    at('crosswind', climbEnd, crosswindEnd),
    at('downwind', crosswindEnd, downwindEnd),
    at('base', downwindEnd, baseEnd),
    at('final', baseEnd, runway),
  ]
})

/** What is written over the approach chart: the runway, the circuit, and the boxes in the corners. */
const taken = computed((): Box[] => [
  ...strip.value.names.map((x) => boxOf({ ...x, text: x.name })),
  ...(showsLegs.value ? labels.value.map(boxOf) : []),
  { x: 0, y: 0, width: 150, height: 44 },
  { x: size.width - 52, y: 0, width: 52, height: 180 },
  { x: 0, y: size.height - 50, width: 64, height: 50 },
  { x: size.width - 115, y: size.height - 20, width: 115, height: 20 },
])

const plane = computed(() => view.value.px(props.flight))
const flown = computed(() => (props.mistakeFrom === undefined ? props.trail : props.trail.slice(0, props.mistakeFrom)))
const mistaken = computed(() =>
  props.mistakeFrom === undefined ? [] : [...props.trail.slice(Math.max(props.mistakeFrom - 1, 0)), props.flight],
)
/** The longest of these lengths that stays short on screen. */
const RULERS = [{ m: 100, text: '100 m' }, { m: 500, text: '500 m' }, { m: 1852, text: '1 NM' }, { m: 5 * 1852, text: '5 NM' }, { m: 10 * 1852, text: '10 NM' }]
const ruler = computed(() => RULERS.findLast((x) => x.m * view.value.scale <= 90) ?? RULERS[0]!)
/** The taxiways are drawn once they are apart from the runway. */
const TAXIWAYS_SCALE = 0.05
</script>

<template>
  <div ref="element" class="relative h-full w-full overflow-hidden" :class="land.length ? 'bg-sea' : 'bg-land'">
    <svg
      v-if="size.width" :width="size.width" :height="size.height" role="img" :aria-label="ui.chart"
      class="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing"
      @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @wheel.prevent="onWheel"
    >
      <path :d="path(land)" class="fill-land stroke-[#6d9db8]" stroke-width="1.5" />
      <path v-for="(river, i) in rivers" :key="i" :d="path(river)" class="fill-none stroke-sea" stroke-width="7" stroke-linejoin="round" />

      <ApproachLayer
        v-if="s.chart && approach" :scenario="s" :chart="s.chart" :view="view" :size="size" :path="path"
        :to-point="(place) => toPoints([place])[0]!" :taken="taken"
      />

      <path
        v-if="showCircuit && !taxiing" :d="`${path(circuit)}Z`" class="fill-none stroke-ink-soft"
        stroke-width="1.5" stroke-dasharray="7 6"
      />

      <template v-if="field && view.scale > TAXIWAYS_SCALE">
        <path
          v-for="(line, i) in field.lines" :key="i" :d="path(line)" class="fill-none stroke-[#9aa19d]"
          :stroke-width="Math.max(25 * view.scale, 4)" stroke-linejoin="round"
        />
        <text v-if="view.scale > 3 * TAXIWAYS_SCALE" :x="view.px(field.parking).x" :y="view.px(field.parking).y + 30" class="chart-text">{{ ui.parking }}</text>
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
      <template v-if="showsLegs">
        <text v-for="l in labels" :key="l.name" :x="l.x" :y="l.y" dy="0.35em" class="chart-text">{{ l.text }}</text>
      </template>

      <g v-for="{ callsign, flight: o, helicopter, close } in others" :key="callsign" :transform="`translate(${view.px(o).x} ${view.px(o).y})`">
        <g :transform="`rotate(${o.headingDeg}) scale(0.8)`" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round">
          <path :d="helicopter ? HELICOPTER : PLANE" />
          <path v-if="helicopter" :d="BLADES" />
        </g>
        <text v-if="!close" y="26" class="chart-text">{{ callsign }}</text>
      </g>
      <g :transform="`translate(${plane.x} ${plane.y}) rotate(${flight.headingDeg})`">
        <path :d="PLANE" class="fill-ink stroke-white" stroke-width="1.5" stroke-linejoin="round" />
      </g>
    </svg>

    <!-- When the pilot has to read the weather, the chart does not do it for them. -->
    <div v-if="!s.conditions || windsock" class="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded bg-white/85 px-2 py-1 text-sm">
      <svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true">
        <path
          d="M0 -9 V9 M-4 4 L0 9 L4 4" class="fill-none stroke-ink" stroke-width="2"
          :transform="`rotate(${s.world.wind.fromDeg})`"
        />
      </svg>
      {{ s.conditions ? ui.windsock : format(ui.wind, { deg: String(s.wind.fromDeg).padStart(3, '0'), kt: s.wind.kt }) }}
    </div>
    <div class="pointer-events-none absolute bottom-3 left-3 rounded bg-white/85 px-2 py-1 text-xs">
      <div class="mb-0.5 border-x-2 border-b-2 border-ink" :style="{ width: `${ruler.m * view.scale}px`, height: '5px' }"></div>
      {{ ruler.text }}
    </div>
    <div class="pointer-events-none absolute right-3 top-3 grid place-items-center rounded bg-white/85 px-2 py-1 text-xs" :title="ui.north">
      <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true"><path d="M7 1 L12 18 L7 14 L2 18 Z" class="fill-ink" /></svg>
      N
    </div>
    <div class="absolute right-3 top-16 grid rounded border border-line bg-white/85">
      <button type="button" class="view-button" :title="ui.view.in" :aria-label="ui.view.in" @click="zoomIn">+</button>
      <button type="button" class="view-button border-y border-line" :title="ui.view.out" :aria-label="ui.view.out" @click="zoomOut">−</button>
      <button type="button" class="view-button" :title="ui.view.whole" :aria-label="ui.view.whole" @click="overview">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 5 V1 H5 M11 1 H15 V5 M15 11 V15 H11 M5 15 H1 V11" class="fill-none stroke-ink" stroke-width="1.8" /></svg>
      </button>
    </div>
    <a
      :href="s.map.url" target="_blank" rel="noopener"
      class="absolute bottom-0 right-0 bg-white/85 px-1.5 text-[11px] text-ink-soft"
    >© OpenStreetMap</a>
  </div>
</template>

<style scoped>
.view-button {
  display: grid;
  width: 2.25rem;
  height: 2.25rem;
  place-items: center;
  font-size: 1.25rem;
  line-height: 1;
}
.view-button:hover { background: white; }
.chart-text {
  fill: var(--color-ink);
  stroke: rgb(255 255 255 / 0.9);
  stroke-width: 4px;
  paint-order: stroke;
  text-anchor: middle;
  font-size: 13px;
}
</style>
