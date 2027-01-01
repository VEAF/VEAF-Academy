<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { dmeNm, ilsNeedles } from '../exercise/ils'
import { flapsName, magnetic, sweepDeg, type Scenario } from '../exercise/scenario'
import { warnings, type FlightState, type Orders } from '../sim/flight'
import { targetsOf, trendsOf, type Trend } from '../sim/trend'
import { format, ui } from '../ui'
import TacanDial from './TacanDial.vue'

const props = defineProps<{
  scenario: Scenario
  flight: FlightState
  orders: Orders
  /** Shows what the pilot aims for: in a lesson. */
  targets?: boolean
}>()
const { aircraft } = props.scenario

/** The dials are 100 wide, whatever their size on screen. Angles are clockwise from the top. */
const at = (deg: number, radius: number) => {
  const a = (deg * Math.PI) / 180
  return { x: 50 + radius * Math.sin(a), y: 50 - radius * Math.cos(a) }
}
const tick = (deg: number, from: number, to: number) => {
  const [a, b] = [at(deg, from), at(deg, to)]
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}
/** On the edge of a dial: what the pilot aims for. */
const AIM = 'M44 2 L56 2 L50 13 Z'
/** Half the way of the needles of the ILS. */
const ILS_WAY = 30
const range = (count: number) => Array.from({ length: count }, (_, i) => i)

// The scale of the airspeed indicator covers the circuit of this aircraft, with some room above.
const TOP_DEG = 315
const fastest = Math.max(...Object.values(aircraft.phases).map((x) => x.value.speedKt), ...(aircraft.flapLimits?.value ?? []).map((x) => x.maxKt))
const maxKt = Math.ceil((fastest * 1.25) / 10) * 10
const labelKt = maxKt > 320 ? 100 : maxKt > 160 ? 50 : 20
const speedDeg = (kt: number) => (Math.min(kt, maxKt) / maxKt) * TOP_DEG
const speedTicks = range(maxKt / 10 + 1).map((i) => tick(speedDeg(i * 10), (i * 10) % labelKt ? 41 : 37, 46))
const speedLabels = range(Math.floor(maxKt / labelKt) + 1).map((i) => ({ text: String(i * labelKt), ...at(speedDeg(i * labelKt), 28) }))

const altitudeTicks = range(50).map((i) => tick(i * 7.2, i % 5 ? 43 : 39, 46))
const altitudeLabels = range(10).map((i) => ({ text: String(i), ...at(i * 36, 33) }))

const roseTicks = range(36).map((i) => tick(i * 10, i % 3 ? 42 : 39, 46))
const roseLabels = range(12).map((i) => ({ text: { 0: 'N', 3: 'E', 6: 'S', 9: 'W' }[i] ?? String(i * 3), deg: i * 30 }))

// Two dots on each side of the centre, for both needles.
const ilsDots = [-1, -0.5, 0.5, 1].flatMap((x) => [{ x: 50 + x * ILS_WAY, y: 50 }, { x: 50, y: 50 + x * ILS_WAY }])
const ils = computed(() => (props.scenario.ils ? ilsNeedles(props.scenario, props.flight) : {}))
/** Without a signal, a needle stays on the side. */
const PARKED = { localizer: -1, glide: 1 }
const dme = computed(() => dmeNm(props.scenario, props.flight).toFixed(1).replace('.', ','))
/** For who listens to the page: where the line and the slope are. */
const ilsTold = computed(() => {
  const { localizer, glide } = ils.value
  const where = (x: number, [less, more]: readonly [string, string]) => (Math.abs(x) < 0.1 ? ui.ils.centred : x < 0 ? less : more)
  return [
    localizer !== undefined && format(ui.ils.localizer, { where: where(localizer, [ui.ils.left, ui.ils.right]) }),
    glide !== undefined && format(ui.ils.glide, { where: where(glide, [ui.ils.below, ui.ils.above]) }),
  ].filter(Boolean).join(', ') || ui.ils.none
})

