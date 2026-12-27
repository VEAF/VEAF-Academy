<script setup lang="ts">
import { useTemplateRef, watch } from 'vue'
import { HOLDING_ALONG_M, HOLDING_POINT_M, places, type Scenario } from '../exercise/scenario'
import type { OtherNow } from '../exercise/traffic'
import { heightFt, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, type Point } from '../sim/geo'
import { ui } from '../ui'
import { toPx, type Size, type View } from './chartView'
import { closeView, entersBreak, numberPlace } from './closeView'
import { BLADES, HELICOPTER, PLANE, taxiwaysOf } from './shapes'
import { useSmooth, type Moving, type Pose, type Poses } from './useSmooth'

/**
 * The airfield from close, around the aircraft of the pilot: on the whole chart, nobody can tell the wingmen apart, nor
 * see on which side of the edge of the runway they are. North is up, like on the chart. It moves like the chart does.
 */
const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  orders: Orders
  others: (OtherNow & { n?: number; pair?: boolean })[]
  moving: Moving
  /** The name of the pilot in `moving`. The others: `other`, then the callsign. */
  pilot: string
  size: Size
  owed: () => number
}>()
defineEmits<{ hide: [] }>()

const s = props.scenario
const { runway } = s.world
const { widthM } = s.airfield.runway.value

// --- What does not move, in metres -----------------------------------------------------------------
/** The screen goes down, the chart goes up. */
const path = (points: Point[]) => 'M' + points.map((p) => `${p.x.toFixed(1)} ${(-p.y).toFixed(1)}`).join(' L')
const { at, parking } = places(s)
const ends = [runway, fromAxis(runway, s.runwayLengthM, 0)] as const
// From the same end for both runways: the first dash would tell the one in use.
const strip = path(ends.toSorted((a, b) => a.x - b.x || a.y - b.y))
const field = taxiwaysOf(s)
/** From the holding points to the runway: the chart is too small to show that they are apart. */
const entries = field ? [HOLDING_ALONG_M, s.runwayLengthM - HOLDING_ALONG_M].map((along) => [at(along, 0), at(along, HOLDING_POINT_M)]) : []
const middle = s.runwayLengthM / 2
const APRON_M = 170
const apron = field && path([at(middle - APRON_M, s.exercise.ground!.value.parkingM), at(middle + APRON_M, s.exercise.ground!.value.parkingM)])
/** Where the nose of an aircraft that holds is, at both ends. Two solid lines on its side, two dashed ones on the side of the runway. */
const TAXIWAY_M = 24
const holds = field ? [HOLDING_ALONG_M, s.runwayLengthM - HOLDING_ALONG_M].flatMap((along) => [22, 25, 28, 31].map((before, i) => (
  { d: path([at(along - TAXIWAY_M / 2, HOLDING_POINT_M - before), at(along + TAXIWAY_M / 2, HOLDING_POINT_M - before)]), dash: i > 1 ? '4 3' : undefined }
))) : []

/** Written before each threshold. Always in the same order: the one in use must not come first in the page. */
const NAME_PX = 20
const names = [
  { name: s.runway, end: ends[0], from: ends[1] },
  { name: s.otherRunway, end: ends[1], from: ends[0] },
].toSorted((a, b) => a.name.localeCompare(b.name)).map(({ name, end, from }) => {
  const length = Math.hypot(end.x - from.x, end.y - from.y)
  return { name, end, away: { x: ((end.x - from.x) / length) * NAME_PX, y: (-(end.y - from.y) / length) * NAME_PX } }
})

// --- What moves, at each image ---------------------------------------------------------------------
const ground = useTemplateRef<SVGGElement>('ground')
const placed = new Map<string, SVGElement>()
const icons = new Map<string, SVGElement>()
const numbers = new Map<string, SVGElement>()
const besides = new Map<string, Point>()
const keep = (all: Map<string, SVGElement>, name: string) => (element: unknown) => void (element ? all.set(name, element as SVGElement) : all.delete(name))

/** From the aircraft of the pilot, so that it never lags behind. */
let shown: View | undefined
let shownT = 0
/** Part of the way to the new view at each image. After a jump in time, straight there. */
const EASE = 0.12
const JUMP_S = 2
function follow(plane: Pose, wanted: View): View {
  const away = { x: wanted.x - plane.x, y: wanted.y - plane.y, scale: wanted.scale }
  const { t } = props.moving
  const part = shown && Math.abs(t - shownT) < JUMP_S ? EASE : 1
  const from = shown ?? away
  shownT = t
  shown = { x: from.x + (away.x - from.x) * part, y: from.y + (away.y - from.y) * part, scale: from.scale + (away.scale - from.scale) * part }
  return { x: plane.x + shown.x, y: plane.y + shown.y, scale: shown.scale }
}

