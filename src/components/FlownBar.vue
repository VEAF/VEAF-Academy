<script setup lang="ts">
import { computed } from 'vue'
import type { Moment } from '../exercise/history'
import { format, ui } from '../ui'

/** The bar of the real-time mode: only what has been flown, so it never tells what comes next. */
const props = defineProps<{
  film: Moment<unknown>[]
  /** Index of the past moment being looked at. Nothing: the present. */
  shown?: number
}>()
const emit = defineEmits<{ look: [index: number]; review: [index: number] }>()

const end = computed(() => props.film.at(-1)?.at ?? 0)
const index = computed(() => props.shown ?? props.film.length - 1)
const place = computed(() => props.film[index.value]?.at ?? 0)
const errors = computed(() => props.film.flatMap(({ error, at }, i) => (error ? [{ i, at }] : [])))
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const percent = (at: number) => `${(100 * at) / Math.max(end.value, 1)}%`

const look = (at: number) => emit('look', Math.max(props.film.findLastIndex((x) => x.at <= at), 0))
/** With the arrow keys, one moment at a time: about a second. */
function onKey(event: KeyboardEvent) {
  const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
  if (!move) return
  event.preventDefault()
  if (props.film[index.value + move]) emit('look', index.value + move)
}
</script>

<template>
  <div role="group" :aria-label="ui.flownBar" class="flex items-end gap-2 border-t border-line bg-paper px-3 pb-1">
    <!-- The middle of the handle, 1 rem wide, travels between two points half a rem away from the edges. -->
    <div class="relative flex-1 pt-6">
      <div class="absolute inset-x-2 top-0 h-6">
        <button
          v-for="x in errors" :key="x.i" type="button" class="absolute inset-y-0 w-6 -translate-x-1/2 text-xs font-bold text-bad"
          :style="{ left: percent(x.at) }" :aria-label="format(ui.reviewError, { time: clock(x.at) })" :title="format(ui.reviewError, { time: clock(x.at) })"
          @click="emit('review', x.i)"
        >
          ×
        </button>
      </div>
      <div class="relative h-6">
        <div class="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
          <div class="h-full rounded-full bg-ink-soft" :style="{ width: percent(place) }"></div>
          <span v-for="x in errors" :key="x.i" class="absolute -top-2 h-5 w-1 -translate-x-1/2 rounded-sm bg-bad" :style="{ left: percent(x.at) }"></span>
        </div>
        <input
          type="range" min="0" :max="end" step="0.1" :value="place" class="time-handle" :aria-label="ui.flownBar" :aria-valuetext="clock(place)"
          @keydown="onKey" @input="look(Number(($event.target as HTMLInputElement).value))"
        />
      </div>
    </div>
    <span class="w-10 text-right font-mono text-sm leading-6">{{ clock(place) }}</span>
  </div>
</template>