const altitude = computed(() => Math.round(props.flight.altitudeFt / 10) * 10)
const headingDeg = computed(() => magnetic(props.scenario, props.flight.headingDeg))
const heading = computed(() => String(Math.round(headingDeg.value) % 360 || 360).padStart(3, '0'))
const fixedGear = aircraft.gear.value.type === 'fixed'
const gearDown = computed(() => fixedGear || props.flight.gearDown)
const gear = computed(() => (fixedGear ? ui.band.gearFixed : gearDown.value ? ui.band.gearDown : ui.band.gearUp))
const flapStops = aircraft.flapLimits?.value ?? []
const fullFlaps = flapStops.at(-1)?.deg ?? 1
const sweep = computed(() => sweepDeg(aircraft, props.flight.speedKt))
const flaps = computed(() => {
  const { flapsDeg } = props.flight
  return flapsDeg < 0.5 ? ui.band.flapsUp : (flapsName(aircraft, flapsDeg) ?? `${Math.round(flapsDeg)}°`)
})
const brakes = computed(() => {
  const { speedBrake } = props.flight
  return speedBrake < 0.01 ? ui.band.brakesIn : speedBrake > 0.99 ? ui.band.brakesOut : `${Math.round(100 * speedBrake)} %`
})

// --- What changes draws the eye ------------------------------------------------------------------
const trends = computed(() => trendsOf(props.flight, props.orders, props.scenario.world))
const ARROWS = { '-1': '▼', 0: '', 1: '▲' } as const
/** For who listens to the page: the value, where it goes, and what the pilot aims for. */
const told = (value: string, trend: Trend, target?: string) =>
  [value, trend && (trend > 0 ? ui.band.up : ui.band.down), target !== undefined && format(ui.band.target, { value: target })].filter(Boolean).join(', ')
const aims = computed(() => {
  if (!props.targets) return {}
  const { speedKt, altitudeFt, headingDeg } = targetsOf(props.flight, props.orders, props.scenario.world)
  return { speed: speedKt, altitude: altitudeFt, heading: headingDeg === undefined ? undefined : magnetic(props.scenario, headingDeg) }
})
/** They change at once, or almost: they stay lit for a while. */
const LIT_MS = 4000
/** More than that between two pictures: the time bar moved, not the pilot. */
const JUMP_S = 2
const lit = reactive({ gear: false, flaps: false, brakes: false })
const timers: Partial<Record<keyof typeof lit, number>> = {}
function light(what: keyof typeof lit) {
  lit[what] = true
  clearTimeout(timers[what])
  timers[what] = window.setTimeout(() => (lit[what] = false), LIT_MS)
}
watch(() => props.flight, (now, before) => {
  if (Math.abs(now.t - before.t) > JUMP_S) return
  if (now.gearDown !== before.gearDown) light('gear')
  if (now.flapsDeg !== before.flapsDeg) light('flaps')
  if (now.speedBrake !== before.speedBrake) light('brakes')
})
onBeforeUnmount(() => Object.values(timers).forEach(clearTimeout))
const alerts = computed(() => warnings(props.flight, props.scenario.world.performance))
</script>

