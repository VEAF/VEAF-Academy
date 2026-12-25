<script setup lang="ts">
import { ui } from '../ui'
import { PLANE, WINDSOCK } from './shapes'

/** How to read a windsock, seen from above: a general drawing, with no number on the runway and no wind of this flight. */
const WIND = [62, 80, 98]
</script>

<template>
  <!-- The drawing goes on around its frame: the picture fills its place, whatever its shape. -->
  <svg viewBox="0 0 320 180" role="img" :aria-label="ui.lesson.windsock" class="block h-full w-full overflow-visible">
    <path d="M228 -600 V900" class="stroke-tarmac" stroke-width="40" />
    <path d="M228 -600 V900" stroke="#fff" stroke-width="2" stroke-dasharray="18 14" />
    <g class="fill-none stroke-zone" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path v-for="x in WIND" :key="x" :d="`M${x} 24 V48 m-5 -6 l5 6 l5 -6`" />
    </g>
    <g transform="translate(80 62) rotate(180) scale(1.9)" class="stroke-ink" stroke-width="0.8" stroke-linejoin="round">
      <path v-for="band in WINDSOCK" :key="band.d" :d="band.d" :fill="band.red ? '#d3202a' : '#fff'" />
      <circle r="2" class="fill-ink" />
    </g>
    <text x="80" y="13" dy="0.35em" class="chart-text font-bold">{{ ui.lesson.windsockWind }}</text>
    <text x="104" y="64" dy="0.35em" class="chart-text" style="text-anchor: start">{{ ui.lesson.windsockMouth }}</text>
    <text x="80" y="164" dy="0.35em" class="chart-text">{{ ui.lesson.windsockTip }}</text>
    <path d="M228 96 V62 m-7 9 l7 -9 l7 9" class="fill-none stroke-magenta" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
    <path :d="PLANE" transform="translate(228 124) scale(1.4)" class="fill-ink stroke-white" stroke-width="1" stroke-linejoin="round" />
    <text x="228" y="164" dy="0.35em" class="chart-text">{{ ui.lesson.windsockLanding }}</text>
  </svg>
</template>
