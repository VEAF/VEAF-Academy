<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { heightFt, type FlightState, type Orders } from '../sim/flight'
import { clamp, fromAxis, NM_TO_M, onAxis, type Point } from '../sim/geo'
import { neutralCorners } from '../exercise/reference'
import { paintedName, type Scenario, type Strip } from '../exercise/scenario'
import type { TrailPoint } from '../exercise/session'
import type { OtherNow } from '../exercise/traffic'
import { format, ui } from '../ui'
import ChartBackground from './ChartBackground.vue'
import { closeSize, closeView, cornerBox, cornerFor, entersBreak, needsCloseView, showsMore, type Corner } from './closeView'
import CloseView from './CloseView.vue'
import { boxOf, type Box } from './labels'
import { angleOf, BLADES, HELICOPTER, PLANE, stripsOf, WINDSOCK, WINDSOCK_PX, windsockAt } from './shapes'
import { framing, toPx, type ChartMap, type View } from './chartView'
import { linePath } from './clip'
import { useChartView } from './useChartView'
import { useSize } from './useSize'
import { useSmooth, type Moving } from './useSmooth'
import { useStored } from './useStored'

const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  /** Trail points from this one on belong to a mistake. */
  mistakeFrom?: number
  /** What a lesson points at: see `markedAt`. */
  marked?: Point[]
  /** The corners around the circuit: a picture, not a path to follow. */
  circuit: Point[]
  showCircuit: boolean
  /** The pilot has to find the runway in use: nothing on the chart tells it. */
  hidesRunway?: boolean
  /** The pilot may see the weather. When they read it in a message, the chart does not write it. */
  weather: boolean
  /** `label`: written instead of the callsign. `n`: a wingman, by its number. `pair`: see `closeView.ts`. */
  others: (OtherNow & { label?: string; n?: number; pair?: boolean })[]
  /** The pilot is, or has been, above the airfield. */
  windsock: boolean
  /** A lesson points at the windsock. */
  windsockMarked?: boolean
  /** The pilot has only listened: neither their aircraft, nor the close view around it. */
  nobody?: boolean
  /** Nothing on the chart catches the eye. */
  exam?: boolean
  /** The approach chart is shown. */
  approach: boolean
  /** The flight is on its way in or out: it needs the whole approach chart. */
  wide: boolean
  /** The seconds of flight that have gone by since the last step of the simulation. */
  owed: () => number
  /** The size of what is in the corner at the bottom left, over the chart. */
  notes?: { width: number; height: number }
}>()

const { element, size } = useSize()
const s = props.scenario
const runway = s.world.runway

/** Instead of the circuit, while its length and the names of its legs would tell the runway in use. */
const neutralOne = neutralCorners(s)
const neutral = computed(() => (props.hidesRunway ? neutralOne : undefined))

/**
 * What the first view shows. Where each runway has it on its own side, both of them until the runway in use is known: with only one
 * in the middle of the chart, its place would tell the runway in use before the tower does.
 */
function circuits(): Point[] {
  const { circuits: sides } = s.airfield
  if (neutral.value) return neutral.value
  if (!props.hidesRunway || sides[s.runway]!.value.side !== sides[s.otherRunway]!.value.side) return props.circuit
  // The circuit of the other end is the same one, turned around the middle of the runway.
  return [...props.circuit, ...props.circuit.map((p) => onAxis(runway, p)).map(({ along, right }) => fromAxis(runway, s.runwayLengthM - along, -right))]
}