<template>
  <div class="@container relative bg-ink text-white">
    <div class="mx-auto grid max-w-4xl grid-cols-[repeat(4,minmax(0,1fr))_minmax(4.25rem,0.9fr)] items-center gap-1 p-1 sm:gap-3 sm:px-3 lg:gap-4 lg:py-2">
      <figure class="dial">
        <svg viewBox="0 0 100 100" role="img" :aria-label="`${ui.band.speed} : ${told(`${Math.round(flight.speedKt)} kt`, trends.speed, aims.speed?.toFixed())}`">
          <circle cx="50" cy="50" r="48" class="face" :class="alerts.length ? 'face-bad' : { 'face-moving': trends.speed }" />
          <path v-if="aims.speed !== undefined" :d="AIM" class="aim" :transform="`rotate(${speedDeg(aims.speed)} 50 50)`" />
          <path :d="speedTicks.join('')" class="ticks" />
          <text v-for="l in speedLabels" :key="l.text" :x="l.x" :y="l.y">{{ l.text }}</text>
          <path d="M48.6 58 L49 9 L50 5 L51 9 L51.4 58 Z" class="needle" :transform="`rotate(${speedDeg(flight.speedKt)} 50 50)`" />
          <circle cx="50" cy="50" r="4.5" class="hub" />
        </svg>
        <figcaption>{{ ui.band.speed }} (kt)</figcaption>
        <span v-if="trends.speed" aria-hidden="true" class="arrow">{{ ARROWS[trends.speed] }}</span>
      </figure>

      <figure class="dial">
        <svg viewBox="0 0 100 100" role="img" :aria-label="`${ui.band.altitude} : ${told(`${altitude} ft`, trends.altitude, aims.altitude?.toFixed())}`">
          <circle cx="50" cy="50" r="48" class="face" :class="{ 'face-moving': trends.altitude }" />
          <path v-if="aims.altitude !== undefined" :d="AIM" class="aim" :transform="`rotate(${(aims.altitude / 1000) * 360} 50 50)`" />
          <path :d="altitudeTicks.join('')" class="ticks" />
          <text v-for="l in altitudeLabels" :key="l.text" :x="l.x" :y="l.y">{{ l.text }}</text>
          <rect x="34" y="57" width="32" height="13" rx="2" class="fill-black stroke-white/50" stroke-width="0.8" />
          <text x="50" y="63.5">{{ altitude }}</text>
          <!-- The short hand counts the thousands of feet, the long one the hundreds. -->
          <path d="M47 50 L47 32 L50 24 L53 32 L53 50 Z" class="needle" :transform="`rotate(${(flight.altitudeFt / 10_000) * 360} 50 50)`" />
          <path d="M48.6 58 L49 9 L50 5 L51 9 L51.4 58 Z" class="needle" :transform="`rotate(${(flight.altitudeFt / 1000) * 360} 50 50)`" />
          <circle cx="50" cy="50" r="4.5" class="hub" />
        </svg>
        <figcaption>{{ ui.band.altitude }} (ft)</figcaption>
        <span v-if="trends.altitude" aria-hidden="true" class="arrow">{{ ARROWS[trends.altitude] }}</span>
      </figure>

      <figure class="dial">
        <svg viewBox="0 0 100 100" role="img" :aria-label="`${ui.band.heading} : ${told(`${heading}°`, trends.heading, aims.heading?.toFixed())}`">
          <circle cx="50" cy="50" r="48" class="face" :class="{ 'face-moving': trends.heading }" />
          <path v-if="aims.heading !== undefined" :d="AIM" class="aim" :transform="`rotate(${aims.heading - headingDeg} 50 50)`" />
          <g :transform="`rotate(${-headingDeg} 50 50)`">
            <path :d="roseTicks.join('')" class="ticks" />
            <text v-for="l in roseLabels" :key="l.text" x="50" y="18" :transform="`rotate(${l.deg} 50 50)`">{{ l.text }}</text>
          </g>
          <path d="M50 32 L52 40 L52 46 L64 52 L64 55 L52 52 L51.5 62 L56 66 L56 68 L44 68 L44 66 L48.5 62 L48 52 L36 55 L36 52 L48 46 L48 40 Z" class="fill-white/80" />
          <path d="M46 1 L54 1 L50 11 Z" class="fill-[#ffb000]" />
        </svg>
        <figcaption>{{ ui.band.heading }}</figcaption>
        <span v-if="trends.heading" aria-hidden="true" class="arrow">{{ ARROWS[trends.heading] }}</span>
      </figure>

      <!-- The pilot flies towards the needles. The distance is always there. -->
      <figure class="dial">
        <TacanDial v-if="scenario.tacan" :scenario="scenario" :flight="flight" />
        <svg v-else viewBox="0 0 100 100" role="img" :aria-label="`${ui.ils.title} : ${dme} NM, ${ilsTold}`">
          <circle cx="50" cy="50" r="48" class="face" />
          <circle v-for="d in ilsDots" :key="`${d.x} ${d.y}`" :cx="d.x" :cy="d.y" r="2.2" class="fill-none stroke-white" />
          <path d="M50 14 L50 86" class="ils" :class="ils.localizer === undefined && 'ils-off'" :transform="`translate(${(ils.localizer ?? PARKED.localizer) * ILS_WAY} 0)`" />
          <path d="M14 50 L86 50" class="ils" :class="ils.glide === undefined && 'ils-off'" :transform="`translate(0 ${-(ils.glide ?? PARKED.glide) * ILS_WAY})`" />
          <path d="M34 50 L44 50 M56 50 L66 50 M50 44 L50 47" class="stroke-[#ffb000]" stroke-width="2.5" />
          <circle cx="50" cy="50" r="2" class="fill-[#ffb000]" />
          <rect x="33" y="81" width="34" height="13" rx="2" class="fill-black stroke-white/50" stroke-width="0.8" />
          <text x="50" y="87.5">{{ dme }}</text>
        </svg>
        <figcaption>{{ scenario.tacan ? ui.tacan.title : ui.ils.title }} (NM)</figcaption>
      </figure>

      <dl class="grid gap-1.5 text-center text-xs @max-lg:gap-0.5 @max-lg:text-[11px] @max-lg:leading-[1.15] lg:gap-3 lg:text-sm">
        <div class="lamp" :class="alerts.includes('gear') ? 'bg-bad' : lit.gear && 'lamp-moving'">
          <dt class="text-[#b9cbdb]">{{ ui.band.gear }}</dt>
          <dd>
            <span aria-hidden="true" class="flex justify-center gap-1 py-0.5 @max-lg:hidden">
              <i v-for="i in 3" :key="i" class="size-2.5 rounded-full border lg:size-3.5" :class="gearDown ? 'border-[#5ee08a] bg-[#5ee08a]' : 'border-white/50'"></i>
            </span>
            {{ gear }}
          </dd>
        </div>
        <div v-if="flapStops.length" class="lamp" :class="alerts.includes('flaps') ? 'bg-bad' : lit.flaps && 'lamp-moving'">
          <dt class="text-[#b9cbdb]">{{ ui.band.flaps }}</dt>
          <dd>
            <span aria-hidden="true" class="relative mx-auto my-1 block h-1.5 @max-lg:hidden w-16 max-w-full rounded-full bg-white/25">
              <i class="absolute inset-y-0 left-0 rounded-full bg-white" :style="{ width: `${(100 * flight.flapsDeg) / fullFlaps}%` }"></i>
              <i v-for="x in flapStops" :key="x.deg" class="absolute -top-0.5 h-2.5 w-px bg-white" :style="{ left: `${(100 * x.deg) / fullFlaps}%` }"></i>
            </span>
            {{ flaps }}
          </dd>
        </div>
        <div v-if="aircraft.speedBrakes" class="lamp" :class="lit.brakes && 'lamp-moving'">
          <dt class="text-[#b9cbdb]">{{ ui.band.brakes }}</dt>
          <dd>{{ brakes }}</dd>
        </div>
        <div v-if="sweep !== undefined" class="lamp">
          <dt class="text-[#b9cbdb]">{{ ui.band.wings }}</dt>
          <dd>{{ Math.round(sweep) }}°</dd>
        </div>
      </dl>
    </div>
    <p
      v-if="alerts.length" role="alert"
      class="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded bg-bad px-3 py-1.5 text-sm font-bold"
    >
      {{ alerts.map((a) => ui.warnings[a]).join('. ') }}
    </p>
  </div>
