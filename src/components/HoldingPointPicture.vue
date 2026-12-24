<script setup lang="ts">
import { ui } from '../ui'
import { PLANE } from './shapes'

/** What the red sign says. */
defineProps<{ runways: string }>()

/**
 * A runway-holding position, seen from above: a general drawing, of no real airfield. Two solid lines on the
 * side of the taxiway and two dashed ones on the side of the runway, a red sign on each side, the letter further out (Annex 14).
 * The signs are drawn as the pilot reads them.
 */
const SIDES = [{ red: 82, black: 58 }, { red: 194, black: 240 }]
const LINES = [{ y: 72, dash: '6 4' }, { y: 77, dash: '6 4' }, { y: 82 }, { y: 87 }]
</script>

<template>
  <!-- The drawing goes on around its frame: the picture fills its place, whatever its shape. -->
  <svg viewBox="0 0 320 180" role="img" :aria-label="ui.lesson.holdingPoint" class="block h-full w-full overflow-visible">
    <path d="M160 30 V600" stroke="#6b7370" stroke-width="60" />
    <path d="M160 92 V600" stroke="#ffd35c" stroke-width="1.5" />
    <path d="M-600 24 H900" class="stroke-tarmac" stroke-width="36" />
    <path d="M-600 24 H900" stroke="#fff" stroke-width="2" stroke-dasharray="18 14" />
    <text x="160" y="24" dy="0.35em" text-anchor="middle" class="fill-white stroke-tarmac text-[13px] font-bold" stroke-width="6" paint-order="stroke">{{ ui.lesson.runway }}</text>
    <path v-for="x in LINES" :key="x.y" :d="`M131 ${x.y} H189`" stroke="#ffd35c" stroke-width="2.5" :stroke-dasharray="x.dash" />
    <g v-for="x in SIDES" :key="x.red" text-anchor="middle" class="text-[13px] font-bold">
      <rect :x="x.red" y="68" width="44" height="22" rx="1.5" fill="#c4161c" stroke="#fff" />
      <text :x="x.red + 22" y="79" dy="0.35em" fill="#fff">{{ runways }}</text>
      <rect :x="x.black" y="68" width="22" height="22" rx="1.5" fill="#111" stroke="#ffd35c" />
      <text :x="x.black + 11" y="79" dy="0.35em" fill="#ffd35c">A</text>
    </g>
    <path :d="PLANE" transform="translate(160 126) scale(1.6)" class="fill-ink stroke-white" stroke-width="1" stroke-linejoin="round" />
  </svg>
</template>
