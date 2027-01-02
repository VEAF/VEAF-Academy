<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { seenFromField } from '../exercise/tracing'
import type { Tracing } from '../scenario/tracing'
import { NM_TO_M, type Point } from '../sim/geo'
import { format, ui } from '../ui'
import ChartBackground from './ChartBackground.vue'
import { framing, fromPx, rulerFor, toPx, type ChartMap } from './chartView'
import { linePath } from './clip'
import { boxOf, type Box } from './labels'
import { PLANE, stripOnScreen, stripsOf } from './shapes'
import { useChartView } from './useChartView'
import { useSize } from './useSize'

/**
 * The chart where the pilot draws the way of an arrival. A click or one finger puts a point, and a drag moves the chart or a point. The
 * keyboard does the same with a cross. The circuit and the ways of the chart stay hidden: they would give the answer.
 */
const props = defineProps<{ tracing: Tracing; /** The way is checked: it does not change any more, and the one of the app is there. */ done: boolean }>()
/** The points of the pilot, after the place of the aircraft. */
const points = defineModel<Point[]>({ required: true })
const texts = ui.tracing
const { scenario: s, start, flown } = props.tracing

const { element, size } = useSize()
/** Everything that the way needs, and the zone around it. */
const first = [start, ...s.chart!.zone, ...s.chart!.points, ...flown]
const { view: shown, onDown, onMove, onUp, onWheel, zoomIn, zoomOut, show } = useChartView(size, () => framing(first, size, 1500))
/** All of both ways, to compare them. */
const whole = () => framing([...first, ...points.value], size, 1500)
watch(() => props.done, (done) => done && show(whole()))
const view = computed((): ChartMap => {
  const now = shown.value
  return { scale: now.scale, px: (p: Point) => toPx(now, size, p) }
})
const strips = computed(() => stripsOf(s).map((x) => stripOnScreen(s, x, view.value)))
const ruler = computed(() => rulerFor(view.value.scale))
const taken = computed((): Box[] => [
  ...strips.value.flatMap((x) => x.names).map((x) => boxOf({ ...x, text: x.name })),
  { x: size.width - 52, y: 0, width: 52, height: 180 },
  { x: 0, y: size.height - 50, width: ruler.value.m * view.value.scale + 34, height: 50 },
  { x: size.width - 115, y: size.height - 20, width: 115, height: 20 },
])
const line = (way: readonly Point[]) => linePath(way.map(view.value.px), size)
const plane = computed(() => view.value.px(start))

// --- What is told to who does not see the chart ---------------------------------------------------
const told = ref('')
function named(text: string, p: Point, n = 0): string {
  const { nm, deg } = seenFromField(s, p)
  return format(text, { n, nm: nm.toFixed(1).replace('.', ','), deg: String(Math.round(deg) % 360).padStart(3, '0') })
}

// --- The points -----------------------------------------------------------------------------------
function add(p: Point) {
  // The parent holds the points: here, they only change at the next tick.
  const now = [...points.value, p]
  points.value = now
  told.value = named(texts.pointName, p, now.length)
}
const change = (i: number, p: Point) => (points.value = points.value.with(i, p))
function remove(i: number) {
  if (!points.value[i]) return
  const now = points.value.toSpliced(i, 1)
  points.value = now
  told.value = format(texts.removed, { n: now.length })
  // The button of this point is gone.
  element.value?.focus({ preventScroll: true })
}

// --- The mouse and the fingers --------------------------------------------------------------------
/** A hand that moves less than that has not moved. In pixels. */
const STILL_PX = 8
const fingers = new Set<number>()
/** Where the only finger went down. Nothing: it moves the chart. */
let tap: Point | undefined
const placeOf = (event: PointerEvent): Point => {
  const { left, top } = element.value!.getBoundingClientRect()
  return { x: event.clientX - left, y: event.clientY - top }
}
function down(event: PointerEvent) {
  onDown(event)
  if (event.button !== 0) return
  fingers.add(event.pointerId)
  tap = fingers.size === 1 ? placeOf(event) : undefined
}
function over(event: PointerEvent) {
  const now = placeOf(event)
  if (tap && Math.hypot(now.x - tap.x, now.y - tap.y) <= STILL_PX) return
  tap = undefined
  onMove(event)
}
function up(event: PointerEvent) {
  onUp(event)
  fingers.delete(event.pointerId)
  if (tap && event.type === 'pointerup' && !props.done) add(fromPx(shown.value, size, tap))
  tap = undefined
}
/** The point that is being moved, and from where it was taken. */
let held: { i: number; id: number; off: Point } | undefined
function grab(event: PointerEvent, i: number) {
  if (event.button !== 0 || props.done) return
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
  const [at, hand] = [view.value.px(points.value[i]!), placeOf(event)]
  held = { i, id: event.pointerId, off: { x: at.x - hand.x, y: at.y - hand.y } }
}
function drag(event: PointerEvent) {
  if (!held || held.id !== event.pointerId) return
  const { x, y } = placeOf(event)
  change(held.i, fromPx(shown.value, size, { x: x + held.off.x, y: y + held.off.y }))
}
const release = () => (held = undefined)