</template>

<style scoped>
.dial { position: relative; margin: 0 auto; width: 100%; max-width: 9rem; }
.dial figcaption { text-align: center; font-size: 11px; line-height: 1.3; color: #b9cbdb; }
.face { fill: #0b1a29; stroke: #8fa6ba; stroke-width: 2; transition: stroke 0.6s, stroke-width 0.6s; }
.face-moving { stroke: #ffd35c; stroke-width: 4; }
.face-bad { stroke: #ff6a5e; stroke-width: 4; }
.aim { fill: #ff8ac6; stroke: #0b1a29; stroke-width: 0.6; }
.arrow {
  position: absolute;
  right: 0;
  bottom: 1rem;
  display: grid;
  width: 1.4rem;
  height: 1.4rem;
  place-items: center;
  border-radius: 999px;
  background: #ffd35c;
  color: #0b1a29;
  font-size: 0.8rem;
  line-height: 1;
  animation: appear 0.6s;
}
@keyframes appear { from { opacity: 0; } }
.lamp { border-radius: 0.25rem; padding: 0.25rem 0.125rem; box-shadow: 0 0 0 2px transparent; transition: box-shadow 0.6s; }
/* On a phone, this column is the highest thing of the band, and the words say all of it. */
@container (width < 32rem) { .lamp { padding: 1px 2px; } }
.lamp-moving { box-shadow: 0 0 0 2px #ffd35c; }
.ticks { stroke: white; stroke-width: 1.2; }
.needle { fill: white; stroke: #0b1a29; stroke-width: 0.6; }
.ils { stroke: #5ee08a; stroke-width: 2.4; }
.ils-off { stroke: #5b7186; }
.hub { fill: #30475d; stroke: white; stroke-width: 0.8; }
.dial text { fill: white; font-family: var(--font-mono); font-size: 11px; letter-spacing: -0.6px; text-anchor: middle; dominant-baseline: central; }
</style>