function draw(now: Poses) {
  const plane = now.get(props.pilot)
  if (!plane || !ground.value) return
  const { size } = props
  const wing = props.others.flatMap((x) => {
    const pose = x.n && now.get(`other ${x.callsign}`)
    return pose ? [{ x: pose.x, y: pose.y, pair: x.pair }] : []
  })
  const view = follow(plane, closeView(s, { x: plane.x, y: plane.y, onGround: props.flight.onGround, height: heightFt(props.flight, s.world) }, wing, size, entersBreak(s, props.flight, props.orders)))
  const { scale } = view
  ground.value.setAttribute('transform', `translate(${size.width / 2} ${size.height / 2}) scale(${scale.toFixed(4)}) translate(${(-view.x).toFixed(2)} ${view.y.toFixed(2)})`)
  const put = (name: string, { x, y }: Point) => placed.get(name)?.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`)
  for (const { name, end, away } of names) {
    const p = toPx(view, size, end)
    put(name, { x: p.x + away.x, y: p.y + away.y })
  }
  if (field) {
    const p = toPx(view, size, parking)
    put('parking', { x: p.x, y: p.y + 40 * scale + 12 })
  }
  // About the real size on the ground, and never too small to tell which way it points.
  const big = Math.min(Math.max(scale * 0.6, 0.45), 0.9).toFixed(3)
  const drawn = new Map([...now].map(([name, pose]) => [name, toPx(view, size, pose)]))
  for (const [name, number] of numbers) {
    const p = drawn.get(name)
    if (!p) continue
    const at = numberPlace(besides.get(name), p, [...drawn].flatMap(([other, x]) => (other === name ? [] : [x])))
    besides.set(name, at)
    number.setAttribute('transform', `translate(${at.x} ${at.y})`)
  }
  for (const [name, pose] of now) {
    put(name, drawn.get(name)!)
    icons.get(name)?.setAttribute('transform', `rotate(${pose.headingDeg.toFixed(1)}) scale(${big})`)
  }
}
const { redraw } = useSmooth(() => props.moving, props.owed, draw)
watch(() => props.size, redraw, { flush: 'post' })
</script>

<template>
  <div class="overflow-hidden rounded border border-ink bg-land shadow">
    <svg :width="size.width" :height="size.height" role="img" :aria-label="ui.closeView.title" class="pointer-events-none block">
      <g ref="ground">
        <path v-if="apron" :d="apron" class="fill-none stroke-[#9aa19d]" stroke-width="64" />
        <path v-for="(points, i) in [...(field?.lines ?? []), ...entries]" :key="i" :d="path(points)" class="fill-none stroke-[#9aa19d]" :stroke-width="TAXIWAY_M" stroke-linejoin="round" />
        <path v-for="x in holds" :key="x.d" :d="x.d" stroke="#ffd35c" stroke-width="1.6" :stroke-dasharray="x.dash" />
        <!-- Its white edges: past them, an aircraft is off the runway. -->
        <path :d="strip" stroke="#fff" :stroke-width="widthM" />
        <path :d="strip" class="stroke-tarmac" :stroke-width="widthM - 6" />
        <path :d="strip" stroke="#fff" stroke-width="1.5" stroke-dasharray="30 20" />
      </g>
      <g v-if="field" :ref="keep(placed, 'parking')"><text class="chart-text">{{ ui.parking }}</text></g>
      <g v-for="x in names" :key="x.name" :ref="keep(placed, x.name)"><text dy="0.35em" class="chart-text font-bold">{{ x.name }}</text></g>
      <g v-for="x in others" :key="x.callsign" :ref="keep(placed, `other ${x.callsign}`)">
        <g :ref="keep(icons, `other ${x.callsign}`)" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round">
          <path :d="x.helicopter ? HELICOPTER : PLANE" />
          <path v-if="x.helicopter" :d="BLADES" />
        </g>
        <!-- On the side where there is no other aircraft: see `numberPlace`. -->
        <text v-if="x.n" :ref="keep(numbers, `other ${x.callsign}`)" dy="0.35em" class="chart-text font-bold">{{ x.n }}</text>
        <text v-else y="24" class="chart-text font-bold">{{ x.callsign }}</text>
      </g>
      <g :ref="keep(placed, pilot)">
        <g :ref="keep(icons, pilot)"><path :d="PLANE" class="fill-ink stroke-white" stroke-width="3" paint-order="stroke" stroke-linejoin="round" /></g>
      </g>
    </svg>
    <button type="button" class="absolute right-0 top-0 grid size-8 place-items-center rounded-bl bg-white/85 text-lg leading-none hover:bg-white" :title="ui.closeView.hide" :aria-label="ui.closeView.hide" @click="$emit('hide')">×</button>
  </div>
</template>