// --- The keyboard ---------------------------------------------------------------------------------
const [STEP_M, FAST_M] = [0.25 * NM_TO_M, NM_TO_M]
const arrows: Record<string, Point> = { ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 } }
function moved(from: Point, event: KeyboardEvent): Point | undefined {
  const way = arrows[event.key]
  if (!way || event.ctrlKey || event.altKey || event.metaKey) return undefined
  event.preventDefault()
  const m = event.shiftKey ? FAST_M : STEP_M
  const to = { x: from.x + way.x * m, y: from.y + way.y * m }
  // It never leaves the screen.
  const { x, y } = view.value.px(to)
  if (x < 20 || y < 20 || x > size.width - 20 || y > size.height - 20) show({ ...shown.value, x: to.x, y: to.y })
  return to
}
/** The cross, once a key has moved it. */
const cross = ref<Point>()
function onKey(event: KeyboardEvent) {
  if (props.done) return
  const from = cross.value ?? points.value.at(-1) ?? start
  const to = moved(from, event)
  if (to) {
    cross.value = to
    told.value = named(texts.cursor, to)
  } else if (event.key === 'Enter' && cross.value && !event.repeat) {
    event.preventDefault()
    add(cross.value)
  } else if (event.key === 'Backspace') {
    event.preventDefault()
    remove(points.value.length - 1)
  }
}
function onPointKey(event: KeyboardEvent, i: number) {
  if (props.done) return
  const to = moved(points.value[i]!, event)
  if (to) {
    change(i, to)
    told.value = named(texts.pointName, to, i + 1)
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    remove(i)
  }
}
</script>

<template>
  <!-- The keys go to the chart, not to a screen reader: « application » says so. -->
  <div
    ref="element" class="relative h-full w-full overflow-hidden" :role="done ? 'img' : 'application'" :tabindex="done ? undefined : 0"
    :aria-label="done ? texts.chartDone : texts.chart" :aria-describedby="done ? undefined : 'tracing-keys'" @keydown.self="onKey" @blur="cross = undefined"
  >
    <template v-if="size.width">
      <ChartBackground :scenario="s" :view="view" :size="size" approach bare :taken="taken" :strips="strips" />
      <svg
        :width="size.width" :height="size.height" aria-hidden="true" class="absolute inset-0 touch-none select-none" :class="done ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'"
        @pointerdown="down" @pointermove="over" @pointerup="up" @pointercancel="up" @wheel.prevent="onWheel"
      >
        <path v-if="done" :d="line(flown)" class="fill-none stroke-good" stroke-width="4" stroke-dasharray="2 7" stroke-linecap="round" />
        <path :d="line([start, ...points])" class="fill-none stroke-magenta" stroke-width="3" stroke-linejoin="round" />
        <text v-for="end in strips.flatMap((x) => x.names)" :key="end.name" :x="end.x" :y="end.y" class="chart-text font-bold" dy="0.35em">{{ end.name }}</text>
        <path :transform="`translate(${plane.x} ${plane.y}) rotate(${start.headingDeg})`" :d="PLANE" class="fill-ink stroke-white" stroke-width="1.5" stroke-linejoin="round" />
        <path v-if="cross" :transform="`translate(${view.px(cross).x} ${view.px(cross).y})`" d="M-14 0 H14 M0 -14 V14" class="stroke-ink" stroke-width="2.5" />
      </svg>
      <button
        v-for="(p, i) in points" :key="i" type="button" class="point" :class="done ? 'pointer-events-none' : 'cursor-move'" :disabled="done" :style="{ transform: `translate(${view.px(p).x}px, ${view.px(p).y}px)` }"
        :aria-label="named(texts.pointName, p, i + 1)" @pointerdown="grab($event, i)" @pointermove="drag" @pointerup="release" @pointercancel="release" @keydown="onPointKey($event, i)"
      >
        <span class="block size-3.5 rounded-full border-2 border-white bg-magenta shadow"></span>
      </button>
    </template>
    <p role="status" class="sr-only">{{ told }}</p>

    <div class="pointer-events-none absolute bottom-3 left-3 rounded bg-white/85 px-2 py-1 text-xs">
      <div class="mb-0.5 border-x-2 border-b-2 border-ink" :style="{ width: `${ruler.m * view.scale}px`, height: '5px' }"></div>
      {{ ruler.text }}
    </div>
    <div class="pointer-events-none absolute right-3 top-3 grid place-items-center rounded bg-white/85 px-2 py-1 text-xs" :title="ui.north">
      <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true"><path d="M7 1 L12 18 L7 14 L2 18 Z" class="fill-ink" /></svg>
      N
    </div>
    <div class="absolute right-3 top-16 grid rounded border border-line bg-white/85">
      <button type="button" class="zoom" :title="ui.view.in" :aria-label="ui.view.in" @click="zoomIn">+</button>
      <button type="button" class="zoom border-y border-line" :title="ui.view.out" :aria-label="ui.view.out" @click="zoomOut">−</button>
      <button type="button" class="zoom" :title="ui.view.whole" :aria-label="ui.view.whole" @click="show(whole())">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 5 V1 H5 M11 1 H15 V5 M15 11 V15 H11 M5 15 H1 V11" class="fill-none stroke-ink" stroke-width="1.8" /></svg>
      </button>
    </div>
    <a :href="s.map.url" target="_blank" rel="noopener" class="absolute bottom-0 right-0 bg-white/85 px-1.5 text-[11px] text-ink-soft">© OpenStreetMap</a>
  </div>
</template>

<style scoped>
.point {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  width: 2.25rem;
  height: 2.25rem;
  margin: -1.125rem 0 0 -1.125rem;
  place-items: center;
  border-radius: 50%;
  touch-action: none;
}
.zoom {
  display: grid;
  width: 2.25rem;
  height: 2.25rem;
  place-items: center;
  font-size: 1.25rem;
  line-height: 1;
}
.zoom:hover { background: white; }
</style>