/** What serves the flight at one moment: the circuit, or all the approach chart, with the aircraft. */
function framed(plane: Point, wide: boolean): View {
  const chart = wide && s.chart
  // More room around the reporting points, for their names. On a narrow chart, the wind label would cover the circuit, and the ruler a reporting point.
  return framing([...(chart ? [...chart.zone, ...chart.points, ...chart.initials] : circuits()), plane], size, chart ? 1800 : 500, size.width < 480 ? 40 : 0, chart && size.width < 480 ? 50 : 0)
}
/** The first view depends on the beginning of the flight. After that, only the pilot moves the chart. */
const begins = { plane: props.flight, wide: props.wide }
const { view: shown, onDown, onMove, onUp, onWheel, zoomIn, zoomOut, show } = useChartView(size, () => framed(begins.plane, begins.wide))
const overview = () => show(framed(props.flight, props.wide))

/** Metres to pixels. */
const view = computed((): ChartMap => {
  const now = shown.value
  return { scale: now.scale, px: (p: Point) => toPx(now, size, p) }
})

/** From the end of the runway to its name, and to the side of it, in pixels. */
const [AWAY, NAME_ASIDE] = [22, 14]
function stripPx({ world, runwayLengthM, runway: name, otherRunway }: Strip) {
  const start = view.value.px(world.runway)
  const end = view.value.px(fromAxis(world.runway, runwayLengthM, 0))
  const width = Math.max(s.airfield.runway.value.widthM * view.value.scale, 9)
  // Each number is written before its threshold, at the same distance whatever the scale.
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const away = { x: ((end.x - start.x) / length) * AWAY, y: ((end.y - start.y) / length) * AWAY }
  // Of two runways side by side, each name goes a little to its own side: from far, they would be one over the other.
  const beside = [s, s.parallel].find((x) => x && x.runway !== name)
  const outside = beside && s.parallel ? Math.sign(onAxis(beside.world.runway, world.runway).right) * NAME_ASIDE : 0
  const aside = { x: (-away.y / AWAY) * outside, y: (away.x / AWAY) * outside }
  const names = [
    { name: paintedName(name), x: start.x - away.x + aside.x, y: start.y - away.y + aside.y },
    { name: paintedName(otherRunway), x: end.x + away.x + aside.x, y: end.y + away.y + aside.y },
    // Always in the same order: the one in use must not come first in the page.
  ].toSorted((a, b) => a.name.localeCompare(b.name))
  return { start, end, width, names }
}
const strip = computed(() => stripPx(s))
const strips = computed(() => stripsOf(s).map(stripPx))

/** On a smaller circuit, seen from far away, the names would cover each other. */
const LABELS_PX = 100
const showsLegs = computed(() => props.showCircuit && !neutral.value && !s.instruments && s.spacingM * view.value.scale > LABELS_PX)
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

/** When the pilot has to read the weather, the chart does not do it for them: it only draws the windsock, once they can see it. */
const sock = computed(() => {
  if (!s.conditions || !props.windsock) return undefined
  const { runway: along, side } = s.airfield.windsock.value
  return windsockAt(strip.value, (side === 'right') === (along === s.runway), s.world.wind.fromDeg)
})
/** A circle around it for a few seconds, when it appears. */
const CATCHES_MS = 6000
const catches = ref(false)
let calms: number | undefined
watch(() => props.windsock, (seen) => {
  clearTimeout(calms)
  catches.value = seen && !props.exam
  if (catches.value) calms = window.setTimeout(() => (catches.value = false), CATCHES_MS)
})
onBeforeUnmount(() => clearTimeout(calms))

/** What is written over the approach chart: the runway, the circuit, and the boxes in the corners. */
const taken = computed((): Box[] => [
  ...strips.value.flatMap((x) => x.names).map((x) => boxOf({ ...x, text: x.name })),
  ...(showsLegs.value ? labels.value.map(boxOf) : []),
  ...(s.conditions ? [] : [{ x: 0, y: 0, width: 150, height: 44 }]),
  ...(sock.value ? [boxOf({ ...sock.value.name, text: ui.windsock }), { x: sock.value.x - WINDSOCK_PX, y: sock.value.y - WINDSOCK_PX, width: 2 * WINDSOCK_PX, height: 2 * WINDSOCK_PX }] : []),
  { x: size.width - 52, y: 0, width: 52, height: 180 },
  // The ruler, with its margins.
  { x: 0, y: size.height - 50, width: ruler.value.m * view.value.scale + 34, height: 50 },
  { x: size.width - 115, y: size.height - 20, width: 115, height: 20 },
])

