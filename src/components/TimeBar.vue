<script setup lang="ts">
import { computed } from 'vue'
import { places, type Mark, type Moment } from '../exercise/history'
import { format, ui } from '../ui'
import TimeMarks from './TimeMarks.vue'
import { useSize } from './useSize'

const props = defineProps<{
  /** The whole film, up to the end of the exercise. */
  film: Moment<unknown>[]
  steps: { title: string; lap: number }[]
  /** Index of the present in the film. */
  present: number
  /** Index of the moment being looked at, past or to come. Nothing: the present. */
  shown?: number
  /** The messages and the mistakes up to the present: what comes next has not been said. */
  marks: Mark[]
}>()
/** The place to look at, on the bar. */
const emit = defineEmits<{ look: [place: number] }>()

const { element, size } = useSize()
/** Pixels for the letters of a title, at the most, and around them. All the titles are there in full, or else the numbers. */
const LETTER_PX = 7
const AROUND_PX = 10
const titlePx = computed(() => Math.max(...props.steps.map((x) => x.title.length)) * LETTER_PX + AROUND_PX)
/** For a number. */
const NUMBER_PX = 24
const cell = computed(() => size.width / props.steps.length)
/** The buttons above the bar: one for each step, or one for each lap when the steps are too narrow. */
const buttons = computed(() => {
  if (cell.value >= NUMBER_PX) {
    return props.steps.map(({ title }, i) => ({
      first: i, count: 1, title, text: cell.value >= titlePx.value ? title : String(i + 1), label: format(ui.goToStep, { n: i + 1, title }),
    }))
  }
  return [...new Set(props.steps.map((x) => x.lap))].map((n) => {
    const text = format(ui.lap, { n })
    return { first: props.steps.findIndex((x) => x.lap === n), count: props.steps.filter((x) => x.lap === n).length, title: text, text, label: format(ui.goToLap, { n }) }
  })
})

const stepOf = (index: number) => props.film[index]?.step ?? 0
const where = computed(() => places(props.film))
const place = computed(() => where.value[props.shown ?? props.present] ?? 0)
const reached = computed(() => stepOf(props.present))
const current = computed(() => stepOf(props.shown ?? props.present))
const marks = computed(() => props.marks.map((x) => ({ ...x, at: (where.value[x.i] ?? 0) / props.steps.length })))
/** With the arrow keys, one moment at a time: the range alone would move by less than that, and stay put. */
function onKey(event: KeyboardEvent) {
  const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
  const next = move && where.value[(props.shown ?? props.present) + move]
  if (move) event.preventDefault()
  if (next !== undefined) emit('look', next)
}
const percent = (value: number) => `${(100 * value) / props.steps.length}%`
</script>

<template>
  <div role="group" :aria-label="ui.timeBar" class="border-t border-line bg-paper px-1 pb-1">
    <!-- The middle of the handle, 1 rem wide, travels between two points half a rem away from the edges. -->
    <div ref="element" class="mx-2 flex">
      <button
        v-for="b in buttons" :key="b.first" type="button" :style="{ flexGrow: b.count }"
        class="min-h-7 min-w-0 basis-0 truncate border-l border-line px-1 text-left text-xs hover:bg-desk"
        :class="current >= b.first && current < b.first + b.count ? 'font-bold text-magenta' : b.first > reached ? 'text-ink-soft' : ''"
        :title="b.title" :aria-label="b.label" @click="emit('look', b.first)"
      >
        {{ b.text }}
      </button>
    </div>
    <TimeMarks :marks="marks">
      <div class="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div class="h-full rounded-full bg-ink-soft" :style="{ width: percent(where[present] ?? 0) }"></div>
      </div>
      <input
        type="range" min="0" :max="steps.length" step="0.01" :value="place" class="time-handle"
        :aria-label="ui.timeBar" :aria-valuetext="steps[current]?.title" @keydown="onKey" @input="emit('look', Number(($event.target as HTMLInputElement).value))"
      />
    </TimeMarks>
  </div>
</template>
