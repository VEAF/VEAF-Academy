<script setup lang="ts">
import { wingCallsign } from '../exercise/wingmen'
import { servingPoints } from '../exercise/arrival'
import type { LessonSession } from '../exercise/lesson'
import { circuitOutline } from '../exercise/reference'
import { othersAt } from '../exercise/traffic'
import { tacanWay } from '../exercise/tacan'
import { paintedName, type Scenario } from '../exercise/scenario'
import { fromAxis, type Point } from '../sim/geo'
import { ui } from '../ui'
import { bounds } from './chartView'
import { angleOf, PLANE, taxiwaysOf } from './shapes'

/** The flight at one pause, seen from above, on a card. Drawn once: it does not follow the flight. */
const props = defineProps<{
  scenario: Scenario
  session: LessonSession
  circuit: Point[]
  marked: Point[]
  /** Only the aircraft, for their places beside each other. */
  close?: boolean
  /** The pilot chooses a way in: all the ones that serve the runway, with their names. */
  entries?: boolean
  /** What is marked is another aircraft: it is drawn there. */
  other?: boolean
}>()
// Nothing here is reactive, on purpose.
const { scenario: s, session, circuit, marked, close, entries } = props
const { flight, trail, wing } = session
const { runway } = s.world
const other = props.other && marked[0] && othersAt(s, flight.t, session.detours).find((x) => x.flight.x === marked[0]!.x && x.flight.y === marked[0]!.y)?.flight
const beside = s.parallel

const [WIDTH, HEIGHT, EDGE] = [320, 180, 26]
const runwayEnd = fromAxis(runway, s.runwayLengthM, 0)
const field = taxiwaysOf(s)
const points = entries && s.start === 'arrival' && !s.gate ? servingPoints(s, 'entries') : []
/** What the picture must show, and in metres the least it covers: the taxiways on the ground, the circuit in the air. */
const [shown, least] = close
  ? [[flight, ...wing.map((x) => x.flight)], 150]
  : flight.onGround
    ? [[flight, ...marked, ...wing.map((x) => x.flight)], 700]
    : [[flight, ...marked, ...points, ...circuit, runway, runwayEnd], 0]
const { minX, maxX, minY, maxY } = bounds(shown)
const scale = Math.min((WIDTH - 2 * EDGE) / Math.max(maxX - minX, least), (HEIGHT - 2 * EDGE) / Math.max(maxY - minY, least * (HEIGHT / WIDTH)))
const px = ({ x, y }: Point): Point => ({ x: WIDTH / 2 + (x - (minX + maxX) / 2) * scale, y: HEIGHT / 2 - (y - (minY + maxY) / 2) * scale })
const path = (points: readonly Point[]) => `M${points.map(px).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`
const place = (p: Point) => `translate(${px(p).x.toFixed(1)} ${px(p).y.toFixed(1)})`

const [from, to] = [px(runway), px(runwayEnd)]
const length = Math.hypot(to.x - from.x, to.y - from.y)
const away = { x: ((to.x - from.x) / length) * 14, y: ((to.y - from.y) / length) * 14 }
const names = [
  { name: paintedName(s.runway), x: from.x - away.x, y: from.y - away.y },
  { name: paintedName(s.otherRunway), x: to.x + away.x, y: to.y + away.y },
]
const spots = marked.map(px)
const angle = spots.length > 2 && angleOf([spots[0]!, spots[1]!, spots[2]!], 38)
const planes = wing.map((x) => ({ name: wingCallsign(s, x.n), n: x.n, flight: x.flight }))
/** Numbers over each other would tell nothing. */
const numbered = close || planes.every((a, i) => [flight, ...planes.slice(0, i).map((x) => x.flight)].every((b) => Math.hypot(px(a.flight).x - px(b).x, px(a.flight).y - px(b).y) > 12))
const turned = (p: Point & { headingDeg: number }) => `${place(p)} rotate(${p.headingDeg.toFixed(0)}) scale(${close ? 0.9 : 0.6})`
</script>

<template>
  <!-- The drawing goes on around its frame: the picture fills its place, whatever its shape. -->
  <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" role="img" :aria-label="ui.lesson.picture" class="picture">
    <template v-if="field && scale > 0.05">
      <path v-for="(line, i) in field.lines" :key="i" :d="path(line)" class="fill-none stroke-[#9aa19d]" :stroke-width="Math.max(25 * scale, 3)" stroke-linejoin="round" />
    </template>
    <path v-if="!flight.onGround" :d="s.tacan ? path(tacanWay(s)) : `${path(circuitOutline(circuit))}Z`" class="fill-none stroke-ink-soft" stroke-width="1.2" stroke-dasharray="6 5" />
    <path v-if="beside" :d="path([beside.world.runway, fromAxis(beside.world.runway, beside.runwayLengthM, 0)])" class="stroke-tarmac" :stroke-width="Math.max(s.airfield.runway.value.widthM * scale, 6)" />
    <path :d="path([runway, runwayEnd])" class="stroke-tarmac" :stroke-width="Math.max(s.airfield.runway.value.widthM * scale, 6)" />
    <path :d="path([runway, runwayEnd])" class="stroke-white" stroke-width="1" stroke-dasharray="6 5" />
    <template v-if="angle">
      <path :d="path([marked[1]!, marked[0]!, marked[2]!])" class="fill-none stroke-magenta" stroke-width="1.8" stroke-dasharray="5 4" />
      <text :x="angle.x" :y="angle.y" dy="0.35em" class="chart-text font-bold">{{ angle.text }}</text>
    </template>
    <path v-else-if="marked.length > 1" :d="path(marked)" class="fill-none stroke-magenta" stroke-width="14" stroke-opacity="0.3" stroke-linecap="round" />
    <circle v-else-if="spots[0] && !close" :cx="spots[0].x" :cy="spots[0].y" r="20" class="fill-magenta stroke-magenta" fill-opacity="0.15" stroke-width="2.5" />
    <g v-for="p in points" :key="p.name" :transform="place(p)">
      <path d="M0 -6 L6 5 H-6 Z" class="fill-zone" />
      <text y="16" dy="0.35em" class="chart-text font-bold">{{ p.said }}</text>
    </g>
    <path v-if="trail.length > 1" :d="path(trail)" class="fill-none stroke-magenta" stroke-width="2.5" stroke-linejoin="round" />
    <text v-for="x in names" :key="x.name" :x="x.x" :y="x.y" dy="0.35em" class="chart-text font-bold">{{ x.name }}</text>
    <template v-for="x in planes" :key="x.name">
      <path :d="PLANE" :transform="turned(x.flight)" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round" />
      <text v-if="numbered" :transform="place(x.flight)" y="24" class="chart-text">{{ x.n }}</text>
    </template>
    <path v-if="other" :d="PLANE" :transform="turned(other)" class="fill-paper stroke-ink" stroke-width="2" stroke-linejoin="round" />
    <path :d="PLANE" :transform="turned(flight)" class="fill-ink stroke-white" stroke-width="1.5" stroke-linejoin="round" />
  </svg>
</template>

<style scoped>
.picture { display: block; width: 100%; height: 100%; overflow: visible; }
</style>