/** Written each time the aircraft moves: apart, for the rest of the chart to stay as it is. */
const line = (points: Point[]) => linePath(points.map(view.value.px), size)
const pointed = computed(() => (props.marked ?? []).map(view.value.px))
const angle = computed(() => {
  const [a, b, c] = pointed.value
  return a && b && c && angleOf([a, b, c], 80)
})
/** In pieces: only the last one is drawn again when the trail grows. */
const PIECE = 40
const flown = computed(() => {
  const trail = props.mistakeFrom === undefined ? props.trail : props.trail.slice(0, props.mistakeFrom)
  return Array.from({ length: Math.ceil(trail.length / PIECE) }, (_, i) => line(trail.slice(Math.max(i * PIECE - 1, 0), (i + 1) * PIECE)))
})
const mistaken = computed(() => (props.mistakeFrom === undefined ? '' : line(props.trail.slice(Math.max(props.mistakeFrom - 1, 0)))))

// --- The aircraft: they move at each image, between two steps of the simulation --------------------
const PILOT = 'pilot'
const moving = computed((): Moving => ({ t: props.flight.t, poses: new Map([[PILOT, props.flight], ...props.others.map((x) => [`other ${x.callsign}`, x.flight] as const)]) }))
/** What moves on the page, by aircraft: its place, and its icon that turns. */
const drawn = new Map<string, HTMLElement | SVGElement>()
const icons = new Map<string, SVGElement>()
/** What each icon has: turning it to the same heading again would still cost. */
const turned = new WeakMap<Element, string>()
const keep = <T extends Element>(all: Map<string, T>, name: string) => (element: unknown) => void (element ? all.set(name, element as T) : all.delete(name))
/** From the last point of the trail to the nose of the aircraft. */
const tip = ref<HTMLElement>()
const { redraw } = useSmooth(() => moving.value, props.owed, (now) => {
  for (const [name, pose] of now) {
    const { x, y } = view.value.px(pose)
    drawn.get(name)?.style.setProperty('transform', `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`)
    const icon = icons.get(name)
    const heading = `rotate(${pose.headingDeg.toFixed(1)}deg)`
    if (!icon || turned.get(icon) === heading) continue
    turned.set(icon, heading)
    icon.style.setProperty('transform', heading)
  }
  const last = props.trail.at(-1)
  const pilot = now.get(PILOT)
  if (!tip.value || !last || !pilot) return
  const [from, to] = [view.value.px(last), view.value.px(pilot)]
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  tip.value.style.setProperty('transform', `translate(${from.x.toFixed(2)}px, ${from.y.toFixed(2)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scaleX(${Math.hypot(dx, dy).toFixed(2)})`)
})
watch([view, () => props.trail], redraw, { flush: 'post' })

