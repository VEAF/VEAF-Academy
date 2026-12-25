<script setup lang="ts">
import { computed } from 'vue'
import type { Mark, Moment } from '../exercise/history'
import { clock, ui } from '../ui'
import TimeMarks from './TimeMarks.vue'

/** The bar of the real-time mode: only what has been flown, so it never tells what comes next. */
const props = defineProps<{
  film: Moment<unknown>[]
  /** Index of the past moment being looked at. Nothing: the present. */
  shown?: number
  marks: Mark[]
}>()
const emit = defineEmits<{ look: [index: number]; review: [index: number] }>()

const end = computed(() => props.film.at(-1)?.at ?? 0)
const index = computed(() => props.shown ?? props.film.length - 1)
const place = computed(() => props.film[index.value]?.at ?? 0)
const part = (at: number) => at / Math.max(end.value, 1)
const marks = computed(() => props.marks.map((x) => ({ ...x, at: part(props.film[x.i]?.at ?? 0) })))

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
    <TimeMarks class="flex-1" :marks="marks" can-review @review="emit('review', $event)">
      <div class="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div class="h-full rounded-full bg-ink-soft" :style="{ width: `${100 * part(place)}%` }"></div>
      </div>
      <input
        type="range" min="0" :max="end" step="0.1" :value="place" class="time-handle" :aria-label="ui.flownBar" :aria-valuetext="clock(place)"
        @keydown="onKey" @input="look(Number(($event.target as HTMLInputElement).value))"
      />
    </TimeMarks>
    <span class="mb-6 w-10 text-right font-mono text-sm leading-6">{{ clock(place) }}</span>
  </div>
</template>