// --- From close ------------------------------------------------------------------------------------
const closeChoice = useStored('close', ['on', 'off'])
const needsClose = computed(() => {
  const { flight, orders } = props
  if (props.nobody || !size.width || !needsCloseView(s, flight, orders, props.hidesRunway ?? false)) return false
  const close = closeView(s, { ...flight, height: heightFt(flight, s.world) }, [], closeSize(size), entersBreak(s, flight, orders))
  return showsMore(close, view.value, size, flight)
})
/** Hidden, only the button that opens it again is there. */
const BUTTON_PX = 36
const closeUp = computed(() => (closeChoice.value === 'on' ? closeSize(size) : { width: BUTTON_PX, height: BUTTON_PX }))
const corner = ref<Corner>('bottomRight')
const writesWind = computed(() => !s.conditions && props.weather)
const PLANE_PX = 26
watch([needsClose, closeUp, view, () => props.flight, sock, () => props.notes?.width, () => props.notes?.height], () => {
  if (!needsClose.value) return
  const { x, y } = view.value.px(props.flight)
  const wind = sock.value
  corner.value = cornerFor(corner.value, size, closeUp.value, [
    { x: x - PLANE_PX, y: y - PLANE_PX, width: 2 * PLANE_PX, height: 2 * PLANE_PX },
    ...(wind ? [{ x: wind.x - WINDSOCK_PX, y: wind.y - WINDSOCK_PX, width: 2 * WINDSOCK_PX, height: 2 * WINDSOCK_PX }] : []),
    ...(props.notes?.height ? [cornerBox('bottomLeft', size, props.notes, false)] : []),
  ], writesWind.value)
}, { immediate: true })
const closePlace = computed(() => {
  const { x, y } = cornerBox(corner.value, size, closeUp.value, writesWind.value)
  return { left: `${x}px`, top: `${y}px` }
})

/** The longest of these lengths that stays short on screen. */
/** In the air, always the unit of the pilot. The metres are for the taxiways only. */
const RULERS = [{ m: 100, text: '100 m' }, ...[0.1, 0.2, 0.5, 1, 2, 5, 10].map((nm) => ({ m: nm * NM_TO_M, text: `${String(nm).replace('.', ',')} NM` }))]
const ruler = computed(() => RULERS.findLast((x) => x.m * view.value.scale <= 90) ?? RULERS[0]!)
</script>

<template>
  <div ref="element" class="relative h-full w-full overflow-hidden">
    <template v-if="size.width">
      <ChartBackground
        :scenario="s" :view="view" :size="size" :circuit="showCircuit ? (neutral ?? circuit) : undefined" :approach="approach" :taken="taken" :strips="strips"
      />
      <svg
        :width="size.width" :height="size.height" role="img" :aria-label="ui.chart"
        class="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing"
        @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @wheel.prevent="onWheel"
      >
        <g v-if="sock">
          <circle v-if="catches || windsockMarked" :cx="sock.x" :cy="sock.y" :r="WINDSOCK_PX + 6" class="fill-magenta stroke-magenta" :class="catches && 'catching'" fill-opacity="0.15" stroke-width="3" />
          <g :transform="`translate(${sock.x} ${sock.y}) rotate(${sock.turnDeg})`" class="stroke-ink" stroke-width="1.2" stroke-linejoin="round">
            <path v-for="band in WINDSOCK" :key="band.d" :d="band.d" :fill="band.red ? '#d3202a' : '#fff'" />
            <circle r="3" class="fill-ink" />
          </g>
          <text :x="sock.name.x" :y="sock.name.y" dy="0.35em" class="chart-text font-bold">{{ ui.windsock }}</text>
        </g>
        <template v-if="marked && angle">
          <path :d="line([marked[1]!, marked[0]!, marked[2]!])" class="fill-none stroke-magenta" stroke-width="2" stroke-dasharray="8 5" />
          <text :x="angle.x" :y="angle.y" dy="0.35em" class="chart-text font-bold">{{ angle.text }}</text>
        </template>
        <path v-else-if="marked && marked.length > 1" :d="line(marked)" class="fill-none stroke-magenta" stroke-width="18" stroke-opacity="0.3" stroke-linecap="round" />
        <circle v-else-if="pointed[0]" :cx="pointed[0].x" :cy="pointed[0].y" r="28" class="fill-magenta stroke-magenta" fill-opacity="0.15" stroke-width="3" />
        <path v-for="(d, i) in flown" :key="i" :d="d" class="fill-none stroke-magenta" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
        <path v-if="mistaken" :d="mistaken" class="fill-none stroke-bad" stroke-width="3" stroke-dasharray="3 4" />
        <text v-for="end in strips.flatMap((x) => x.names)" :key="end.name" :x="end.x" :y="end.y" class="chart-text font-bold" dy="0.35em">{{ end.name }}</text>
        <template v-if="showsLegs">
          <text v-for="l in labels" :key="l.name" :x="l.x" :y="l.y" dy="0.35em" class="chart-text">{{ l.text }}</text>
        </template>
      </svg>

      <div ref="tip" aria-hidden="true" class="tip" :class="mistakeFrom === undefined ? 'bg-magenta' : 'bg-bad'"></div>

      <!-- One small picture for each aircraft, and one for its name: moving or turning them draws nothing again. -->
      <div v-for="{ callsign, helicopter, label } in others" :key="callsign" :ref="keep(drawn, `other ${callsign}`)" aria-hidden="true" class="aircraft">
        <svg :ref="keep(icons, `other ${callsign}`)" width="40" height="40" viewBox="-20 -20 40 40" class="icon">
          <g transform="scale(0.8)" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round">
            <path :d="helicopter ? HELICOPTER : PLANE" />
            <path v-if="helicopter" :d="BLADES" />
          </g>
        </svg>
        <svg v-if="label !== ''" width="1" height="1" class="name"><text y="26" class="chart-text">{{ label ?? callsign }}</text></svg>
      </div>
      <div :ref="keep(drawn, PILOT)" aria-hidden="true" class="aircraft" :class="nobody && 'invisible'">
        <svg :ref="keep(icons, PILOT)" width="40" height="40" viewBox="-20 -20 40 40" class="icon">
          <path :d="PLANE" class="fill-ink stroke-white" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
      </div>
    </template>

    <template v-if="needsClose">
      <CloseView v-if="closeChoice === 'on'" :scenario="s" :flight="flight" :orders="orders" :others="others" :moving="moving" :pilot="PILOT" :size="closeUp" :owed="owed" class="absolute" :style="closePlace" @hide="closeChoice = 'off'" />
      <button v-else type="button" class="view-button absolute rounded border border-line bg-white/85" :style="closePlace" :title="ui.closeView.show" :aria-label="ui.closeView.show" @click="closeChoice = 'on'">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M12 12 L17 17 M7.5 1.5 A6 6 0 1 1 7.5 13.5 A6 6 0 1 1 7.5 1.5 M7.5 5 V10 M5 7.5 H10" class="fill-none stroke-ink" stroke-width="1.8" /></svg>
      </button>
    </template>

    <div v-if="writesWind" class="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded bg-white/85 px-2 py-1 text-sm">
      <svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true">
        <path
          d="M0 -9 V9 M-4 4 L0 9 L4 4" class="fill-none stroke-ink" stroke-width="2"
          :transform="`rotate(${s.world.wind.fromDeg})`"
        />
      </svg>
      {{ format(ui.wind, { deg: String(s.wind.fromDeg).padStart(3, '0'), kt: s.wind.kt }) }}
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
      <!-- On a phone held on its side, the chart is too low for three: two fingers do the same. -->
      <button type="button" class="view-button beside:hidden!" :title="ui.view.in" :aria-label="ui.view.in" @click="zoomIn">+</button>
      <button type="button" class="view-button border-y border-line beside:hidden!" :title="ui.view.out" :aria-label="ui.view.out" @click="zoomOut">−</button>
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
.aircraft, .icon, .name, .tip {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
}
.aircraft, .icon, .tip { will-change: transform; }
/* From wide to its place, twice: the eye follows it. */
.catching { transform-box: fill-box; transform-origin: center; animation: catching 1.2s ease-out 2; }
@keyframes catching { from { transform: scale(2.6); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .catching { animation: none; } }
/* Around its middle, which is the place of the aircraft. */
.icon { margin: -20px 0 0 -20px; }
.name { overflow: visible; }
/* One pixel long: stretched up to the aircraft. */
.tip {
  width: 1px;
  height: 3px;
  margin-top: -1.5px;
  transform-origin: 0 50%;
}
</style>
